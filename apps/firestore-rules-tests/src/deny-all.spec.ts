import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { afterAll, afterEach, beforeAll, describe, it } from 'vitest';
import { JUDGE_ROLES } from '../../../libs/data-access/src/lib/roles';

const PROJECT_ID = 'demo-erc-mission-control';
const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  // Host and port come from FIRESTORE_EMULATOR_HOST, set by `firebase emulators:exec`.
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  });
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('production firestore.rules (deny-all outside the opened collections)', () => {
  it('denies a signed-out read on an arbitrary collection', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'anything/doc-1')));
  });

  it('denies a signed-out write on an arbitrary collection', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, 'anything/doc-1'), { value: 1 }));
  });

  it('denies a signed-in read on an arbitrary collection', async () => {
    const db = testEnv.authenticatedContext('judge-1').firestore();
    await assertFails(getDoc(doc(db, 'anything/doc-1')));
  });

  it('denies a signed-in write on an arbitrary collection', async () => {
    const db = testEnv.authenticatedContext('judge-1').firestore();
    await assertFails(setDoc(doc(db, 'anything/doc-1'), { value: 1 }));
  });

  it('denies a signed-out write on syncProbe', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(setDoc(doc(db, 'syncProbe/probe-1'), { value: 1 }));
  });

  it('denies a signed-in write on syncProbe', async () => {
    const db = testEnv.authenticatedContext('judge-1').firestore();
    await assertFails(setDoc(doc(db, 'syncProbe/probe-1'), { value: 1 }));
  });

  it('keeps a seeded doc unreadable by a signed-in user', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'scores/seeded-1'), { points: 42 });
    });

    const db = testEnv.authenticatedContext('judge-1').firestore();
    await assertFails(getDoc(doc(db, 'scores/seeded-1')));
  });
});

describe('production firestore.rules (deny-all outside the opened collections) with role claims', () => {
  // Claims alone open nothing until data slices add role-scoped rules.
  it.each(JUDGE_ROLES)('denies a read on an arbitrary collection for role %s', async (role) => {
    const db = testEnv.authenticatedContext(`${role}-1`, { role }).firestore();
    await assertFails(getDoc(doc(db, 'anything/doc-1')));
  });

  it.each(JUDGE_ROLES)('denies a write on an arbitrary collection for role %s', async (role) => {
    const db = testEnv.authenticatedContext(`${role}-1`, { role }).firestore();
    await assertFails(setDoc(doc(db, 'anything/doc-1'), { value: 1 }));
  });

  it.each(JUDGE_ROLES)('keeps a seeded doc unreadable for role %s', async (role) => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'scores/seeded-1'), { points: 42 });
    });

    const db = testEnv.authenticatedContext(`${role}-1`, { role }).firestore();
    await assertFails(getDoc(doc(db, 'scores/seeded-1')));
  });
});
