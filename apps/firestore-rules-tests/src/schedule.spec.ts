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
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  where,
  type WriteBatch,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CURRENT_EDITION_PATH } from '../../../libs/data-access/src/lib/editions';
import { JUDGE_ROLES } from '../../../libs/data-access/src/lib/roles';

const PROJECT_ID = 'demo-erc-mission-control';
const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const E2E_RULES_PATH = resolve(import.meta.dirname, '../../../firestore.e2e.rules');
const EDITION_PATH = 'editions/edition-1';
const SCHEDULE_PATH = `${EDITION_PATH}/schedule`;
const SLOT_PATH = `${SCHEDULE_PATH}/slot-1`;

const SLOT = {
  startsAt: Timestamp.fromDate(new Date(2027, 8, 10, 9, 0)),
  endsAt: Timestamp.fromDate(new Date(2027, 8, 10, 9, 30)),
  taskName: 'Probing',
  teamName: 'Rover Team',
  teamOrigin: 'Poland',
  judges: [{ email: 'jo.judge@example.test', name: 'Jo Judge' }],
};

type Db = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, EDITION_PATH), { name: 'ERC 2027' });
    await setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'edition-1', name: 'ERC 2027' });
    await setDoc(doc(db, SLOT_PATH), SLOT);
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

/** The query the schedule view runs: one local day, ordered by start. */
function dayQuery(db: Db) {
  return query(
    collection(db, SCHEDULE_PATH),
    where('startsAt', '>=', Timestamp.fromDate(new Date(2027, 8, 10))),
    where('startsAt', '<', Timestamp.fromDate(new Date(2027, 8, 11))),
    orderBy('startsAt'),
  );
}

describe('schedule rules', () => {
  it.each(JUDGE_ROLES)('lets role %s read a slot and run the day query', async (role) => {
    const db = testEnv.authenticatedContext(`${role}-1`, { role }).firestore();

    await assertSucceeds(getDoc(doc(db, SLOT_PATH)));
    const snapshot = await assertSucceeds(getDocs(dayQuery(db)));
    expect(snapshot.size).toBe(1);
  });

  it('denies a signed-out read', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, SLOT_PATH)));
    await assertFails(getDocs(dayQuery(db)));
  });

  it('denies a signed-in user without a role claim', async () => {
    const db = testEnv.authenticatedContext('no-role-1').firestore();
    await assertFails(getDoc(doc(db, SLOT_PATH)));
    await assertFails(getDocs(dayQuery(db)));
  });

  it('denies a signed-in user with an unknown role claim', async () => {
    const db = testEnv.authenticatedContext('admin-1', { role: 'admin' }).firestore();
    await assertFails(getDoc(doc(db, SLOT_PATH)));
    await assertFails(getDocs(dayQuery(db)));
  });

  const writes: [string, (db: Db, batch: WriteBatch) => void][] = [
    ['create', (db, batch) => batch.set(doc(db, `${SCHEDULE_PATH}/slot-2`), SLOT)],
    ['update', (db, batch) => batch.update(doc(db, SLOT_PATH), { teamName: 'Changed' })],
    ['delete', (db, batch) => batch.delete(doc(db, SLOT_PATH))],
  ];

  // Every write raises the edition's revision, as an edit must, so only the role can refuse it.
  it.each(writes)('lets only the head judge %s a slot', async (_, write) => {
    const commit = (role: string) => {
      const db = testEnv.authenticatedContext(`${role}-1`, { role }).firestore();
      const batch = writeBatch(db);
      write(db, batch);
      batch.update(doc(db, EDITION_PATH), { revision: 1 });
      return batch.commit();
    };

    await assertFails(commit('judge'));
    await assertFails(commit('taskMainJudge'));
    await assertSucceeds(commit('headJudge'));
  });
});

describe('firestore.e2e.rules', () => {
  /** The rules without comments and whitespace differences. */
  function normalised(path: string): string {
    return readFileSync(path, 'utf8')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/\s+/g, ' ');
  }

  it('is the production rules plus the syncProbe collection, and nothing else', () => {
    const probe = 'match /syncProbe/{id} { allow read, write: if true; } ';
    const e2e = normalised(E2E_RULES_PATH);

    expect(e2e).toContain(probe);
    expect(e2e.replace(probe, '')).toBe(normalised(RULES_PATH));
  });
});
