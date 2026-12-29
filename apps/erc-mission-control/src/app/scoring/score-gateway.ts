import { Injectable, inject } from '@angular/core';
import {
  CURRENT_EDITION_PATH,
  type CompetitionRun,
  type CompetitionTask,
  EDITIONS_COLLECTION,
  RULE_CHANGES_SUBCOLLECTION,
  type RuleChange,
  SCHEDULE_SUBCOLLECTION,
  SCORES_SUBCOLLECTION,
  type StoredScore,
  TASKS_SUBCOLLECTION,
  errorCode,
  scoreId,
  toRun,
  toTask,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import {
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type FirestoreError,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { ScoreKey } from './local-scores';

/** A judge's own score as this device's Firestore sees it. */
export interface RemoteScore {
  score: StoredScore | null;
  /** Written here, and not yet answered by the server. */
  pending: boolean;
  fromCache: boolean;
}

/** One run with its task's rules. */
export interface RunSheet {
  /** Null when the run doesn't exist, or, `fromCache`, when it isn't on this device yet. */
  run: CompetitionRun | null;
  task: CompetitionTask | null;
  rulesVersion: number;
  changes: RuleChange[];
  /** Whether the run belongs to the competition judges work with now. */
  current: boolean;
  fromCache: boolean;
}

type Stop = () => void;
const WITH_METADATA = { includeMetadataChanges: true };

/** Whether the server answered a submit with no, rather than this device failing to queue it. */
export function isRefusal(error: unknown): boolean {
  const code = errorCode(error);
  return code !== undefined && code !== 'unavailable' && code !== 'unknown';
}

/** Thin seam over the Firestore calls of scoring, so the views can be tested against a fake. */
@Injectable({ providedIn: 'root' })
export class ScoreGateway {
  private readonly firestore = inject(FIRESTORE);

  newSubmissionId(): string {
    return doc(collection(this.firestore, EDITIONS_COLLECTION)).id;
  }

  watchScore(
    key: ScoreKey,
    next: (score: RemoteScore) => void,
    error: (code: string) => void,
  ): Stop {
    return onSnapshot(
      this.scoreRef(key),
      WITH_METADATA,
      (snapshot) =>
        next({
          score: (snapshot.data() as StoredScore | undefined) ?? null,
          pending: snapshot.metadata.hasPendingWrites,
          fromCache: snapshot.metadata.fromCache,
        }),
      (reason) => error(reason.code),
    );
  }

  /** The run, its task, the answers to rule changes, and whether the edition is still current. */
  watchSheet(
    editionId: string,
    runId: string,
    next: (sheet: RunSheet) => void,
    error: (code: string) => void,
  ): Stop {
    const edition = doc(this.firestore, EDITIONS_COLLECTION, editionId);
    const stops: Stop[] = [];
    const fail = (reason: FirestoreError) => error(reason.code);
    let current = true;
    let run: DocumentSnapshot | null = null;
    let task: DocumentSnapshot | null = null;
    let changes: RuleChange[] = [];
    const emit = () => {
      const foundRun = run && read('run', run, toRun);
      if (!run || (foundRun && !task)) {
        return;
      }
      next({
        run: foundRun,
        task: task && read('task', task, toTask),
        rulesVersion: Number(task?.data()?.['rulesVersion'] ?? 1),
        changes,
        current,
        fromCache: run.metadata.fromCache || !!task?.metadata.fromCache,
      });
    };

    stops.push(
      onSnapshot(
        doc(this.firestore, CURRENT_EDITION_PATH),
        (snapshot) => {
          current = !snapshot.exists() || snapshot.data()['editionId'] === editionId;
          emit();
        },
        fail,
      ),
      onSnapshot(
        doc(edition, SCHEDULE_SUBCOLLECTION, runId),
        WITH_METADATA,
        (snapshot) => {
          run = snapshot;
          const taskId: unknown = snapshot.data()?.['taskId'];
          // A run never changes its task, so this happens once.
          if (typeof taskId === 'string' && stops.length === 2) {
            const taskRef = doc(edition, TASKS_SUBCOLLECTION, taskId);
            stops.push(
              onSnapshot(
                taskRef,
                WITH_METADATA,
                (found) => {
                  task = found;
                  emit();
                },
                fail,
              ),
              onSnapshot(
                collection(taskRef, RULE_CHANGES_SUBCOLLECTION),
                ({ docs }) => {
                  changes = docs.map((d) => toRuleChange(d.id, d.data()));
                  emit();
                },
                fail,
              ),
            );
          }
          emit();
        },
        fail,
      ),
    );
    return () => stops.forEach((stop) => stop());
  }

  /**
   * Streams all qualification runs assigned to this checker in the current edition (regardless of
   * date), so Checkers 1, 2 and 3 can open them from Home (S-06).
   */
  watchAssignedQualification(
    email: string,
    next: (value: { editionId: string | null; runs: CompetitionRun[] }) => void,
    error: (code: string) => void,
  ): Stop {
    let stopRuns: Stop = () => undefined;
    let editionId: string | null = null;
    const stopPointer = onSnapshot(
      doc(this.firestore, CURRENT_EDITION_PATH),
      (snapshot) => {
        const current: unknown = snapshot.data()?.['editionId'];
        if (typeof current !== 'string') {
          stopRuns();
          editionId = null;
          next({ editionId: null, runs: [] });
          return;
        }
        if (current === editionId) {
          return;
        }
        stopRuns();
        editionId = current;
        const runsRef = collection(
          this.firestore,
          EDITIONS_COLLECTION,
          current,
          SCHEDULE_SUBCOLLECTION,
        );
        stopRuns = onSnapshot(
          query(runsRef, where('judgeEmails', 'array-contains', email.toLowerCase())),
          (runsSnap) => {
            const runs = runsSnap.docs
              .map((d) => read('run', d, toRun))
              .filter((r): r is CompetitionRun => r !== null && Boolean(r.task.qualification))
              .sort(
                (a, b) =>
                  a.task.name.localeCompare(b.task.name) || a.team.name.localeCompare(b.team.name),
              );
            next({ editionId: current, runs });
          },
          (err) => error(err.code),
        );
      },
      (err) => error(err.code),
    );
    return () => {
      stopPointer();
      stopRuns();
    };
  }

  /**
   * Keeps every task and all runs of this judge on the device, so that a run never opened before can
   * be scored without a connection.
   */
  keepOnDevice(email: string): Stop {
    let stops: Stop[] = [];
    let editionId: unknown;
    const ignore = (error: FirestoreError) =>
      console.error('keeping the competition on this device failed', error.code);
    const stopPointer = onSnapshot(
      doc(this.firestore, CURRENT_EDITION_PATH),
      (snapshot) => {
        const current: unknown = snapshot.data()?.['editionId'];
        if (current === editionId || typeof current !== 'string') {
          return;
        }
        editionId = current;
        stops.forEach((stop) => stop());
        const edition = doc(this.firestore, EDITIONS_COLLECTION, current);
        const runs = collection(edition, SCHEDULE_SUBCOLLECTION);
        stops = [
          onSnapshot(collection(edition, TASKS_SUBCOLLECTION), () => undefined, ignore),
          onSnapshot(
            query(runs, where('judgeEmails', 'array-contains', email.toLowerCase())),
            () => undefined,
            ignore,
          ),
        ];
      },
      ignore,
    );
    return () => {
      stopPointer();
      stops.forEach((stop) => stop());
    };
  }

  /**
   * Submits a score and marks its run, all or nothing. Works offline: Firestore queues it on the
   * device. The promise settles only when the server answers, so follow `watchScore` instead.
   */
  submit(key: ScoreKey, score: StoredScore): Promise<void> {
    const edition = doc(this.firestore, EDITIONS_COLLECTION, key.editionId);
    const batch = writeBatch(this.firestore);
    batch.set(this.scoreRef(key), { ...score, submittedAt: serverTimestamp() });
    batch.update(doc(edition, SCHEDULE_SUBCOLLECTION, key.runId), { hasScores: true });
    return batch.commit();
  }

  private scoreRef({ uid, editionId, runId }: ScoreKey): DocumentReference {
    const edition = doc(this.firestore, EDITIONS_COLLECTION, editionId);
    return doc(edition, SCORES_SUBCOLLECTION, scoreId(uid, runId));
  }
}

/** A malformed document counts as missing, and is logged. */
function read<T>(
  kind: string,
  snapshot: DocumentSnapshot,
  convert: (stored: { id: string; data: DocumentData }) => T,
): T | null {
  const data = snapshot.data();
  if (!data) {
    return null;
  }
  try {
    return convert({ id: snapshot.id, data });
  } catch (error) {
    console.error(`the ${kind} can't be scored`, error);
    return null;
  }
}

function toRuleChange(version: string, data: DocumentData): RuleChange {
  const { decision, timeDeductions, items } = data;
  return { version: Number(version), decision, timeDeductions, items };
}
