// The app's own import and edit code at the size of a real event, against the real rules.
//
// The emulator doesn't enforce every production limit: it ignores the 10 MiB a transaction may hold,
// and may count rule lookups differently. A pass here doesn't prove those.
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Injector, runInInjectionContext } from '@angular/core';
import {
  type CellValue,
  type Competition,
  type CompetitionEdit,
  CURRENT_EDITION_PATH,
  type EditCells,
  type EditTarget,
  MAX_DOCUMENTS,
  TEMPLATE,
  editRows,
  parseCompetition,
} from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CompetitionEditGateway,
  SaveError,
} from '../../erc-mission-control/src/app/competition/competition-edit-gateway';
import { CompetitionGateway } from '../../erc-mission-control/src/app/competition/competition-gateway';

const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const LARGE_WRITE_TIMEOUT = 30_000;

const TEAMS = 124;
/** One number per task. The largest and the total match a real edition. */
const ITEMS_PER_TASK = [24, 22, 18, 16, 14, 12, 12, 10, 10, 8, 7, 5];
const RUNS = 354;
const RUNS_PER_DAY = 20;

/** The task and the first judge of every run, so that correcting either rewrites all runs. */
const BUSY_TASK = 'task-12';
const BUSY_JUDGE = 'jo.judge@example.test';

const HEAD_UID = 'headJudge-1';
const EDITION_ID = 'event';
const EDITION_NAME = 'ERC 2027';
/** Current before each import, so that a refused one has a pointer it could have moved. */
const PREVIOUS = { editionId: 'previous', name: 'ERC 2026' };

const EVENT = eventCompetition();

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-erc-mission-control',
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `editions/${PREVIOUS.editionId}`), { name: PREVIOUS.name });
    await setDoc(doc(db, CURRENT_EDITION_PATH), PREVIOUS);
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

function pad(n: number, length = 2): string {
  return String(n).padStart(length, '0');
}

/** Read by the import's parser, so it is a competition the app would accept. */
function eventCompetition(): Competition {
  // Numbered backwards: Firestore returns tasks by id, which must not pass for the stored order.
  const taskId = (task: number) => `task-${pad(ITEMS_PER_TASK.length - task)}`;
  const teams = Array.from({ length: TEAMS }, (_, i) => [
    `T${pad(i + 1, 3)}`,
    `Rover Team ${i + 1}`,
    `Country ${(i % 30) + 1}, University ${i + 1}`,
  ]);
  const tasks = ITEMS_PER_TASK.map((_, i) => [
    taskId(i),
    `Task ${i + 1}`,
    i % 2 === 0 ? '7:30 -10%; 12:30 -20%' : null,
  ]);
  const items = ITEMS_PER_TASK.flatMap((count, task) =>
    Array.from({ length: count }, (_, i) => itemRow(taskId(task), i)),
  );
  const runs = Array.from({ length: RUNS }, (_, i) => {
    const slot = i % RUNS_PER_DAY;
    const hour = pad(8 + Math.floor(slot / 2));
    const [start, end] = slot % 2 === 0 ? ['00', '25'] : ['30', '55'];
    const second = (i % 19) + 1;
    return [
      `2027-09-${pad(Math.floor(i / RUNS_PER_DAY) + 1)}`,
      `${hour}:${start}`,
      `${hour}:${end}`,
      BUSY_TASK,
      teams[i % TEAMS][0],
      BUSY_JUDGE,
      'Jo Judge',
      `judge-${second}@example.test`,
      `Judge ${second}`,
    ];
  });

  const sheet = (
    { name, columns }: (typeof TEMPLATE)[keyof typeof TEMPLATE],
    rows: CellValue[][],
  ): [string, CellValue[][]] => [
    name,
    [Object.values(columns).map(({ header }) => header), ...rows],
  ];
  const result = parseCompetition(
    Object.fromEntries([
      sheet(TEMPLATE.teams, teams),
      sheet(TEMPLATE.tasks, tasks),
      sheet(TEMPLATE.items, items),
      sheet(TEMPLATE.schedule, runs),
    ]),
  );
  if (!result.ok) {
    throw new Error(`The generated competition is invalid: ${JSON.stringify(result.problems)}`);
  }
  return result.competition;
}

/** Goes through the four item types. */
function itemRow(taskId: string, index: number): CellValue[] {
  const ruleId = (i: number) => `R-${pad((i + 1) * 10, 3)}`;
  const description = `Rule ${index + 1} of ${taskId}. `.padEnd(500, 'What the judge checks. ');
  const scoring: CellValue[][] = [
    ['per unit', 10, 3, null, null],
    ['yes/no', 20, null, ruleId(index - 1), null],
    ['penalty', -5, null, null, 3],
    ['manual', 15, null, null, null],
  ];
  return [taskId, ruleId(index), `Item ${index + 1}`, description, ...scoring[index % 4]];
}

/** The app's gateways, signed in with this role. */
function signedInAs(role: string) {
  const uid = `${role}-1`;
  const firestore = testEnv.authenticatedContext(uid, { role }).firestore();
  const injector = Injector.create({ providers: [{ provide: FIRESTORE, useValue: firestore }] });
  return runInInjectionContext(injector, () => {
    const gateway = new CompetitionGateway();
    return {
      importEvent: (competition = EVENT) =>
        gateway.importEdition({
          editionId: EDITION_ID,
          name: EDITION_NAME,
          createdBy: uid,
          competition,
        }),
      editing: new CompetitionEditGateway(),
    };
  });
}

/** Every stored document by path, read past the rules: a refused read would look like no data. */
async function storedDocuments(): Promise<Record<string, Record<string, unknown>>> {
  const documents: Record<string, Record<string, unknown>> = {};
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const pointer = await getDoc(doc(db, CURRENT_EDITION_PATH));
    documents[CURRENT_EDITION_PATH] = pointer.data() ?? {};
    const queries = [
      collection(db, 'editions'),
      // Also finds content whose edition document is missing.
      ...['teams', 'tasks', 'schedule'].map((name) => collectionGroup(db, name)),
    ];
    for (const { docs } of await Promise.all(queries.map((query) => getDocs(query)))) {
      docs.forEach((stored) => (documents[stored.ref.path] = stored.data()));
    }
  });
  return documents;
}

/** A change to one row, and the row as the form opened it. */
function change(
  target: EditTarget,
  key: string,
  cells: EditCells,
): [edit: CompetitionEdit, opened: EditCells] {
  const opened = editRows(EVENT, target).find((row) => row.key === key)!.cells;
  return [{ action: 'change', target, key, cells: { ...opened, ...cells } }, opened];
}

describe('an event-sized competition', () => {
  it('is the largest the app accepts', () => {
    const { teams, tasks, runs } = EVENT;
    expect([teams.length, tasks.length, runs.length]).toEqual([TEAMS, ITEMS_PER_TASK.length, RUNS]);
    expect(teams.length + tasks.length + runs.length).toBe(MAX_DOCUMENTS);
    expect(runs.every((run) => run.task.id === BUSY_TASK && run.judges.length === 2)).toBe(true);
  });
});

describe('importing an event-sized competition', () => {
  it(
    'stores all of it and makes it current',
    async () => {
      const headJudge = signedInAs('headJudge');
      await headJudge.importEvent();

      const stored = await headJudge.editing.load();
      expect(stored).toMatchObject({ editionId: EDITION_ID, name: EDITION_NAME, revision: 0 });
      expect(stored?.competition).toEqual(EVENT);
      expect((await storedDocuments())[CURRENT_EDITION_PATH]).toEqual({
        editionId: EDITION_ID,
        name: EDITION_NAME,
      });
    },
    LARGE_WRITE_TIMEOUT,
  );

  it(
    'stores nothing for a judge',
    async () => {
      const before = await storedDocuments();
      await expect(signedInAs('judge').importEvent()).rejects.toMatchObject({
        code: 'permission-denied',
      });
      expect(await storedDocuments()).toEqual(before);
    },
    LARGE_WRITE_TIMEOUT,
  );

  // One document's limit of 1 MiB. This doesn't prove the 10 MiB limit of the whole transaction,
  // which the emulator ignores.
  it(
    'stores nothing when one task is over 1 MiB',
    async () => {
      const [first, ...others] = EVENT.tasks;
      const [item, ...items] = first.items;
      const large = { ...item, description: 'x'.repeat(1024 * 1024) };
      const tasks = [{ ...first, items: [large, ...items] }, ...others];

      const before = await storedDocuments();
      await expect(signedInAs('headJudge').importEvent({ ...EVENT, tasks })).rejects.toMatchObject({
        code: 'invalid-argument',
      });
      expect(await storedDocuments()).toEqual(before);
    },
    LARGE_WRITE_TIMEOUT,
  );
});

describe('an edit that rewrites every run', () => {
  const RENAME_TASK = change('tasks', BUSY_TASK, { name: 'Renamed task' });

  beforeEach(async () => {
    await signedInAs('headJudge').importEvent();
  }, LARGE_WRITE_TIMEOUT);

  it(
    'renames a task in all of them',
    async () => {
      const { editing } = signedInAs('headJudge');
      const renamed = (task: { id: string; name: string }) =>
        task.id === BUSY_TASK ? { ...task, name: 'Renamed task' } : task;
      const expected = {
        teams: EVENT.teams,
        tasks: EVENT.tasks.map(renamed),
        runs: EVENT.runs.map((run) => ({ ...run, task: renamed(run.task) })),
      };

      const result = await editing.save(EDITION_ID, ...RENAME_TASK, HEAD_UID);

      expect(result).toMatchObject({ kind: 'saved', edition: { revision: 1 } });
      const stored = await editing.load();
      expect(stored?.revision).toBe(1);
      expect(stored?.competition).toEqual(expected);
    },
    LARGE_WRITE_TIMEOUT,
  );

  it(
    'corrects a judge in all of them',
    async () => {
      const { editing } = signedInAs('headJudge');
      const corrected = { email: 'joanna.judge@example.test', name: 'Joanna Judge' };
      const runs = EVENT.runs.map((run) => ({
        ...run,
        judges: run.judges.map((judge) => (judge.email === BUSY_JUDGE ? corrected : judge)),
      }));

      const result = await editing.save(
        EDITION_ID,
        ...change('judges', BUSY_JUDGE, corrected),
        HEAD_UID,
      );

      expect(result).toMatchObject({ kind: 'saved', edition: { revision: 1 } });
      const stored = await editing.load();
      expect(stored?.revision).toBe(1);
      expect(stored?.competition).toEqual({ ...EVENT, runs });
      // Stored next to the judges, but not part of what `load` returns.
      const documents = await storedDocuments();
      expect(
        runs.map(({ id }) => documents[`editions/${EDITION_ID}/schedule/${id}`]['judgeEmails']),
      ).toEqual(runs.map(({ judges }) => judges.map(({ email }) => email)));
    },
    LARGE_WRITE_TIMEOUT,
  );

  // "renames a task in all of them" lets the head judge save the same edit.
  it(
    'changes nothing for a judge',
    async () => {
      const before = await storedDocuments();
      const error: unknown = await signedInAs('judge')
        .editing.save(EDITION_ID, ...RENAME_TASK, HEAD_UID)
        .catch((reason: unknown) => reason);

      expect(error).toBeInstanceOf(SaveError);
      expect(error).toMatchObject({ code: 'permission-denied', maybeStored: false });
      expect(await storedDocuments()).toEqual(before);
    },
    LARGE_WRITE_TIMEOUT,
  );
});
