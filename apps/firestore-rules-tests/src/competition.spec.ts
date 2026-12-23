import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type WriteBatch,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { MAX_DOCUMENTS } from '../../../libs/data-access/src/lib/competition';
import { CURRENT_EDITION_PATH } from '../../../libs/data-access/src/lib/editions';
import { JUDGE_ROLES } from '../../../libs/data-access/src/lib/roles';

const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const PAST = 'editions/past';
/** The edition judges work with, and the only one that can be edited. */
const LIVE = 'editions/live';
const CONTENT = ['teams/T01', 'tasks/probing', 'schedule/run-1'];
const HEAD_UID = 'headJudge-1';

const TASK = {
  name: 'Probing',
  order: 0,
  timeDeductions: [],
  items: [{ ruleId: 'R1', points: 40 }],
};
const RUN = {
  taskId: 'probing',
  teamId: 'T01',
  teamName: 'Alpha',
  judgeEmails: ['jo@example.test'],
};

/** Writing the most documents allowed takes over 5 s on the CI runner. */
const LARGE_WRITE_TIMEOUT = 30_000;

type Db = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;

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
    await setDoc(doc(db, PAST), { name: 'ERC 2026' });
    await Promise.all(CONTENT.map((path) => setDoc(doc(db, `${PAST}/${path}`), { name: 'x' })));
    // As the import stores them: no revision and no rules version yet.
    await setDoc(doc(db, LIVE), { name: 'ERC 2027' });
    await setDoc(doc(db, `${LIVE}/teams/T01`), { name: 'Alpha', origin: 'Poland' });
    await setDoc(doc(db, `${LIVE}/tasks/probing`), TASK);
    await setDoc(doc(db, `${LIVE}/schedule/run-1`), RUN);
    await setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'live', name: 'ERC 2027' });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

function as(role: string): Db {
  return testEnv.authenticatedContext(`${role}-1`, { role }).firestore();
}

function edition(createdBy = HEAD_UID) {
  return { name: 'ERC 2027', createdAt: serverTimestamp(), createdBy };
}

/** What the import commits: the edition, its content and the pointer, in one go. */
function importInto(db: Db, id: string, createdBy = HEAD_UID, paths = CONTENT) {
  const batch = writeBatch(db);
  batch.set(doc(db, `editions/${id}`), edition(createdBy));
  paths.forEach((path) => batch.set(doc(db, `editions/${id}/${path}`), { name: 'x' }));
  batch.set(doc(db, CURRENT_EDITION_PATH), { editionId: id, name: 'ERC 2027' });
  return batch.commit();
}

describe('reading editions', () => {
  const paths = [CURRENT_EDITION_PATH, PAST, ...CONTENT.map((path) => `${PAST}/${path}`)];

  it.each(JUDGE_ROLES)('lets role %s read the current and past editions', async (role) => {
    const db = as(role);
    await Promise.all(paths.map((path) => assertSucceeds(getDoc(doc(db, path)))));
  });

  it('denies signed-out users and users without a known role', async () => {
    const strangers = [
      testEnv.unauthenticatedContext().firestore(),
      testEnv.authenticatedContext('no-role-1').firestore(),
      as('admin'),
    ];
    await Promise.all(
      strangers.flatMap((db) => paths.map((path) => assertFails(getDoc(doc(db, path))))),
    );
  });
});

describe('importing an edition', () => {
  it('lets the head judge create one with its content and make it current', async () => {
    await assertSucceeds(importInto(as('headJudge'), 'new'));
  });

  it(
    'allows the largest import the app accepts',
    async () => {
      const teams = Array.from({ length: MAX_DOCUMENTS }, (_, i) => `teams/T${i}`);
      await assertSucceeds(importInto(as('headJudge'), 'large', HEAD_UID, teams));
    },
    LARGE_WRITE_TIMEOUT,
  );

  it.each(['judge', 'taskMainJudge'])('denies role %s', async (role) => {
    await assertFails(importInto(as(role), 'new', `${role}-1`));
  });

  it('denies a wrong author, an empty name and unknown fields', async () => {
    const db = as('headJudge');
    await assertFails(setDoc(doc(db, 'editions/a'), edition('someone-else')));
    await assertFails(setDoc(doc(db, 'editions/b'), { ...edition(), name: '' }));
    await assertFails(setDoc(doc(db, 'editions/c'), { ...edition(), extra: true }));
  });
});

describe('past editions', () => {
  it('cannot be imported over', async () => {
    await assertFails(importInto(as('headJudge'), 'past'));
  });

  it.each(CONTENT)('cannot have %s changed, deleted or added to', async (path) => {
    const db = as('headJudge');
    const target = doc(db, `${PAST}/${path}`);
    await assertFails(updateDoc(target, { name: 'changed' }));
    await assertFails(deleteDoc(target));
    await assertFails(setDoc(doc(db, `${PAST}/${path}-new`), { name: 'x' }));
  });

  it('cannot be renamed or deleted', async () => {
    const db = as('headJudge');
    await assertFails(updateDoc(doc(db, PAST), { name: 'changed' }));
    await assertFails(deleteDoc(doc(db, PAST)));
  });

  it('cannot get content without an edition document', async () => {
    await assertFails(setDoc(doc(as('headJudge'), 'editions/ghost/teams/T01'), { name: 'x' }));
  });
});

describe('the current edition pointer', () => {
  it('moves only to an edition that exists', async () => {
    const db = as('headJudge');
    await assertFails(setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'ghost', name: 'x' }));
    await assertSucceeds(setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'past', name: 'x' }));
  });

  it('cannot be moved by other roles, or deleted', async () => {
    const target = { editionId: 'past', name: 'x' };
    await assertFails(setDoc(doc(as('judge'), CURRENT_EDITION_PATH), target));
    await assertFails(setDoc(doc(as('taskMainJudge'), CURRENT_EDITION_PATH), target));
    await assertFails(deleteDoc(doc(as('headJudge'), CURRENT_EDITION_PATH)));
  });
});

describe('editing the current edition', () => {
  /** One edit as the app commits it: some documents, and the edition's next revision. */
  function edit(db: Db, change: (batch: WriteBatch) => void, revision: number | null = 1) {
    const batch = writeBatch(db);
    change(batch);
    if (revision !== null) {
      batch.update(doc(db, LIVE), { revision });
    }
    return batch.commit();
  }

  /** Every kind of write an edit can make. */
  const writes: [string, (db: Db) => (batch: WriteBatch) => void][] = [
    ['add a team', (db) => (b) => b.set(doc(db, `${LIVE}/teams/T02`), { name: 'New' })],
    ['change a team', (db) => (b) => b.update(doc(db, `${LIVE}/teams/T01`), { name: 'New' })],
    ['delete a team', (db) => (b) => b.delete(doc(db, `${LIVE}/teams/T01`))],
    ['rename a task', (db) => (b) => b.update(doc(db, `${LIVE}/tasks/probing`), { name: 'New' })],
    [
      'change rules',
      (db) => (b) =>
        b.update(doc(db, `${LIVE}/tasks/probing`), {
          items: [{ ruleId: 'R1', points: 30 }],
          rulesVersion: 2,
        }),
    ],
    ['add a run', (db) => (b) => b.set(doc(db, `${LIVE}/schedule/run-2`), RUN)],
    [
      'change a run',
      (db) => (b) => b.update(doc(db, `${LIVE}/schedule/run-1`), { judgeEmails: [] }),
    ],
    ['delete a run', (db) => (b) => b.delete(doc(db, `${LIVE}/schedule/run-1`))],
  ];

  it.each(writes)('lets only the head judge %s, with the next revision', async (_, write) => {
    for (const role of ['judge', 'taskMainJudge']) {
      const db = as(role);
      await assertFails(edit(db, write(db)));
    }
    const db = as('headJudge');
    await assertFails(edit(db, write(db), null));
    await assertFails(edit(db, write(db), 2));
    await assertSucceeds(edit(db, write(db)));
    // The same revision again: someone else's edit came first.
    await assertFails(edit(db, write(db), 1));
  });

  it('counts on from the stored revision', async () => {
    const db = as('headJudge');
    const rename = (name: string) => (batch: WriteBatch) =>
      batch.update(doc(db, `${LIVE}/teams/T01`), { name });
    await assertSucceeds(edit(db, rename('One'), 1));
    await assertSucceeds(edit(db, rename('Two'), 2));
    await assertFails(edit(db, rename('Three'), 4));
  });

  it('changes nothing else in the edition document', async () => {
    const db = as('headJudge');
    await assertFails(updateDoc(doc(db, LIVE), { name: 'Other' }));
    await assertFails(updateDoc(doc(db, LIVE), { name: 'Other', revision: 1 }));
    await assertFails(deleteDoc(doc(db, LIVE)));
  });

  it('gives changed rules, and only them, a new version', async () => {
    const db = as('headJudge');
    const task = doc(db, `${LIVE}/tasks/probing`);
    const update = (data: Record<string, unknown>) => edit(db, (batch) => batch.update(task, data));
    const items = [{ ruleId: 'R1', points: 30 }];
    const timeDeductions = [{ afterSeconds: 450, percent: 10 }];

    await assertFails(update({ items }));
    await assertFails(update({ timeDeductions }));
    await assertFails(update({ items, rulesVersion: 3 }));
    await assertFails(update({ name: 'New', rulesVersion: 2 }));
    await assertSucceeds(update({ timeDeductions, rulesVersion: 2 }));
  });

  it('cannot add or delete a task', async () => {
    const db = as('headJudge');
    await assertFails(edit(db, (b) => b.set(doc(db, `${LIVE}/tasks/new`), TASK)));
    await assertFails(edit(db, (b) => b.delete(doc(db, `${LIVE}/tasks/probing`))));
  });

  it('cannot give a run to another team or task', async () => {
    const db = as('headJudge');
    const run = doc(db, `${LIVE}/schedule/run-1`);
    await assertFails(edit(db, (batch) => batch.update(run, { teamId: 'T02' })));
    await assertFails(edit(db, (batch) => batch.update(run, { taskId: 'other' })));
  });

  it('cannot touch a past edition, also with a revision', async () => {
    const db = as('headJudge');
    for (const path of CONTENT) {
      const batch = writeBatch(db);
      batch.update(doc(db, `${PAST}/${path}`), { name: 'changed' });
      batch.update(doc(db, PAST), { revision: 1 });
      await assertFails(batch.commit());
    }
  });

  it(
    'allows the largest edit: a renamed task with its copies in every run',
    async () => {
      const runs = Array.from(
        { length: MAX_DOCUMENTS - 1 },
        (_, i) => `${LIVE}/schedule/many-${i}`,
      );
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const batch = writeBatch(context.firestore());
        runs.forEach((path) => batch.set(doc(context.firestore(), path), RUN));
        await batch.commit();
      });
      const db = as('headJudge');
      await assertSucceeds(
        edit(db, (batch) => {
          batch.update(doc(db, `${LIVE}/tasks/probing`), { name: 'New' });
          runs.forEach((path) => batch.update(doc(db, path), { taskName: 'New' }));
        }),
      );
    },
    LARGE_WRITE_TIMEOUT,
  );

  it('leaves room for a new import afterwards', async () => {
    const db = as('headJudge');
    await assertSucceeds(edit(db, (b) => b.delete(doc(db, `${LIVE}/schedule/run-1`))));
    await assertSucceeds(importInto(db, 'new'));
  });
});

// A rule change must never touch a score. Until scoring opens them (S-02), nobody can write any.
describe('scores', () => {
  it.each(JUDGE_ROLES)('are closed to role %s', async (role) => {
    const path = `${LIVE}/scores/score-1`;
    await testEnv.withSecurityRulesDisabled((context) =>
      setDoc(doc(context.firestore(), path), { points: 40 }),
    );
    const score = doc(as(role), path);
    await assertFails(getDoc(score));
    await assertFails(updateDoc(score, { points: 0 }));
    await assertFails(deleteDoc(score));
    await assertFails(setDoc(doc(as(role), `${LIVE}/scores/new`), { points: 1 }));
  });
});
