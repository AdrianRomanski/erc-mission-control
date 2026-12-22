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
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { MAX_DOCUMENTS } from '../../../libs/data-access/src/lib/competition';
import { CURRENT_EDITION_PATH } from '../../../libs/data-access/src/lib/editions';
import { JUDGE_ROLES } from '../../../libs/data-access/src/lib/roles';

const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const PAST = 'editions/past';
const CONTENT = ['teams/T01', 'tasks/probing', 'schedule/run-1'];
const HEAD_UID = 'headJudge-1';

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
    await setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'past', name: 'ERC 2026' });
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

  it('allows the largest import the app accepts', async () => {
    const teams = Array.from({ length: MAX_DOCUMENTS }, (_, i) => `teams/T${i}`);
    await assertSucceeds(importInto(as('headJudge'), 'large', HEAD_UID, teams));
  });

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
