import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  type Signal,
  computed,
  inject,
  signal,
} from '@angular/core';
import type { CompetitionRun, ScoreEntries, ScoringRules } from '@erc-mission-control/data-access';

const PREFIX = 'erc.score.';

/** What the score needs to know about its run, so it can be shown when the run is gone. */
export interface LocalRun {
  id: string;
  taskId: string;
  taskName: string;
  teamId: string;
  teamName: string;
  /** ISO time. */
  startsAt: string;
  qualification?: boolean;
}

export function toLocalRun({ id, task, team, startsAt }: CompetitionRun): LocalRun {
  return {
    id,
    taskId: task.id,
    taskName: task.name,
    teamId: team.id,
    teamName: team.name,
    startsAt: startsAt.toISOString(),
    ...(task.qualification ? { qualification: true } : {}),
  };
}

/**
 * What one judge entered for one run, on this device. Firestore forgets a write the server refuses,
 * so this copy is what makes sure that nothing entered is lost.
 */
export interface LocalScore {
  uid: string;
  editionId: string;
  run: LocalRun;
  judgeName: string;
  /** The rules the entries were made under. */
  rules: ScoringRules;
  entries: ScoreEntries;
  /** Changed since the last submission, or never submitted. */
  changed: boolean;
  /** The stored submission the entries started from. */
  basedOn: string | null;
  submission: { id: string; confirmed: boolean } | null;
}

export interface ScoreKey {
  uid: string;
  editionId: string;
  runId: string;
}

export function keyOf({ uid, editionId, run }: LocalScore): ScoreKey {
  return { uid, editionId, runId: run.id };
}

function storageKey({ uid, editionId, runId }: ScoreKey): string {
  return `${PREFIX}${uid}.${editionId}.${runId}`;
}

/** Every score entered on this device, kept in `localStorage`. */
@Injectable({ providedIn: 'root' })
export class LocalScores {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly scores = signal<ReadonlyMap<string, LocalScore>>(this.readAll());
  /** Keys the device refused to store; the only copy of those scores is on this page. */
  private readonly unstored = signal<ReadonlySet<string>>(new Set());
  private askedToPersist = false;

  /** The device refused to store some entries, so they live only as long as this page. */
  readonly failed: Signal<boolean> = computed(() => this.unstored().size > 0);

  constructor() {
    // Another tab of the app changed a score.
    const onStorage = ({ key }: StorageEvent) => {
      if (key !== null && !key.startsWith(PREFIX)) {
        return;
      }
      const stored = this.readAll();
      // What this page alone has must not give way to an older copy.
      this.unstored().forEach((name) => stored.set(name, this.scores().get(name)!));
      this.scores.set(stored);
    };
    this.window?.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => this.window?.removeEventListener('storage', onStorage));
  }

  get(key: ScoreKey): LocalScore | null {
    return this.scores().get(storageKey(key)) ?? null;
  }

  /** This judge's scores that the jury doesn't have yet, by start of the run. */
  unsent(uid: string): LocalScore[] {
    return [...this.scores().values()]
      .filter((score) => score.uid === uid && (score.changed || !score.submission?.confirmed))
      .sort((a, b) => a.run.startsAt.localeCompare(b.run.startsAt));
  }

  save(score: LocalScore): void {
    const key = storageKey(keyOf(score));
    this.scores.update((scores) => new Map(scores).set(key, score));
    // Those that failed before may fit now.
    const failed = [...new Set([...this.unstored(), key])].filter((name) => !this.write(name));
    this.unstored.set(new Set(failed));
    if (!this.askedToPersist) {
      this.askedToPersist = true;
      // Asks the browser not to clear this app's data when the device runs out of space.
      void this.window?.navigator.storage?.persist?.().catch(() => false);
    }
  }

  private write(name: string): boolean {
    try {
      this.window!.localStorage.setItem(name, JSON.stringify(this.scores().get(name)));
      return true;
    } catch (error) {
      console.error('storing a score on this device failed', error);
      return false;
    }
  }

  remove(key: ScoreKey): void {
    const name = storageKey(key);
    this.unstored.update((names) => new Set([...names].filter((other) => other !== name)));
    this.scores.update((scores) => new Map([...scores].filter(([k]) => k !== name)));
    try {
      this.window?.localStorage.removeItem(name);
    } catch {
      // Storage unavailable: nothing was stored.
    }
  }

  private readAll(): Map<string, LocalScore> {
    const scores = new Map<string, LocalScore>();
    try {
      const storage = this.window!.localStorage;
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)!;
        const score = key.startsWith(PREFIX) ? parse(storage.getItem(key)) : null;
        if (score) {
          scores.set(key, score);
        }
      }
    } catch (error) {
      console.error('reading the scores on this device failed', error);
    }
    return scores;
  }
}

function parse(text: string | null): LocalScore | null {
  try {
    const score = JSON.parse(text ?? '') as Partial<LocalScore> | null;
    const valid =
      typeof score?.run?.id === 'string' &&
      Array.isArray(score.rules?.items) &&
      Array.isArray(score.entries?.items);
    return valid ? (score as LocalScore) : null;
  } catch {
    return null;
  }
}
