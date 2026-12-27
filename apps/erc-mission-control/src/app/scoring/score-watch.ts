import { type Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { type LocalScore, LocalScores, type ScoreKey } from './local-scores';
import { type RemoteScore, ScoreGateway } from './score-gateway';
import { type ScoreStatus, scoreStatus } from './score-status';

export interface WatchedScore {
  local: Signal<LocalScore | null>;
  remote: Signal<RemoteScore | null>;
  status: Signal<ScoreStatus>;
  /** Set it when a submission is handed to Firestore; it clears itself. */
  setSending(submissionId: string | null): void;
}

/** Follows one score on this device and on the server. Call it in an injection context. */
export function injectScore(key: () => ScoreKey | null): WatchedScore {
  const gateway = inject(ScoreGateway);
  const locals = inject(LocalScores);
  const remote = signal<RemoteScore | null>(null);
  const sending = signal<string | null>(null);
  const stableKey = computed(key, {
    equal: (a, b) => a?.uid === b?.uid && a?.editionId === b?.editionId && a?.runId === b?.runId,
  });
  const local = computed(() => {
    const current = stableKey();
    return current && locals.get(current);
  });

  effect((onCleanup) => {
    const current = stableKey();
    remote.set(null);
    sending.set(null);
    if (current) {
      onCleanup(gateway.watchScore(current, (score) => remote.set(score)));
    }
  });

  // Remembered, so the score still counts as sent when the server can't be asked.
  effect(() => {
    const [score, stored] = [local(), remote()];
    const submission = score?.submission;
    if (!score || !submission || stored?.score?.submissionId !== submission.id) {
      return;
    }
    untracked(() => {
      if (sending() === submission.id) {
        sending.set(null);
      }
      if (!stored.pending && !submission.confirmed) {
        locals.save({ ...score, submission: { ...submission, confirmed: true } });
      }
    });
  });

  return {
    local,
    remote,
    status: computed(() => scoreStatus(local(), remote(), sending())),
    setSending: (id) => sending.set(id),
  };
}
