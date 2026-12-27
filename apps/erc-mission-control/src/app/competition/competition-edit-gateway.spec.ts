import { TestBed } from '@angular/core/testing';
import {
  type Competition,
  type CompetitionEdit,
  type EditTarget,
  editRows,
  parseCompetition,
  toStoredSlot,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { Timestamp, getDocFromServer, getDocsFromServer, runTransaction } from 'firebase/firestore';
import { sampleRows } from '../../../../../libs/data-access/src/lib/competition.sample';
import { CompetitionEditGateway, SaveError } from './competition-edit-gateway';
import { buildTemplate } from './template';
import { readXlsx } from './xlsx';

type Ref = { path: string };
type Data = Record<string, unknown>;

// No async or spread here: the build turns them into helpers that a hoisted mock can't reach yet.
vi.mock('firebase/firestore', (original) =>
  original<typeof import('firebase/firestore')>().then((actual) => {
    const ref = (parent: { path?: string }, ...segments: string[]) => ({
      path: [parent.path].concat(segments).filter(Boolean).join('/'),
      id: 'random-id',
    });
    return Object.assign({}, actual, {
      doc: ref,
      collection: ref,
      getDocFromServer: vi.fn<typeof getDocFromServer>(),
      getDocsFromServer: vi.fn<typeof getDocsFromServer>(),
      runTransaction: vi.fn<typeof runTransaction>(),
    });
  }),
);

const HEAD = 'head-1';
const RUN_1 = '2027-09-10-0900~probing~T01';
const RUN_2 = '2027-09-10-1000~probing~T02';

function sample(): Competition {
  const result = parseCompetition(readXlsx(buildTemplate({ ...sampleRows() })));
  if (!result.ok) {
    throw new Error('the sample must be valid');
  }
  return result.competition;
}

/** The transaction against the real rules is covered by the rules tests and the e2e. */
describe('CompetitionEditGateway', () => {
  const store = new Map<string, Data>();
  /** Runs before each transaction, as another device would. */
  let meanwhile: () => void;
  /** Loses the answer of the next commit. */
  let loseAnswer: boolean;

  function snapshot(path: string) {
    const data = store.get(path);
    return { id: path.split('/').at(-1), exists: () => !!data, data: () => data };
  }

  beforeEach(() => {
    store.clear();
    meanwhile = () => undefined;
    loseAnswer = false;
    const { teams, tasks, runs } = sample();
    store.set('config/currentEdition', { editionId: 'e1', name: 'ERC 2027' });
    store.set('editions/e1', { name: 'ERC 2027' });
    teams.forEach(({ id, ...team }) => store.set(`editions/e1/teams/${id}`, team));
    tasks.forEach(({ id, ...task }, order) =>
      store.set(`editions/e1/tasks/${id}`, { ...task, order }),
    );
    runs.forEach((run) =>
      store.set(`editions/e1/schedule/${run.id}`, {
        ...toStoredSlot(run, (date) => Timestamp.fromDate(date)),
      }),
    );

    vi.mocked(getDocFromServer).mockImplementation(
      async (ref) => snapshot((ref as unknown as Ref).path) as never,
    );
    vi.mocked(getDocsFromServer).mockImplementation(async (query) => {
      const prefix = `${(query as unknown as Ref).path}/`;
      const docs = [...store.keys()].filter((path) => path.startsWith(prefix)).map(snapshot);
      return { docs } as never;
    });
    vi.mocked(runTransaction).mockImplementation(async (_, run) => {
      meanwhile();
      const writes: (() => void)[] = [];
      const transaction = {
        get: async ({ path }: Ref) => snapshot(path),
        set: ({ path }: Ref, data: Data) => writes.push(() => store.set(path, data)),
        update: ({ path }: Ref, data: Data) =>
          writes.push(() => store.set(path, { ...store.get(path), ...data })),
        delete: ({ path }: Ref) => writes.push(() => store.delete(path)),
      };
      const result = await run(transaction as never);
      writes.forEach((write) => write());
      if (loseAnswer) {
        loseAnswer = false;
        throw Object.assign(new Error('lost'), { code: 'unavailable' });
      }
      return result;
    });
    TestBed.configureTestingModule({ providers: [{ provide: FIRESTORE, useValue: {} }] });
  });

  const gateway = () => TestBed.inject(CompetitionEditGateway);
  const revision = () => store.get('editions/e1')?.['revision'];

  async function opened(target: EditTarget, key: string) {
    const { competition } = (await gateway().load())!;
    return editRows(competition, target).find((row) => row.key === key)!.cells;
  }

  async function change(target: EditTarget, key: string, cells: Record<string, string>) {
    const before = await opened(target, key);
    const edit: CompetitionEdit = {
      action: 'change',
      target,
      key,
      cells: { ...before, ...cells },
    };
    return { edit, before, save: () => gateway().save('e1', edit, before, HEAD) };
  }

  it('loads the current edition; a missing revision and rules version have defaults', async () => {
    const edition = await gateway().load();

    expect(edition).toEqual({
      editionId: 'e1',
      name: 'ERC 2027',
      revision: 0,
      rulesVersions: { probing: 1, presentation: 1 },
      scoredRuns: [],
      competition: sample(),
    });
  });

  it('loads nothing without an edition, or from a seeded one without tasks', async () => {
    store.delete('editions/e1/tasks/probing');
    store.delete('editions/e1/tasks/presentation');
    expect(await gateway().load()).toBeNull();
    store.delete('config/currentEdition');
    expect(await gateway().load()).toBeNull();
  });

  it('stores a moved run under its id and keeps fields it does not know', async () => {
    store.get(`editions/e1/schedule/${RUN_1}`)!['laterSlice'] = true;
    const { save } = await change('schedule', RUN_1, { start: '11:00', end: '11:30' });

    const result = await save();

    expect(result).toMatchObject({ kind: 'saved', edition: { revision: 1 } });
    expect(revision()).toBe(1);
    expect(store.get(`editions/e1/schedule/${RUN_1}`)).toMatchObject({
      startsAt: Timestamp.fromDate(new Date('2027-09-10T09:00:00Z')),
      laterSlice: true,
    });
    expect(result.kind === 'saved' && result.edition).toEqual(await gateway().load());
  });

  it('writes a team name into its runs, and leaves the others alone', async () => {
    const other = store.get(`editions/e1/schedule/${RUN_2}`);
    await (await change('teams', 'T01', { name: 'Alpha' })).save();

    expect(store.get('editions/e1/teams/T01')).toMatchObject({ name: 'Alpha' });
    expect(store.get(`editions/e1/schedule/${RUN_1}`)).toMatchObject({ teamName: 'Alpha' });
    expect(store.get(`editions/e1/schedule/${RUN_2}`)).toBe(other);
  });

  it('raises the rules version for changed rules only, and keeps the order', async () => {
    await (await change('tasks', 'presentation', { name: 'Talk' })).save();
    expect(store.get('editions/e1/tasks/presentation')).not.toHaveProperty('rulesVersion');

    await (await change('items', 'presentation\nO/PRS-010', { title: 'Talk' })).save();
    expect(store.get('editions/e1/tasks/presentation')).toMatchObject({
      name: 'Talk',
      order: 1,
      rulesVersion: 2,
    });
    expect(store.get('editions/e1/tasks/probing')).not.toHaveProperty('rulesVersion');
  });

  it('stores the answer for a change that affects points, next to the new version', async () => {
    const { edit, before } = await change('items', 'presentation\nO/PRS-010', { points: '60' });

    expect(await gateway().save('e1', edit, before, HEAD)).toMatchObject({ kind: 'undecided' });
    expect(revision()).toBeUndefined();

    const saved = await gateway().save('e1', edit, before, HEAD, 'recalculate');
    expect(saved).toMatchObject({ kind: 'saved', edition: { rulesVersions: { presentation: 2 } } });
    expect(store.get('editions/e1/tasks/presentation')).toMatchObject({ rulesVersion: 2 });
    expect(store.get('editions/e1/tasks/presentation/ruleChanges/2')).toMatchObject({
      decision: 'recalculate',
      decidedBy: HEAD,
      timeDeductions: [],
      items: [{ ruleId: 'O/PRS-010', points: 60, type: 'manual' }],
    });
  });

  it('stores that a text change has no effect on points, without asking', async () => {
    await (await change('items', 'probing\nO/PRB-010', { description: 'Clearer.' })).save();
    expect(store.get('editions/e1/tasks/probing/ruleChanges/2')).toMatchObject({
      decision: 'noEffect',
      items: [{ ruleId: 'O/PRB-010', points: 40, maxCount: 3 }, {}, {}, {}],
    });
  });

  it('does not delete a run with a score, also one that arrives during the save', async () => {
    const before = await opened('schedule', RUN_1);
    const remove = () =>
      gateway().save('e1', { action: 'remove', target: 'schedule', key: RUN_1 }, before, HEAD);
    const path = `editions/e1/schedule/${RUN_1}`;
    meanwhile = () => store.set(path, { ...store.get(path), hasScores: true });

    const refused = {
      kind: 'problems',
      problems: [{ message: "This run already has a score, so it can't be deleted" }],
    };
    expect(await remove()).toMatchObject(refused);
    expect(await remove()).toMatchObject(refused);
    expect(store.has(path)).toBe(true);
    expect((await gateway().load())?.scoredRuns).toEqual([RUN_1]);
  });

  it('writes nothing for an edit with problems', async () => {
    const { save } = await change('teams', 'T01', { name: '' });
    expect(await save()).toMatchObject({ kind: 'problems', problems: [{ column: 'name' }] });
    expect(revision()).toBeUndefined();
  });

  it('reports a conflict only when the same row changed', async () => {
    const mine = await change('teams', 'T01', { origin: 'Mine' });
    await (await change('teams', 'T02', { origin: 'Other row' })).save();
    await (await change('teams', 'T01', { name: 'Theirs' })).save();

    expect(await mine.save()).toMatchObject({ kind: 'conflict', cells: { name: 'Theirs' } });

    const unrelated = await change('teams', 'T01', { origin: 'Mine' });
    await (await change('teams', 'T02', { origin: 'Again' })).save();
    expect(await unrelated.save()).toMatchObject({ kind: 'saved' });
  });

  it('says so when the row was deleted meanwhile', async () => {
    const mine = await change('schedule', RUN_1, { start: '08:00' });
    await gateway().save(
      'e1',
      { action: 'remove', target: 'schedule', key: RUN_1 },
      mine.before,
      HEAD,
    );
    expect(await mine.save()).toMatchObject({ kind: 'conflict', cells: null });
  });

  it('starts again when another edit lands during the save', async () => {
    const mine = await change('teams', 'T01', { origin: 'Mine' });
    meanwhile = () => {
      meanwhile = () => undefined;
      store.set('editions/e1/teams/T02', { name: 'Theirs', origin: 'X' });
      store.set('editions/e1', { name: 'ERC 2027', revision: 1 });
      store.set(`editions/e1/schedule/${RUN_2}`, {
        ...store.get(`editions/e1/schedule/${RUN_2}`),
        teamName: 'Theirs',
        teamOrigin: 'X',
      });
    };

    expect(await mine.save()).toMatchObject({ kind: 'saved', edition: { revision: 2 } });
    expect(store.get('editions/e1/teams/T02')).toMatchObject({ name: 'Theirs' });
  });

  it('stops when another competition was imported, before or during the save', async () => {
    const mine = await change('teams', 'T01', { origin: 'Mine' });
    const importOther = () =>
      store.set('config/currentEdition', { editionId: 'e2', name: 'ERC 2028' });
    meanwhile = importOther;
    expect(await mine.save()).toEqual({ kind: 'editionChanged' });
    expect(await mine.save()).toEqual({ kind: 'editionChanged' });
    expect(revision()).toBeUndefined();
  });

  it.each<[string, () => Promise<{ save: () => Promise<unknown> }>]>([
    ['change', () => change('teams', 'T01', { origin: 'Mine' })],
    ['corrected judge', () => change('judges', 'jo.judge@example.test', { email: 'jo@new.test' })],
    [
      'added run',
      async () => {
        const cells = { ...(await opened('schedule', RUN_1)), start: '12:00', end: '12:30' };
        const edit = { action: 'add', target: 'schedule', key: 'new', cells } as const;
        return { save: () => gateway().save('e1', edit, null, HEAD) };
      },
    ],
    [
      'added team',
      async () => {
        const cells = { id: 'T03', name: 'New', origin: 'Italy' };
        const edit = { action: 'add', target: 'teams', key: 'T03', cells } as const;
        return { save: () => gateway().save('e1', edit, null, HEAD) };
      },
    ],
    [
      'deleted run',
      async () => {
        const edit = { action: 'remove', target: 'schedule', key: RUN_1 } as const;
        const before = await opened('schedule', RUN_1);
        return { save: () => gateway().save('e1', edit, before, HEAD) };
      },
    ],
  ])('applies a %s once when the first answer is lost', async (_, prepare) => {
    const { save } = await prepare();
    loseAnswer = true;

    await expect(save()).rejects.toMatchObject({ maybeStored: true });
    expect(await save()).toMatchObject({ kind: 'saved' });
    expect(revision()).toBe(1);
  });

  it('is certain that nothing was stored when loading fails or the server refuses', async () => {
    const { save } = await change('teams', 'T01', { origin: 'Mine' });
    const fail = (code: string) => Object.assign(new Error(code), { code });

    vi.mocked(getDocFromServer).mockRejectedValueOnce(fail('unavailable'));
    await expect(save()).rejects.toMatchObject({ code: 'unavailable', maybeStored: false });

    vi.mocked(runTransaction).mockRejectedValueOnce(fail('permission-denied'));
    const refused = await save().catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(SaveError);
    expect(refused).toMatchObject({ code: 'permission-denied', maybeStored: false });
  });

  it('creates ids for new runs', () => {
    expect(gateway().newRunId()).toBe('random-id');
  });

  it('refuses to turn a run an earlier attempt already added into another one', async () => {
    const cells = { ...(await opened('schedule', RUN_1)), start: '12:00', end: '12:30' };
    const edit = { action: 'add', target: 'schedule', key: 'new', cells } as const;
    loseAnswer = true;
    await expect(gateway().save('e1', edit, null, HEAD)).rejects.toMatchObject({
      maybeStored: true,
    });

    const retry = { ...edit, cells: { ...cells, teamId: 'T02' } };
    expect(await gateway().save('e1', retry, null, HEAD)).toMatchObject({
      kind: 'problems',
      problems: [{ message: expect.stringContaining('already added this run') }],
    });
    expect(store.get('editions/e1/schedule/new')).toMatchObject({ teamId: 'T01' });
  });

  it('stays unsure when the SDK repeats a lost commit and the connection then drops', async () => {
    const { save } = await change('teams', 'T01', { origin: 'Mine' });
    const once = vi.mocked(runTransaction).getMockImplementation()!;
    // The SDK repeats an unanswered commit inside runTransaction, and finds the edition moved.
    vi.mocked(runTransaction).mockImplementationOnce(async (firestore, run) => {
      loseAnswer = true;
      await once(firestore, run).catch(() => undefined);
      const repeated = await once(firestore, run);
      vi.mocked(getDocFromServer).mockRejectedValueOnce(
        Object.assign(new Error('offline'), { code: 'unavailable' }),
      );
      return repeated;
    });

    await expect(save()).rejects.toMatchObject({ maybeStored: true });
    expect(store.get('editions/e1/teams/T01')).toMatchObject({ origin: 'Mine' });
  });

  describe('on a connection that passes no data', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('gives up, and an attempt it reported as not saved is never stored', async () => {
      const { save } = await change('teams', 'T01', { origin: 'Mine' });
      const once = vi.mocked(runTransaction).getMockImplementation()!;
      let arrive!: () => void;
      const stalled = new Promise<void>((resolve) => (arrive = resolve));
      vi.mocked(runTransaction).mockImplementationOnce(async (firestore, run) => {
        await stalled;
        return once(firestore, run);
      });
      const failure = save().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await failure).toMatchObject({
        code: 'deadline-exceeded',
        maybeStored: false,
      });

      arrive();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(revision()).toBeUndefined();
      expect(store.get('editions/e1/teams/T01')).not.toMatchObject({ origin: 'Mine' });
    });

    it('is unsure when the commit was already sent', async () => {
      const { save } = await change('teams', 'T01', { origin: 'Mine' });
      const once = vi.mocked(runTransaction).getMockImplementation()!;
      vi.mocked(runTransaction).mockImplementationOnce(async (firestore, run) => {
        await once(firestore, run);
        return new Promise<never>(() => undefined);
      });
      const failure = save().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await failure).toMatchObject({ maybeStored: true });
    });
  });
});
