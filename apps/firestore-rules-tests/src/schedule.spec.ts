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
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JUDGE_ROLES } from '../../../libs/data-access/src/lib/roles';
import { SCHEDULE_COLLECTION } from '../../../libs/data-access/src/lib/schedule';

const PROJECT_ID = 'demo-erc-mission-control';
const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const E2E_RULES_PATH = resolve(import.meta.dirname, '../../../firestore.e2e.rules');
const SLOT_PATH = `${SCHEDULE_COLLECTION}/slot-1`;

const SLOT = {
  startsAt: Timestamp.fromDate(new Date(2027, 8, 10, 9, 0)),
  endsAt: Timestamp.fromDate(new Date(2027, 8, 10, 9, 30)),
  taskName: 'Probing',
  teamName: 'Rover Team',
  teamOrigin: 'Poland',
  judges: [{ email: 'jo.judge@example.test', name: 'Jo Judge' }],
};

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
    await setDoc(doc(context.firestore(), SLOT_PATH), SLOT);
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

/** The query the schedule view runs: one local day, ordered by start. */
function dayQuery(
  db: ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>,
) {
  return query(
    collection(db, SCHEDULE_COLLECTION),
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
  });

  it('denies a signed-in user without a role claim', async () => {
    const db = testEnv.authenticatedContext('no-role-1').firestore();
    await assertFails(getDoc(doc(db, SLOT_PATH)));
    await assertFails(getDocs(dayQuery(db)));
  });

  it('denies a signed-in user with an unknown role claim', async () => {
    const db = testEnv.authenticatedContext('admin-1', { role: 'admin' }).firestore();
    await assertFails(getDoc(doc(db, SLOT_PATH)));
  });

  it.each(JUDGE_ROLES)('denies create, update and delete for role %s', async (role) => {
    const db = testEnv.authenticatedContext(`${role}-1`, { role }).firestore();

    await assertFails(setDoc(doc(db, `${SCHEDULE_COLLECTION}/slot-2`), SLOT));
    await assertFails(updateDoc(doc(db, SLOT_PATH), { teamName: 'Changed' }));
    await assertFails(deleteDoc(doc(db, SLOT_PATH)));
  });
});

describe('firestore.e2e.rules', () => {
  /** The `match /schedule/...` block, whitespace-normalised. */
  function scheduleBlock(path: string): string {
    const rules = readFileSync(path, 'utf8');
    const block = /match \/schedule\/\{slotId\} \{[^}]*\}/.exec(rules)?.[0];
    if (!block) {
      throw new Error(`No schedule block in ${path}`);
    }
    return block.replace(/\s+/g, ' ');
  }

  it('copies the production schedule rule unchanged', () => {
    expect(scheduleBlock(E2E_RULES_PATH)).toBe(scheduleBlock(RULES_PATH));
  });
});
