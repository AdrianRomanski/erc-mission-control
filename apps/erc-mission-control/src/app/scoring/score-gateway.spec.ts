import { TestBed } from '@angular/core/testing';
import type { StoredScore } from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { Timestamp, onSnapshot, writeBatch } from 'firebase/firestore';
import { type RemoteScore, type RunSheet, ScoreGateway } from './score-gateway';

// No async or spread here: the build turns them into helpers that a hoisted mock can't reach yet.
vi.mock('firebase/firestore', (original) =>
  original<typeof import('firebase/firestore')>().then((actual) => {
    const ref = (parent: { path?: string }, ...segments: string[]) => ({
      path: [parent.path].concat(segments).filter(Boolean).join('/'),
    });
    return Object.assign({}, actual, {
      doc: ref,
      collection: ref,
      query: (source: { path: string }, filter: unknown) => ({ path: source.path, filter }),
      where: (...filter: unknown[]) => filter,
      serverTimestamp: () => 'now',
      onSnapshot: vi.fn<typeof onSnapshot>(),
      writeBatch: vi.fn<typeof writeBatch>(),
    });
  }),
);

/** The writes against the real rules are covered by the rules tests and the e2e. */
describe('ScoreGateway', () => {
  const KEY = { uid: 'u1', editionId: 'e1', runId: 'r1' };
  let listeners: Map<string, (snapshot: unknown) => void>;
  let stopped: string[];

  const gateway = () => TestBed.inject(ScoreGateway);
  const snapshot = (id: string, data: object | null, fromCache = false, pending = false) => ({
    id,
    exists: () => data !== null,
    data: () => data ?? undefined,
    metadata: { fromCache, hasPendingWrites: pending },
  });
  const run = {
    startsAt: Timestamp.fromMillis(0),
    endsAt: Timestamp.fromMillis(1),
    taskId: 'probing',
    taskName: 'Probing',
    teamId: 'T01',
    teamName: 'Alpha',
    teamOrigin: 'Poland',
    judges: [],
  };

  beforeEach(() => {
    listeners = new Map();
    stopped = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(onSnapshot).mockReset();
    vi.mocked(onSnapshot).mockImplementation(((ref: { path: string }, ...rest: unknown[]) => {
      const next = rest.find((argument) => typeof argument === 'function');
      listeners.set(ref.path, next as (snapshot: unknown) => void);
      return () => stopped.push(ref.path);
    }) as never);
    TestBed.configureTestingModule({ providers: [{ provide: FIRESTORE, useValue: {} }] });
  });

  it('reports a score with where it is', () => {
    const seen: RemoteScore[] = [];
    gateway().watchScore(
      KEY,
      (score) => seen.push(score),
      () => undefined,
    );
    const next = listeners.get('editions/e1/scores/u1~r1')!;
    next(snapshot('u1~r1', null, true));
    next(snapshot('u1~r1', { submissionId: 's' }, true, true));
    expect(seen).toEqual([
      { score: null, pending: false, fromCache: true },
      { score: { submissionId: 's' }, pending: true, fromCache: true },
    ]);
  });

  it('puts the run, its task and the rule changes together, and stops them all', () => {
    const seen: RunSheet[] = [];
    const stop = gateway().watchSheet(
      'e1',
      'r1',
      (sheet) => seen.push(sheet),
      () => undefined,
    );
    listeners.get('editions/e1/schedule/r1')!(snapshot('r1', run, true));
    expect(seen).toEqual([]);

    const task = { name: 'Probing', timeDeductions: [], items: [], rulesVersion: 2 };
    listeners.get('editions/e1/tasks/probing')!(snapshot('probing', task));
    listeners.get('editions/e1/tasks/probing/ruleChanges')!({
      docs: [snapshot('2', { decision: 'keep', timeDeductions: [], items: [], decidedBy: 'h' })],
    });
    listeners.get('config/currentEdition')!(snapshot('currentEdition', { editionId: 'e2' }));
    expect(seen[seen.length - 1]).toMatchObject({
      run: { id: 'r1', team: { id: 'T01' } },
      task: { id: 'probing' },
      rulesVersion: 2,
      changes: [{ version: 2, decision: 'keep', timeDeductions: [], items: [] }],
      current: false,
      fromCache: true,
    });
    // A second snapshot of the run opens no second listener.
    listeners.get('editions/e1/schedule/r1')!(snapshot('r1', run));
    stop();
    expect(stopped).toHaveLength(4);
  });

  it('reports a deleted run', () => {
    const seen: RunSheet[] = [];
    gateway().watchSheet(
      'e1',
      'r1',
      (sheet) => seen.push(sheet),
      () => undefined,
    );
    listeners.get('editions/e1/schedule/r1')!(snapshot('r1', null));
    expect(seen[0]).toMatchObject({ run: null, task: null, fromCache: false });
  });

  it('keeps the tasks and own runs of the current edition, and follows a new one', () => {
    const stop = gateway().keepOnDevice('Jo@Example.test');
    const pointer = listeners.get('config/currentEdition')!;
    pointer(snapshot('currentEdition', { editionId: 'e1' }));
    pointer(snapshot('currentEdition', { editionId: 'e1' }));
    expect(vi.mocked(onSnapshot).mock.calls.map(([ref]) => ref)).toEqual([
      { path: 'config/currentEdition' },
      { path: 'editions/e1/tasks' },
      {
        path: 'editions/e1/schedule',
        filter: ['judgeEmails', 'array-contains', 'jo@example.test'],
      },
    ]);
    pointer(snapshot('currentEdition', { editionId: 'e2' }));
    expect(stopped).toEqual(['editions/e1/tasks', 'editions/e1/schedule']);
    stop();
    expect(stopped).toHaveLength(5);
  });

  it('submits the score and marks its run in one write', async () => {
    const writes: unknown[] = [];
    vi.mocked(writeBatch).mockReturnValue({
      set: ({ path }: { path: string }, data: unknown) => writes.push([path, data]),
      update: ({ path }: { path: string }, data: unknown) => writes.push([path, data]),
      commit: async () => writes.push('commit'),
    } as never);
    await gateway().submit(KEY, { submissionId: 's' } as StoredScore);
    expect(writes).toEqual([
      ['editions/e1/scores/u1~r1', { submissionId: 's', submittedAt: 'now' }],
      ['editions/e1/schedule/r1', { hasScores: true }],
      'commit',
    ]);
  });
});
