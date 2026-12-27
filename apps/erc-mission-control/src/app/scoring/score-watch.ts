import { type Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthSession } from '../auth/auth-session';
import { type LocalScore, LocalScores, type ScoreKey } from './local-scores';
import { type RemoteScore, ScoreGateway } from './score-gateway';
import { type ScoreStatus, scoreStatus } from './score-status';

export interface WatchedScore {
  /** Null while nobody is signed in. */
  key: Signal<ScoreKey | null>;
  local: Signal<LocalScore | null>;
  remote: Signal<RemoteScore | null>;
  status: Signal<ScoreStatus>;
  /** Set it when a submission is handed to Firestore; it clears itself. */
  setSending(submissionId: string | null): void;
  /** Set it when the server refused a submission. */
  setRefused(submissionId: string): void;
}

/** Follows the signed-in judge's score of a run on this device and on the server. Call it in an injection context. */
export function injectScore(run: () => Omit<ScoreKey, 'uid'>): WatchedScore {
  const session = inject(AuthSession);
  const gateway = inject(ScoreGateway);
  const locals = inject(LocalScores);
  const remote = signal<RemoteScore | null>(null);
  const sending = signal<string | null>(null);
  const refused = signal<string | null>(null);
  /** Bumped to listen again: Firestore ends a listener after an error. */
  const attempt = signal(0);
  let ended = false;
  const key = computed(
    () => {
      const uid = session.user()?.uid;
      return uid ? { uid, ...run() } : null;
    },
    {
      equal: (a, b) => a?.uid === b?.uid && a?.editionId === b?.editionId && a?.runId === b?.runId,
    },
  );
  const local = computed(() => {
    const current = key();
    return current && locals.get(current);
  });

  // Another run: what was sent for the last one says nothing about it.
  effect(() => {
    key();
    sending.set(null);
    refused.set(null);
  });
  effect((onCleanup) => {
    const current = key();
    attempt();
    if (current) {
      ended = false;
      const stop = gateway.watchScore(
        current,
        (score) => remote.set(score),
        (code) => {
          console.error('score listener failed', code);
          ended = true;
          remote.set(null);
          // A server that won't show the judge their score doesn't take it either.
          if (code === 'permission-denied') {
            refused.set(untracked(local)?.submission?.id ?? null);
          }
        },
      );
      onCleanup(stop);
    }
    onCleanup(() => remote.set(null));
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
    key,
    local,
    remote,
    status: computed(() => scoreStatus(local(), remote(), sending(), refused())),
    setSending: (id) => {
      sending.set(id);
      if (ended && id) {
        attempt.update((n) => n + 1);
      }
    },
    setRefused: (id) => {
      sending.set(null);
      refused.set(id);
    },
  };
}
