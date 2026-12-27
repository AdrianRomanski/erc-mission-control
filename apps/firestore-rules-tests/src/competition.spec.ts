import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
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
const COLLECTIONS = ['teams', 'tasks', 'schedule'];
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

interface Actor {
  uid: string;
  db: () => Db;
}

/** Everyone who must see and change nothing. */
const OUTSIDERS: [string, Actor][] = [
  ['a signed-out user', { uid: 'nobody', db: () => testEnv.unauthenticatedContext().firestore() }],
  ['a user without a role', actor('no-role-1')],
  ['an unknown role', actor('admin-1', { role: 'admin' })],
  ['a list as the role', actor('list-1', { role: ['headJudge'] })],
  ['a number as the role', actor('number-1', { role: 1 })],
];

/** Everyone who must not change a competition. */
const NOT_HEAD_JUDGE: [string, Actor][] = [
  ['role judge', actor('judge-1', { role: 'judge' })],
  ['role taskMainJudge', actor('taskMainJudge-1', { role: 'taskMainJudge' })],
  ...OUTSIDERS,
];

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
    // As the import stores them: no revision and no rules version yet. Both editions hold the same
    // content, so only being past can make the past one refuse a change.
    for (const [path, name] of [
      [PAST, 'ERC 2026'],
      [LIVE, 'ERC 2027'],
    ]) {
      await setDoc(doc(db, path), { name });
      await setDoc(doc(db, `${path}/teams/T01`), { name: 'Alpha', origin: 'Poland' });
      await setDoc(doc(db, `${path}/tasks/probing`), TASK);
      await setDoc(doc(db, `${path}/schedule/run-1`), RUN);
    }
    await setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'live', name: 'ERC 2027' });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

function actor(uid: string, token?: Record<string, unknown>): Actor {
  return { uid, db: () => testEnv.authenticatedContext(uid, token).firestore() };
}

function as(role: string): Db {
  return testEnv.authenticatedContext(`${role}-1`, { role }).firestore();
}

function edition(createdBy = HEAD_UID) {
  return { name: 'ERC 2027', createdAt: serverTimestamp(), createdBy };
}

/** The state before the first import. */
function removePointer(): Promise<void> {
  return testEnv.withSecurityRulesDisabled((context) =>
    deleteDoc(doc(context.firestore(), CURRENT_EDITION_PATH)),
  );
}

/** What the import commits: the edition, its content and the pointer, in one go. */
function importInto(db: Db, id: string, createdBy = HEAD_UID, paths = CONTENT) {
  const batch = writeBatch(db);
  batch.set(doc(db, `editions/${id}`), edition(createdBy));
  paths.forEach((path) => batch.set(doc(db, `editions/${id}/${path}`), { name: 'x' }));
  batch.set(doc(db, CURRENT_EDITION_PATH), { editionId: id, name: 'ERC 2027' });
  return batch.commit();
}

/** One edit as the app commits it: some documents, and the edition's next revision. */
function edit(
  db: Db,
  change: (batch: WriteBatch) => void,
  revision: number | null = 1,
  editionPath = LIVE,
) {
  const batch = writeBatch(db);
  change(batch);
  if (revision !== null) {
    batch.update(doc(db, editionPath), { revision });
  }
  return batch.commit();
}

/** Every kind of write an edit can make. All are allowed in the current edition. */
const WRITES: [string, (b: WriteBatch, db: Db, path: string) => void][] = [
  ['add a team', (b, db, path) => b.set(doc(db, `${path}/teams/T02`), { name: 'New' })],
  ['change a team', (b, db, path) => b.update(doc(db, `${path}/teams/T01`), { name: 'New' })],
  ['delete a team', (b, db, path) => b.delete(doc(db, `${path}/teams/T01`))],
  ['rename a task', (b, db, path) => b.update(doc(db, `${path}/tasks/probing`), { name: 'New' })],
  [
    'change rules',
    (b, db, path) =>
      b.update(doc(db, `${path}/tasks/probing`), {
        items: [{ ruleId: 'R1', points: 30 }],
        rulesVersion: 2,
      }),
  ],
  ['add a run', (b, db, path) => b.set(doc(db, `${path}/schedule/run-2`), RUN)],
  [
    'change a run',
    (b, db, path) => b.update(doc(db, `${path}/schedule/run-1`), { judgeEmails: [] }),
  ],
  ['delete a run', (b, db, path) => b.delete(doc(db, `${path}/schedule/run-1`))],
];

describe('reading editions', () => {
  const documents = [
    CURRENT_EDITION_PATH,
    ...[PAST, LIVE].flatMap((path) => [path, ...CONTENT.map((content) => `${path}/${content}`)]),
  ];
  const lists = [
    'editions',
    ...[PAST, LIVE].flatMap((path) => COLLECTIONS.map((name) => `${path}/${name}`)),
  ];

  it.each(JUDGE_ROLES)('lets role %s get and list the current and past editions', async (role) => {
    const db = as(role);
    await Promise.all(documents.map((path) => assertSucceeds(getDoc(doc(db, path)))));
    await Promise.all(lists.map((path) => assertSucceeds(getDocs(collection(db, path)))));
    // The rules open the pointer itself, not its collection.
    await assertFails(getDocs(collection(db, 'config')));
  });

  it.each(OUTSIDERS)('denies %s every get and list', async (_, outsider) => {
    const db = outsider.db();
    await Promise.all(documents.map((path) => assertFails(getDoc(doc(db, path)))));
    await Promise.all(
      [...lists, 'config'].map((path) => assertFails(getDocs(collection(db, path)))),
    );
  });

  it.each([
    ...JUDGE_ROLES.map((role): [string, Actor] => [role, actor(`${role}-1`, { role })]),
    ...OUTSIDERS,
  ])('denies %s a query across all editions', async (_, user) => {
    const db = user.db();
    await Promise.all(COLLECTIONS.map((name) => assertFails(getDocs(collectionGroup(db, name)))));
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

  it.each(NOT_HEAD_JUDGE)('denies %s', async (_, user) => {
    const db = user.db();
    await assertFails(importInto(db, 'new', user.uid));
    await assertFails(setDoc(doc(db, 'editions/new'), edition(user.uid)));
  });

  it('lets only the head judge make the first import, when no edition is current', async () => {
    await removePointer();
    for (const [, user] of NOT_HEAD_JUDGE) {
      await assertFails(importInto(user.db(), 'new', user.uid));
    }
    await assertSucceeds(importInto(as('headJudge'), 'new'));
  });

  it('denies a wrong author, an empty name and unknown fields', async () => {
    const db = as('headJudge');
    await assertFails(setDoc(doc(db, 'editions/a'), edition('someone-else')));
    await assertFails(setDoc(doc(db, 'editions/b'), { ...edition(), name: '' }));
    await assertFails(setDoc(doc(db, 'editions/c'), { ...edition(), extra: true }));
  });

  it('denies a creation time other than the server time', async () => {
    const db = as('headJudge');
    const target = doc(db, 'editions/new');
    const createdAt = Timestamp.fromDate(new Date(2027, 0, 1));
    await assertFails(setDoc(target, { ...edition(), createdAt }));
    await assertSucceeds(setDoc(target, edition()));
  });
});

describe('past editions', () => {
  it('cannot be imported over', async () => {
    await assertFails(importInto(as('headJudge'), 'past'));
  });

  // The same writes succeed in the current edition ("lets only the head judge ...").
  it.each(WRITES)('refuse to %s, with the next revision', async (_, write) => {
    const db = as('headJudge');
    await assertFails(edit(db, (b) => write(b, db, PAST), 1, PAST));
  });

  it('cannot have their revision raised, renamed or deleted', async () => {
    const db = as('headJudge');
    await assertFails(updateDoc(doc(db, PAST), { revision: 1 }));
    await assertFails(updateDoc(doc(db, PAST), { name: 'changed' }));
    await assertFails(deleteDoc(doc(db, PAST)));
  });

  it('cannot be edited once another import made them past', async () => {
    const db = as('headJudge');
    const rename = (name: string) => (batch: WriteBatch) =>
      batch.update(doc(db, `${LIVE}/teams/T01`), { name });
    await assertSucceeds(edit(db, rename('One'), 1));
    await assertSucceeds(importInto(db, 'new'));
    await assertFails(edit(db, rename('Two'), 2));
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

  it('holds only an edition id and a name', async () => {
    const pointer = doc(as('headJudge'), CURRENT_EDITION_PATH);
    await assertFails(setDoc(pointer, { editionId: 'past', name: 'x', extra: true }));
    await assertFails(setDoc(pointer, { editionId: 'past', name: 1 }));
    await assertSucceeds(setDoc(pointer, { editionId: 'past', name: 'x' }));
  });

  // "moves only to an edition that exists" lets the head judge make the same move.
  it.each(NOT_HEAD_JUDGE)('cannot be moved or deleted by %s', async (_, user) => {
    const pointer = doc(user.db(), CURRENT_EDITION_PATH);
    await assertFails(setDoc(pointer, { editionId: 'past', name: 'x' }));
    await assertFails(deleteDoc(pointer));
  });

  it('cannot be deleted by the head judge', async () => {
    await assertFails(deleteDoc(doc(as('headJudge'), CURRENT_EDITION_PATH)));
  });

  it('can be created only by the head judge', async () => {
    await removePointer();
    const target = { editionId: 'live', name: 'x' };
    for (const [, user] of NOT_HEAD_JUDGE) {
      await assertFails(setDoc(doc(user.db(), CURRENT_EDITION_PATH), target));
    }
    await assertSucceeds(setDoc(doc(as('headJudge'), CURRENT_EDITION_PATH), target));
  });
});

describe('editing the current edition', () => {
  it.each(WRITES)('lets only the head judge %s, with the next revision', async (_, write) => {
    for (const [, user] of NOT_HEAD_JUDGE) {
      const db = user.db();
      await assertFails(edit(db, (b) => write(b, db, LIVE)));
      // Without the revision, which only the head judge may raise, the content's own rule refuses.
      await assertFails(edit(db, (b) => write(b, db, LIVE), null));
    }
    const db = as('headJudge');
    await assertFails(edit(db, (b) => write(b, db, LIVE), null));
    await assertFails(edit(db, (b) => write(b, db, LIVE), 2));
    await assertSucceeds(edit(db, (b) => write(b, db, LIVE)));
    // The same revision again: someone else's edit came first.
    await assertFails(edit(db, (b) => write(b, db, LIVE), 1));
  });

  it('lets only the head judge raise the revision, and nobody delete the edition', async () => {
    for (const [, user] of NOT_HEAD_JUDGE) {
      const target = doc(user.db(), LIVE);
      await assertFails(updateDoc(target, { revision: 1 }));
      await assertFails(deleteDoc(target));
    }
    await assertSucceeds(updateDoc(doc(as('headJudge'), LIVE), { revision: 1 }));
  });

  it('needs a current edition', async () => {
    const db = as('headJudge');
    const rename = (batch: WriteBatch) =>
      batch.update(doc(db, `${LIVE}/teams/T01`), { name: 'New' });
    await removePointer();
    await assertFails(edit(db, rename));
    await assertSucceeds(
      setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'live', name: 'ERC 2027' }),
    );
    await assertSucceeds(edit(db, rename));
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

  it.each([LIVE, PAST])('cannot add or delete a task in %s', async (path) => {
    const db = as('headJudge');
    await assertFails(edit(db, (b) => b.set(doc(db, `${path}/tasks/new`), TASK), 1, path));
    await assertFails(edit(db, (b) => b.delete(doc(db, `${path}/tasks/probing`)), 1, path));
  });

  it.each(NOT_HEAD_JUDGE)('cannot have a task added or deleted by %s', async (_, user) => {
    const db = user.db();
    for (const revision of [1, null]) {
      await assertFails(edit(db, (b) => b.set(doc(db, `${LIVE}/tasks/new`), TASK), revision));
      await assertFails(edit(db, (b) => b.delete(doc(db, `${LIVE}/tasks/probing`)), revision));
    }
  });

  it('cannot give a run to another team or task', async () => {
    const db = as('headJudge');
    const run = doc(db, `${LIVE}/schedule/run-1`);
    await assertFails(edit(db, (batch) => batch.update(run, { teamId: 'T02' })));
    await assertFails(edit(db, (batch) => batch.update(run, { taskId: 'other' })));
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
