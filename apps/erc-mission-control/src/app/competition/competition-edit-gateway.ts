import { Injectable, inject } from '@angular/core';
import {
  CURRENT_EDITION_PATH,
  type Competition,
  type CompetitionChanges,
  type CompetitionEdit,
  EDITIONS_COLLECTION,
  FIXED_COLUMNS,
  type EditCells,
  type EditProblem,
  RULE_CHANGES_SUBCOLLECTION,
  type RuleDecision,
  SCHEDULE_SUBCOLLECTION,
  type StoredDocument,
  TASKS_SUBCOLLECTION,
  TEAMS_SUBCOLLECTION,
  applyEdit,
  competitionChanges,
  editRows,
  fromStored,
  hasChanges,
  rowLabel,
  scoringRules,
  toStoredSlot,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import {
  type DocumentReference,
  Timestamp,
  type Transaction,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

/** The current edition as it was at one revision. */
export interface LoadedEdition {
  editionId: string;
  name: string;
  /** Raised by one with every edit. */
  revision: number;
  /** Task id to the version of its rules; 1 until they are changed for the first time. */
  rulesVersions: Record<string, number>;
  /** Runs that have a score, so they can't be deleted. */
  scoredRuns: string[];
  competition: Competition;
}

export const SCORED_RUN = 'This run already has a score';

export type SaveResult =
  | { kind: 'saved'; edition: LoadedEdition }
  | { kind: 'problems'; edition: LoadedEdition; problems: EditProblem[] }
  /** Someone else changed the same row; `cells` is what is stored now, null when it was deleted. */
  | { kind: 'conflict'; edition: LoadedEdition; cells: EditCells | null }
  /** The change affects points, and nobody said what happens to the scores already given. */
  | { kind: 'undecided'; edition: LoadedEdition }
  | { kind: 'editionChanged' };

export class SaveError extends Error {
  /** False when it is certain that nothing was stored. */
  readonly maybeStored: boolean;
  readonly code: string;

  constructor(
    readonly reason: unknown,
    maybeStored: boolean,
  ) {
    super('saving the edit failed');
    this.name = 'SaveError';
    this.code = codeOf(reason);
    this.maybeStored = maybeStored;
  }
}

/** The server's definite "no". Anything else during a commit may be a lost "yes". */
const REFUSED = [
  'permission-denied',
  'unauthenticated',
  'failed-precondition',
  'aborted',
  'invalid-argument',
  'not-found',
];
const MAX_ATTEMPTS = 3;
/** Wi-Fi that is connected but passes no data would otherwise keep a save open without end. */
const SAVE_TIMEOUT_MS = 20_000;

/**
 * Loads the current edition and saves one edit at a time (FR-002). Reads always come from the
 * server and a save is a transaction, so nothing is ever edited from, or queued on, an offline
 * device.
 */
@Injectable({ providedIn: 'root' })
export class CompetitionEditGateway {
  private readonly firestore = inject(FIRESTORE);

  /** Created when the form opens, so a retry can't add the same run twice. */
  newRunId(): string {
    return doc(collection(this.firestore, EDITIONS_COLLECTION)).id;
  }

  /** Null when nothing was imported, or only a seeded schedule without teams and tasks. */
  async load(): Promise<LoadedEdition | null> {
    for (let attempt = 1; ; attempt++) {
      const pointer = await getDocFromServer(doc(this.firestore, CURRENT_EDITION_PATH));
      const editionId: unknown = pointer.data()?.['editionId'];
      if (typeof editionId !== 'string') {
        return null;
      }
      const edition = this.edition(editionId);
      const revision = revisionOf((await getDocFromServer(edition)).data());
      const [teams, tasks, runs] = await Promise.all(
        [TEAMS_SUBCOLLECTION, TASKS_SUBCOLLECTION, SCHEDULE_SUBCOLLECTION].map(async (name) => {
          const { docs } = await getDocsFromServer(collection(edition, name));
          return docs.map((d): StoredDocument => ({ id: d.id, data: d.data() }));
        }),
      );
      if (tasks.length === 0) {
        return null;
      }
      // Three queries aren't one snapshot: an edit in between could show half of itself.
      const settled = revisionOf((await getDocFromServer(edition)).data()) === revision;
      if (settled) {
        return {
          editionId,
          name: String(pointer.data()?.['name'] ?? ''),
          revision,
          rulesVersions: Object.fromEntries(
            tasks.map(({ id, data }) => [id, Number(data['rulesVersion'] ?? 1)]),
          ),
          scoredRuns: runs.filter(({ data }) => data['hasScores'] === true).map(({ id }) => id),
          competition: fromStored({ teams, tasks, runs }),
        };
      }
      if (attempt === MAX_ATTEMPTS) {
        throw new Error('the competition kept changing while it was loaded');
      }
    }
  }

  /**
   * Checks the edit against what is stored now and commits it, all or nothing. `opened` is the row
   * as the form opened it (null for a new one): if someone else changed that row since, nothing is
   * written. `decision` says what happens to the scores already given when the edit affects points;
   * `decidedBy` is the head judge's uid. Safe to call again after a lost answer. Throws a
   * `SaveError`.
   */
  async save(
    editionId: string,
    edit: CompetitionEdit,
    opened: EditCells | null,
    decidedBy: string,
    decision: RuleDecision | null = null,
  ): Promise<SaveResult> {
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        expired = true;
        reject(Object.assign(new Error('saving took too long'), { code: 'deadline-exceeded' }));
      }, SAVE_TIMEOUT_MS);
    });
    // Stays true from a commit without a clear answer until the stored data gives one.
    let maybeStored = false;
    const saving = async (): Promise<SaveResult> => {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const latest = await this.load();
        if (latest?.editionId !== editionId) {
          return { kind: 'editionChanged' };
        }
        const checked = check(latest, edit, opened);
        if ('kind' in checked) {
          return checked;
        }
        if (!decision && checked.changes.tasks.some(({ scoringChanged }) => scoringChanged)) {
          return { kind: 'undecided', edition: latest };
        }
        maybeStored = false;
        // The SDK repeats an unanswered commit itself, and then finds the edition 'moved'.
        const outcome = await this.commit(latest, checked.changes, { decision, decidedBy }, () => {
          // Given up on and reported as not saved, so it must not be stored after all.
          if (expired) {
            throw new Error('saving took too long');
          }
          maybeStored = true;
        }).catch((error: unknown) => {
          maybeStored &&= !REFUSED.includes(codeOf(error));
          throw error;
        });
        if (outcome === 'saved') {
          return { kind: 'saved', edition: next(latest, checked) };
        }
        if (outcome === 'editionChanged') {
          return { kind: 'editionChanged' };
        }
      }
      throw new Error('the competition kept changing while it was saved');
    };
    try {
      return await Promise.race([saving(), timeout]);
    } catch (error) {
      throw new SaveError(error, maybeStored);
    } finally {
      clearTimeout(timer);
    }
  }

  private edition(editionId: string): DocumentReference {
    return doc(this.firestore, EDITIONS_COLLECTION, editionId);
  }

  private commit(
    { editionId, revision, rulesVersions }: LoadedEdition,
    changes: CompetitionChanges,
    { decision, decidedBy }: { decision: RuleDecision | null; decidedBy: string },
    committing: () => void,
  ): Promise<'saved' | 'editionChanged' | 'moved'> {
    const edition = this.edition(editionId);
    return runTransaction(this.firestore, async (transaction) => {
      const pointer = await transaction.get(doc(this.firestore, CURRENT_EDITION_PATH));
      if (pointer.data()?.['editionId'] !== editionId) {
        return 'editionChanged';
      }
      if (revisionOf((await transaction.get(edition)).data()) !== revision) {
        return 'moved';
      }
      // A judge's score marks its run without raising the revision.
      for (const id of changes.runs.removed) {
        const run = await transaction.get(doc(edition, SCHEDULE_SUBCOLLECTION, id));
        if (run.data()?.['hasScores'] === true) {
          return 'moved';
        }
      }
      transaction.update(edition, { revision: revision + 1 });
      write(
        transaction,
        (id) => doc(edition, TEAMS_SUBCOLLECTION, id),
        changes.teams,
        ({ name, origin }) => ({ name, origin }),
      );
      for (const { task, rulesChanged, scoringChanged } of changes.tasks) {
        const { id, ...content } = task;
        const stored = doc(edition, TASKS_SUBCOLLECTION, id);
        if (!rulesChanged) {
          transaction.update(stored, content);
          continue;
        }
        const { version, ...rules } = scoringRules(task, rulesVersions[id] + 1);
        transaction.update(stored, { ...content, rulesVersion: version });
        // Scores aren't touched: the answer is applied when one is read, also one that syncs later.
        transaction.set(doc(stored, RULE_CHANGES_SUBCOLLECTION, String(version)), {
          ...rules,
          decision: scoringChanged ? decision : 'noEffect',
          decidedAt: serverTimestamp(),
          decidedBy,
        });
      }
      write(
        transaction,
        (id) => doc(edition, SCHEDULE_SUBCOLLECTION, id),
        changes.runs,
        (run) => ({ ...toStoredSlot(run, (date) => Timestamp.fromDate(date)) }),
      );
      committing();
      return 'saved';
    });
  }
}

function codeOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
}

function revisionOf(edition: Record<string, unknown> | undefined): number {
  return Number(edition?.['revision'] ?? 0);
}

/** Updates existing documents instead of replacing them, so fields of later slices survive. */
function write<T extends { id: string }>(
  transaction: Transaction,
  ref: (id: string) => DocumentReference,
  { put, added, removed }: { put: T[]; added: string[]; removed: string[] },
  content: (row: T) => Record<string, unknown>,
): void {
  for (const row of put) {
    if (added.includes(row.id)) {
      transaction.set(ref(row.id), content(row));
    } else {
      transaction.update(ref(row.id), content(row));
    }
  }
  removed.forEach((id) => transaction.delete(ref(id)));
}

interface Checked {
  competition: Competition;
  changes: CompetitionChanges;
}

function check(
  edition: LoadedEdition,
  edit: CompetitionEdit,
  opened: EditCells | null,
): Checked | SaveResult {
  const { competition } = edition;
  const rows = editRows(competition, edit.target);
  const stored = rows.find(({ key }) => key === edit.key);

  if (edit.action === 'remove') {
    if (!stored) {
      return { kind: 'saved', edition };
    }
    if (edit.target === 'schedule' && edition.scoredRuns.includes(edit.key)) {
      const message = `${SCORED_RUN}, so it can't be deleted`;
      return { kind: 'problems', edition, problems: [{ message, column: null, where: null }] };
    }
  } else if (edit.action === 'add' && stored) {
    // A run's id is random, so it can only be this form's own earlier attempt.
    const isOtherRun = FIXED_COLUMNS[edit.target].some(
      (column) => edit.cells[column] !== stored.cells[column],
    );
    if (edit.target === 'schedule' && isOtherRun) {
      const message = `An earlier save already added this run as "${rowLabel(competition, 'schedule', stored)}". Close this form, delete that run and add the right one`;
      return { kind: 'problems', edition, problems: [{ message, column: null, where: null }] };
    }
    const again = attempt(competition, { ...edit, action: 'change' });
    if (again.ok && (edit.target === 'schedule' || !hasChanges(again.changes))) {
      return hasChanges(again.changes) ? again : { kind: 'saved', edition };
    }
  }
  const result = attempt(competition, edit);
  if (edit.action === 'change' && !stored) {
    // A judge whose email was corrected by an earlier attempt is stored under the new one.
    const { email, name } = edit.cells;
    const corrected =
      edit.target === 'judges' &&
      rows.some(
        ({ key, cells }) => key === email?.trim().toLowerCase() && cells['name'] === name?.trim(),
      );
    return corrected ? { kind: 'saved', edition } : { kind: 'conflict', edition, cells: null };
  }
  if (result.ok && !hasChanges(result.changes)) {
    return { kind: 'saved', edition };
  }
  if (stored && opened && !sameCells(stored.cells, opened)) {
    return { kind: 'conflict', edition, cells: stored.cells };
  }
  return result.ok ? result : { kind: 'problems', edition, problems: result.problems };
}

function attempt(
  competition: Competition,
  edit: CompetitionEdit,
): ({ ok: true } & Checked) | { ok: false; problems: EditProblem[] } {
  const result = applyEdit(competition, edit);
  return result.ok
    ? {
        ok: true,
        competition: result.competition,
        changes: competitionChanges(competition, result.competition),
      }
    : result;
}

function sameCells(a: EditCells, b: EditCells): boolean {
  return Object.keys(a).every((column) => a[column] === b[column]);
}

function next(edition: LoadedEdition, { competition, changes }: Checked): LoadedEdition {
  const rulesVersions = { ...edition.rulesVersions };
  for (const { task, rulesChanged } of changes.tasks) {
    rulesVersions[task.id] += rulesChanged ? 1 : 0;
  }
  return { ...edition, revision: edition.revision + 1, rulesVersions, competition };
}
