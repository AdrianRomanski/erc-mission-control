import type { LocalScore } from './local-scores';
import type { RemoteScore } from './score-gateway';

/**
 * Where a judge's score is:
 * - `none`: nothing entered.
 * - `draft`: entered here, never submitted.
 * - `changed`: submitted before, changed here since.
 * - `waiting`: submitted here, not confirmed by the server.
 * - `sent`: the jury has it.
 * - `refused`: submitted, and the server didn't take it.
 */
export type ScoreStatus = 'none' | 'draft' | 'changed' | 'waiting' | 'sent' | 'refused';

export const STATUS_LABELS: Record<ScoreStatus, string> = {
  none: '',
  draft: 'Not submitted yet',
  changed: 'Changes not submitted',
  waiting: 'Waiting to sync',
  sent: 'Sent to the jury',
  refused: 'Not accepted',
};

/**
 * Compares what this device submitted with what Firestore shows. `sending` is a submission handed to
 * Firestore on this page, whose first snapshot may still be on its way. `refused` is one that the
 * server refused, for when it doesn't let the judge read the score either.
 */
export function scoreStatus(
  local: LocalScore | null,
  remote: RemoteScore | null,
  sending: string | null = null,
  refused: string | null = null,
): ScoreStatus {
  if (!local) {
    return !remote?.score ? 'none' : remote.pending ? 'waiting' : 'sent';
  }
  if (local.changed || !local.submission) {
    return remote?.score ? 'changed' : 'draft';
  }
  const { id, confirmed } = local.submission;
  // What is stored decides, whatever became of the write's promise.
  if (remote?.score?.submissionId === id) {
    return remote.pending ? 'waiting' : 'sent';
  }
  if (confirmed) {
    return 'sent';
  }
  if (refused === id) {
    return 'refused';
  }
  // Only the server can say that it doesn't have it.
  return sending !== id && remote && !remote.fromCache ? 'refused' : 'waiting';
}

/** Another device of the same judge submitted meanwhile, so sending this one would replace that. */
export function isConflict(
  local: LocalScore | null,
  remote: RemoteScore | null,
  status: ScoreStatus,
): boolean {
  const stored = remote?.score?.submissionId;
  return (
    !!local &&
    !!stored &&
    (status === 'changed' || status === 'refused') &&
    stored !== local.basedOn &&
    stored !== local.submission?.id
  );
}
