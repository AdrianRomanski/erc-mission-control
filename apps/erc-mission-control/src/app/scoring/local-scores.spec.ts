import { TestBed } from '@angular/core/testing';
import { type LocalScore, LocalScores, keyOf } from './local-scores';

function score(change: Partial<LocalScore> = {}, runId = 'r1'): LocalScore {
  return {
    uid: 'u1',
    editionId: 'e1',
    run: {
      id: runId,
      taskId: 'probing',
      taskName: 'Probing',
      teamId: 'T01',
      teamName: 'Alpha',
      startsAt: `2027-09-10T0${runId.slice(1)}:00:00Z`,
    },
    judgeName: 'Jo',
    rules: { version: 1, timeDeductions: [], items: [] },
    entries: { seconds: 60, items: [] },
    changed: true,
    basedOn: null,
    submission: null,
    ...change,
  };
}

describe('LocalScores', () => {
  const fresh = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(LocalScores);
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('has a score back after a reload, for its own judge only', () => {
    fresh().save(score());
    const reloaded = fresh();
    expect(reloaded.get(keyOf(score()))).toEqual(score());
    expect(reloaded.get({ ...keyOf(score()), uid: 'u2' })).toBeNull();
    expect(reloaded.unsent('u2')).toEqual([]);
  });

  it('lists what the jury does not have, by start', () => {
    const scores = fresh();
    scores.save(score({}, 'r3'));
    scores.save(score({ changed: false, submission: { id: 's', confirmed: false } }, 'r2'));
    scores.save(score({ changed: false, submission: { id: 's', confirmed: true } }, 'r1'));
    expect(scores.unsent('u1').map(({ run }) => run.id)).toEqual(['r2', 'r3']);
  });

  it('forgets a removed score', () => {
    const scores = fresh();
    scores.save(score());
    scores.remove(keyOf(score()));
    expect(scores.get(keyOf(score()))).toBeNull();
    expect(fresh().unsent('u1')).toEqual([]);
  });

  it('keeps the entry on the page and says so when the device is full', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const scores = fresh();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    scores.save(score());
    expect(scores.failed()).toBe(true);
    expect(scores.get(keyOf(score()))).toEqual(score());

    full.mockRestore();
    scores.save(score());
    expect(scores.failed()).toBe(false);
  });

  it('keeps warning, and keeps the entries, until that score itself is stored', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const scores = fresh();
    const setItem = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key.endsWith('r1')) {
        throw new Error('QuotaExceededError');
      }
      setItem.call(this, key, value);
    });
    scores.save(score());
    scores.save(score({}, 'r2'));
    expect(scores.failed()).toBe(true);
    // Another tab changes the other score.
    window.dispatchEvent(new StorageEvent('storage', { key: 'erc.score.u1.e1.r2' }));
    expect(scores.get(keyOf(score()))).toEqual(score());

    // Room again: the next save of any score stores this one too.
    full.mockRestore();
    scores.save(score({}, 'r2'));
    expect(scores.failed()).toBe(false);
    expect(fresh().unsent('u1')).toHaveLength(2);
  });

  it('skips a damaged entry and keeps the others', () => {
    fresh().save(score());
    localStorage.setItem('erc.score.u1.e1.bad', '{"uid":"u1"}');
    localStorage.setItem('erc.score.u1.e1.worse', 'x');
    expect(fresh().unsent('u1')).toHaveLength(1);
  });

  it('follows another tab', () => {
    const scores = fresh();
    localStorage.setItem('erc.score.u1.e1.r1', JSON.stringify(score()));
    window.dispatchEvent(new StorageEvent('storage', { key: 'erc.score.u1.e1.r1' }));
    expect(scores.unsent('u1')).toHaveLength(1);
  });
});
