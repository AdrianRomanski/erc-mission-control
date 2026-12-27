import type { StoredScore } from '@erc-mission-control/data-access';
import type { LocalScore } from './local-scores';
import type { RemoteScore } from './score-gateway';
import { isConflict, scoreStatus } from './score-status';

const local = (change: Partial<LocalScore>) =>
  ({ changed: false, basedOn: null, submission: null, ...change }) as LocalScore;
const submitted = (confirmed = false) => local({ submission: { id: 'mine', confirmed } });
const remote = (id: string | null, state: Partial<RemoteScore> = {}): RemoteScore => ({
  score: id === null ? null : ({ submissionId: id } as StoredScore),
  pending: false,
  fromCache: false,
  ...state,
});

describe('scoreStatus', () => {
  it.each([
    ['none', null, null, null],
    ['none', null, remote(null), null],
    ['sent', null, remote('mine'), null],
    ['draft', local({ changed: true }), remote(null), null],
    ['changed', local({ changed: true }), remote('mine'), null],
    // Submitted here: waiting until the server answers.
    ['waiting', submitted(), null, null],
    ['waiting', submitted(), remote('mine', { pending: true, fromCache: true }), null],
    ['waiting', submitted(), remote(null, { fromCache: true }), null],
    ['sent', submitted(), remote('mine'), null],
    // The snapshot from before the submission must not look like a refusal.
    ['waiting', submitted(), remote(null), 'mine'],
    ['refused', submitted(), remote(null), null],
    ['refused', submitted(), remote('theirs'), null],
    // Confirmed once, so an empty cache doesn't take it back.
    ['sent', submitted(true), remote(null, { fromCache: true }), null],
  ] as const)('is %s', (status, device, server, sending) => {
    expect(scoreStatus(device, server, sending)).toBe(status);
  });

  it('is refused when the server said so, unless it has the score after all', () => {
    expect(scoreStatus(submitted(), null, null, 'mine')).toBe('refused');
    expect(scoreStatus(submitted(), remote('mine'), null, 'mine')).toBe('sent');
    expect(scoreStatus(submitted(), null, null, 'earlier')).toBe('waiting');
  });
});

describe('isConflict', () => {
  const conflict = (device: LocalScore, server: RemoteScore) =>
    isConflict(device, server, scoreStatus(device, server));

  it('is another score than the one this device started from', () => {
    expect(conflict(local({ changed: true }), remote('theirs'))).toBe(true);
    expect(conflict(submitted(), remote('theirs'))).toBe(true);
  });

  it('is not the score it started from, or its own submission', () => {
    expect(conflict(local({ changed: true, basedOn: 'theirs' }), remote('theirs'))).toBe(false);
    expect(conflict({ ...submitted(), changed: true }, remote('mine'))).toBe(false);
    expect(conflict(submitted(), remote(null))).toBe(false);
  });
});
