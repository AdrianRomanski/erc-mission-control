import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  type DocumentData,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CURRENT_EDITION_PATH } from '../../../libs/data-access/src/lib/editions';

const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const LIVE = 'editions/live';
const PAST = 'editions/past';
const QUAL_RUN = '2027-09-09-0900~preliminary-report~T01';
const FINALS_RUN = '2027-09-10-0900~probing~T01';
const JO = { uid: 'jo-1', email: 'jo@example.test', name: 'Jo Judge' };
const TOM = { uid: 'tom-1', email: 'tom@example.test', name: 'Tom Judge' };
const SAM = { uid: 'sam-1', email: 'sam@example.test', name: 'Sam Third' };
const MAIN = { uid: 'main-1', email: 'main@example.test' };
const HEAD = { uid: 'head-1', email: 'head@example.test' };

type Db = ReturnType<ReturnType<RulesTestEnvironment['authenticatedContext']>['firestore']>;
type User = { uid: string; email: string };

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-erc-mission-control',
    firestore: { rules: readFileSync(RULES_PATH, 'utf8') },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await pastTheRules(async (db) => {
    for (const path of [LIVE, PAST]) {
      await setDoc(doc(db, path), { name: 'ERC' });
      await setDoc(doc(db, `${path}/tasks/preliminary-report`), {
        name: 'Preliminary Report',
        timeDeductions: [],
        items: [],
        qualification: true,
      });
      await setDoc(doc(db, `${path}/tasks/probing`), {
        name: 'Probing',
        timeDeductions: [],
        items: [],
      });
      await setDoc(doc(db, `${path}/schedule/${QUAL_RUN}`), {
        taskId: 'preliminary-report',
        teamId: 'T01',
        judges: [
          { email: JO.email, name: JO.name },
          { email: TOM.email, name: TOM.name },
        ],
        judgeEmails: [JO.email, TOM.email],
        qualification: true,
      });
      await setDoc(doc(db, `${path}/schedule/${FINALS_RUN}`), {
        taskId: 'probing',
        teamId: 'T01',
        judges: [
          { email: JO.email, name: JO.name },
          { email: TOM.email, name: TOM.name },
        ],
        judgeEmails: [JO.email, TOM.email],
      });
    }
    await setDoc(doc(db, CURRENT_EDITION_PATH), { editionId: 'live', name: 'ERC' });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

function pastTheRules(use: (db: Db) => Promise<unknown>): Promise<void> {
  return testEnv.withSecurityRulesDisabled(async (context) => {
    await use(context.firestore());
  });
}

function as({ uid, email }: User, role: 'judge' | 'taskMainJudge' | 'headJudge' = 'judge'): Db {
  return testEnv
    .authenticatedContext(uid, { role, email, email_verified: true })
    .firestore();
}

function scoreDoc(user: User, runId: string, taskId: string, part: DocumentData = {}): DocumentData {
  return {
    runId,
    taskId,
    teamId: 'T01',
    judgeUid: user.uid,
    judgeEmail: user.email,
    judgeName: 'Checker',
    rulesVersion: 1,
    rules: { timeDeductions: [], items: [] },
    entries: { seconds: null, items: [] },
    result: { items: [], net: 0, timePercent: 0, total: 0 },
    status: 'submitted',
    submissionId: 'sub-1',
    replaces: null,
    submittedAt: serverTimestamp(),
    ...part,
  };
}

function submit(db: Db, user: User, runId: string, taskId: string, part: DocumentData = {}) {
  const batch = writeBatch(db);
  batch.set(doc(db, `${LIVE}/scores/${user.uid}~${runId}`), scoreDoc(user, runId, taskId, part));
  batch.update(doc(db, `${LIVE}/schedule/${runId}`), { hasScores: true });
  return batch.commit();
}

describe('qualification scores rules (S-06)', () => {
  it('requires qualification: true on qualification tasks and forbids spoofing it on finals tasks', async () => {
    await assertSucceeds(
      submit(as(JO), JO, QUAL_RUN, 'preliminary-report', { qualification: true }),
    );
    await assertFails(
      submit(as(TOM), TOM, QUAL_RUN, 'preliminary-report', { qualification: false }),
    );
    await assertFails(submit(as(TOM), TOM, QUAL_RUN, 'preliminary-report'));

    await assertFails(submit(as(JO), JO, FINALS_RUN, 'probing', { qualification: true }));
    await assertSucceeds(submit(as(JO), JO, FINALS_RUN, 'probing'));
  });

  it('allows taskMainJudge and headJudge to get and list qualification scores, never finals scores', async () => {
    await assertSucceeds(
      submit(as(JO), JO, QUAL_RUN, 'preliminary-report', { qualification: true }),
    );
    await assertSucceeds(
      submit(as(TOM), TOM, QUAL_RUN, 'preliminary-report', { qualification: true }),
    );
    await assertSucceeds(submit(as(JO), JO, FINALS_RUN, 'probing'));

    for (const [reviewer, role] of [
      [MAIN, 'taskMainJudge'],
      [HEAD, 'headJudge'],
    ] as const) {
      const db = as(reviewer, role);
      await assertSucceeds(getDoc(doc(db, `${LIVE}/scores/${JO.uid}~${QUAL_RUN}`)));
      const listed = await assertSucceeds(
        getDocs(query(collection(db, `${LIVE}/scores`), where('qualification', '==', true))),
      );
      expect(listed.size).toBe(2);

      // Cannot get or list finals scores.
      await assertFails(getDoc(doc(db, `${LIVE}/scores/${JO.uid}~${FINALS_RUN}`)));
      await assertFails(getDocs(collection(db, `${LIVE}/scores`)));
    }
  });

  it('keeps normal judges blind to other checkers qualification scores', async () => {
    await assertSucceeds(
      submit(as(JO), JO, QUAL_RUN, 'preliminary-report', { qualification: true }),
    );
    await assertSucceeds(
      submit(as(TOM), TOM, QUAL_RUN, 'preliminary-report', { qualification: true }),
    );

    const joDb = as(JO, 'judge');
    await assertSucceeds(getDoc(doc(joDb, `${LIVE}/scores/${JO.uid}~${QUAL_RUN}`)));
    await assertFails(getDoc(doc(joDb, `${LIVE}/scores/${TOM.uid}~${QUAL_RUN}`)));
    await assertFails(
      getDocs(query(collection(joDb, `${LIVE}/scores`), where('qualification', '==', true))),
    );
  });
});

describe('third checker assignment rules (S-06)', () => {
  const withThird = {
    judges: [
      { email: JO.email, name: JO.name },
      { email: TOM.email, name: TOM.name },
      { email: SAM.email, name: SAM.name },
    ],
    judgeEmails: [JO.email, TOM.email, SAM.email],
  };

  it('allows taskMainJudge and headJudge to append a 3rd checker on a live qualification run', async () => {
    await assertSucceeds(updateDoc(doc(as(MAIN, 'taskMainJudge'), `${LIVE}/schedule/${QUAL_RUN}`), withThird));

    // Cannot add a 4th checker once 3 exist.
    await assertFails(
      updateDoc(doc(as(HEAD, 'headJudge'), `${LIVE}/schedule/${QUAL_RUN}`), {
        judges: [...withThird.judges, { email: 'fourth@example.test', name: 'Fourth' }],
        judgeEmails: [...withThird.judgeEmails, 'fourth@example.test'],
      }),
    );

    // The newly assigned 3rd checker can now submit their blind qualification score.
    await assertSucceeds(
      submit(as(SAM), SAM, QUAL_RUN, 'preliminary-report', { qualification: true }),
    );
  });

  it('refuses normal judges, finals runs, past editions, duplicates, or altering existing checkers', async () => {
    // Normal judge cannot assign 3rd checker.
    await assertFails(updateDoc(doc(as(JO, 'judge'), `${LIVE}/schedule/${QUAL_RUN}`), withThird));
    // Finals run cannot get a 3rd checker.
    await assertFails(
      updateDoc(doc(as(MAIN, 'taskMainJudge'), `${LIVE}/schedule/${FINALS_RUN}`), withThird),
    );
    // Past edition cannot be modified.
    await assertFails(
      updateDoc(doc(as(MAIN, 'taskMainJudge'), `${PAST}/schedule/${QUAL_RUN}`), withThird),
    );
    // Duplicate email rejected.
    await assertFails(
      updateDoc(doc(as(MAIN, 'taskMainJudge'), `${LIVE}/schedule/${QUAL_RUN}`), {
        judges: [
          { email: JO.email, name: JO.name },
          { email: TOM.email, name: TOM.name },
          { email: JO.email, name: 'Duplicate Jo' },
        ],
        judgeEmails: [JO.email, TOM.email, JO.email],
      }),
    );
    // Altering checker 1 rejected.
    await assertFails(
      updateDoc(doc(as(MAIN, 'taskMainJudge'), `${LIVE}/schedule/${QUAL_RUN}`), {
        judges: [
          { email: 'other@example.test', name: 'Other' },
          { email: TOM.email, name: TOM.name },
          { email: SAM.email, name: SAM.name },
        ],
        judgeEmails: ['other@example.test', TOM.email, SAM.email],
      }),
    );
  });
});
