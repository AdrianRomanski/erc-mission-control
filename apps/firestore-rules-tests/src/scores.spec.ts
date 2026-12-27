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
  type WriteBatch,
  collection,
  collectionGroup,
  deleteDoc,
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
import { JUDGE_ROLES } from '../../../libs/data-access/src/lib/roles';

const RULES_PATH = resolve(import.meta.dirname, '../../../firestore.rules');
const LIVE = 'editions/live';
const PAST = 'editions/past';
const RUN = '2027-09-10-0900~probing~T01';
const JO = { uid: 'jo-1', email: 'jo@example.test' };
const TOM = { uid: 'tom-1', email: 'tom@example.test' };
/** A judge who isn't assigned to the run. */
const GINA = { uid: 'gina-1', email: 'gina@example.test' };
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
    // Both editions hold the same, so only being past can make the past one refuse.
    for (const path of [LIVE, PAST]) {
      await setDoc(doc(db, path), { name: 'ERC' });
      await setDoc(doc(db, `${path}/tasks/probing`), {
        name: 'Probing',
        timeDeductions: [],
        items: [],
      });
      await setDoc(doc(db, `${path}/schedule/${RUN}`), {
        taskId: 'probing',
        teamId: 'T01',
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

function as({ uid, email }: User, token: Record<string, unknown> = {}): Db {
  const claims = { role: 'judge', email, email_verified: true, ...token };
  return testEnv.authenticatedContext(uid, claims).firestore();
}

const head = () => as(HEAD, { role: 'headJudge' });

function score({ uid, email }: User, part: DocumentData = {}): DocumentData {
  return {
    runId: RUN,
    taskId: 'probing',
    teamId: 'T01',
    judgeUid: uid,
    judgeEmail: email,
    judgeName: 'Judge',
    rulesVersion: 1,
    rules: { timeDeductions: [], items: [] },
    entries: { seconds: 300, items: [] },
    result: { items: [], net: 0, timePercent: 0, total: 0 },
    status: 'submitted',
    submissionId: 'first',
    replaces: null,
    submittedAt: serverTimestamp(),
    ...part,
  };
}

const scorePath = ({ uid }: User, edition = LIVE) => `${edition}/scores/${uid}~${RUN}`;
const runPath = `${LIVE}/schedule/${RUN}`;

/** What the app commits: the score, and the mark on its run. */
function submit(db: Db, user: User, part: DocumentData = {}, edition = LIVE) {
  const batch = writeBatch(db);
  batch.set(doc(db, scorePath(user, edition)), score(user, part));
  batch.update(doc(db, `${edition}/schedule/${RUN}`), { hasScores: true });
  return batch.commit();
}

const next = { submissionId: 'second', replaces: 'first' };

describe('submitting a score', () => {
  it.each(JUDGE_ROLES)('is allowed to an assigned %s, and again until approval', async (role) => {
    const db = as(JO, { role });
    await assertSucceeds(submit(db, JO));
    await assertSucceeds(submit(db, JO, next));
  });

  it('is allowed to both judges of a run, each with their own score', async () => {
    await assertSucceeds(submit(as(JO), JO));
    await assertSucceeds(submit(as(TOM), TOM));
  });

  it('takes an email in another case than the schedule’s', async () => {
    await assertSucceeds(submit(as(JO, { email: 'Jo@Example.test' }), JO));
  });

  // The twin of every refusal below is the first test: the same write by an assigned judge.
  it.each<[string, () => Db, User]>([
    ['a judge who is not assigned', () => as(GINA), GINA],
    ['a head judge who is not assigned', head, HEAD],
    ['a user without a role', () => as(JO, { role: null }), JO],
    ['an unknown role', () => as(JO, { role: 'admin' }), JO],
    ['an unverified email', () => as(JO, { email_verified: false }), JO],
    ['a judge writing under another’s name', () => as(TOM), JO],
  ])('is denied to %s', async (_, db, user) => {
    await assertFails(submit(db(), user));
  });

  it('is denied to a signed-out user', async () => {
    await assertFails(submit(testEnv.unauthenticatedContext().firestore(), JO));
  });

  it.each<[string, DocumentData]>([
    ['another run', { runId: 'other' }],
    ['another team', { teamId: 'T02' }],
    ['another task', { taskId: 'other' }],
    ['another judge', { judgeUid: TOM.uid }],
    ['another email', { judgeEmail: TOM.email }],
    ['an approval of its own', { status: 'approved' }],
    ['rules that do not exist yet', { rulesVersion: 2 }],
    ['no valid rules version', { rulesVersion: 0 }],
    ['a submission to replace that is not there', { replaces: 'other' }],
    ['a time of its own', { submittedAt: new Date(2027, 0, 1) }],
    ['a total that is no number', { result: { total: '200' } }],
    ['unknown fields', { extra: true }],
  ])('is denied with %s', async (_, part) => {
    await assertFails(submit(as(JO), JO, part));
  });

  it('is denied without the mark on the run', async () => {
    const db = as(JO);
    await assertFails(setDoc(doc(db, scorePath(JO)), score(JO)));
    await assertSucceeds(submit(db, JO));
  });

  it('is denied in a past edition', async () => {
    await assertFails(submit(as(JO), JO, {}, PAST));
  });

  it('is denied for a run that was deleted', async () => {
    await pastTheRules((db) => deleteDoc(doc(db, runPath)));
    await assertFails(submit(as(JO), JO));
  });

  it('is allowed under older rules, for a score that syncs late', async () => {
    await pastTheRules((db) => updateDoc(doc(db, `${LIVE}/tasks/probing`), { rulesVersion: 3 }));
    await assertSucceeds(submit(as(JO), JO, { rulesVersion: 1 }));
    await assertSucceeds(submit(as(JO), JO, { ...next, rulesVersion: 3 }));
  });
});

describe('a stored score', () => {
  beforeEach(() => assertSucceeds(submit(as(JO), JO)));

  it('cannot be overwritten from an outdated device', async () => {
    // Two submissions queued there while this one was stored: neither may get through.
    await assertFails(submit(as(JO), JO, { submissionId: 'offline-1' }));
    await assertFails(submit(as(JO), JO, { submissionId: 'offline-2', replaces: 'offline-1' }));
    await assertSucceeds(submit(as(JO), JO, next));
  });

  it('accepts the same submission again, but not with another content', async () => {
    await assertSucceeds(submit(as(JO), JO));
    const total = { items: [], net: 9, timePercent: 0, total: 9 };
    await assertFails(submit(as(JO), JO, { result: total }));
  });

  it('cannot be changed once it is approved', async () => {
    await pastTheRules((db) => updateDoc(doc(db, scorePath(JO)), { status: 'approved' }));
    await assertFails(submit(as(JO), JO, next));
  });

  it('stays, but cannot be changed, after its judge is taken off the run', async () => {
    await pastTheRules((db) => updateDoc(doc(db, runPath), { judgeEmails: [TOM.email] }));
    await assertFails(submit(as(JO), JO, next));
    await assertSucceeds(getDoc(doc(as(JO), scorePath(JO))));
  });

  it('is read only by its own judge', async () => {
    await assertSucceeds(getDoc(doc(as(JO), scorePath(JO))));
    const others = [
      as(TOM),
      as(GINA),
      as(TOM, { role: 'taskMainJudge' }),
      head(),
      as(JO, { role: null }),
      testEnv.unauthenticatedContext().firestore(),
    ];
    for (const db of others) {
      await assertFails(getDoc(doc(db, scorePath(JO))));
    }
  });

  it('cannot be found by listing, not even one’s own', async () => {
    for (const db of [as(JO), as(TOM), head()]) {
      await assertFails(getDocs(collection(db, `${LIVE}/scores`)));
      await assertFails(getDocs(collectionGroup(db, 'scores')));
    }
    const own = query(collection(as(JO), `${LIVE}/scores`), where('judgeUid', '==', JO.uid));
    await assertFails(getDocs(own));
  });

  it('cannot be changed or deleted by anyone else, or deleted by its judge', async () => {
    for (const db of [as(TOM), as(GINA), head()]) {
      await assertFails(
        updateDoc(doc(db, scorePath(JO)), { ...next, submittedAt: serverTimestamp() }),
      );
      await assertFails(deleteDoc(doc(db, scorePath(JO))));
    }
    await assertFails(deleteDoc(doc(as(JO), scorePath(JO))));
  });
});

it('a judge can ask for their own score before it exists, and not for another’s', async () => {
  const own = await assertSucceeds(getDoc(doc(as(JO), scorePath(JO))));
  expect(own.exists()).toBe(false);
  await assertFails(getDoc(doc(as(JO), scorePath(TOM))));
});

describe('two judges of one run', () => {
  const result = (total: number) => ({ items: [], net: total, timePercent: 0, total });
  const JOS = { submissionId: 'jo-first', result: result(72) };
  const TOMS = { submissionId: 'tom-first', result: result(180) };

  beforeEach(async () => {
    await assertSucceeds(submit(as(JO), JO, JOS));
    await assertSucceeds(submit(as(TOM), TOM, TOMS));
  });

  /** As each judge reads their own. */
  async function totals() {
    const [jo, tom] = await Promise.all(
      [JO, TOM].map((judge) => getDoc(doc(as(judge), scorePath(judge)))),
    );
    return { jo: jo.data()?.['result'].total, tom: tom.data()?.['result'].total };
  }

  it('each keep what they sent, also after the other corrects theirs', async () => {
    expect(await totals()).toEqual({ jo: 72, tom: 180 });
    const correction = { submissionId: 'jo-second', replaces: 'jo-first', result: result(80) };
    await assertSucceeds(submit(as(JO), JO, correction));
    expect(await totals()).toEqual({ jo: 80, tom: 180 });
  });

  it('cannot replace the other’s score, not even by naming it', async () => {
    const forged = { submissionId: 'forged', replaces: 'jo-first' };
    // Under Jo's id, whether signed with Tom's name or Jo's.
    for (const signedAs of [TOM, JO]) {
      const db = as(TOM);
      const batch = writeBatch(db);
      batch.set(doc(db, scorePath(JO)), score(signedAs, forged));
      batch.update(doc(db, runPath), { hasScores: true });
      await assertFails(batch.commit());
    }
    // The same by Jo.
    await assertSucceeds(submit(as(JO), JO, { submissionId: 'jo-second', replaces: 'jo-first' }));
  });

  it('can still give the first score after the other’s is approved', async () => {
    await pastTheRules(async (db) => {
      await deleteDoc(doc(db, scorePath(TOM)));
      await updateDoc(doc(db, scorePath(JO)), { status: 'approved' });
    });
    await assertSucceeds(submit(as(TOM), TOM, TOMS));
  });

  it('can still correct their own when the other’s is approved', async () => {
    await pastTheRules((db) => updateDoc(doc(db, scorePath(TOM)), { status: 'approved' }));
    await assertFails(submit(as(TOM), TOM, { submissionId: 'tom-2', replaces: 'tom-first' }));
    await assertSucceeds(submit(as(JO), JO, { submissionId: 'jo-2', replaces: 'jo-first' }));
  });
});

describe('the mark on a run', () => {
  it('is set only together with a score', async () => {
    await assertFails(updateDoc(doc(as(JO), runPath), { hasScores: true }));
  });

  it('is the only thing a judge can change there', async () => {
    const withRun = (change: DocumentData) => {
      const db = as(JO);
      const batch = writeBatch(db);
      batch.set(doc(db, scorePath(JO)), score(JO));
      batch.update(doc(db, runPath), change);
      return batch.commit();
    };
    await assertFails(withRun({ hasScores: true, teamName: 'Other' }));
    await assertFails(withRun({ hasScores: true, judgeEmails: [JO.email] }));
    await assertSucceeds(withRun({ hasScores: true }));
  });

  function edit(change: (batch: WriteBatch, db: Db) => void) {
    const db = head();
    const batch = writeBatch(db);
    change(batch, db);
    batch.update(doc(db, LIVE), { revision: 1 });
    return batch.commit();
  }

  it('keeps the run from being deleted', async () => {
    await assertSucceeds(submit(as(JO), JO));
    await assertFails(edit((batch, db) => batch.delete(doc(db, runPath))));
    // The run can still be corrected.
    await assertSucceeds(edit((batch, db) => batch.update(doc(db, runPath), { teamName: 'New' })));
  });

  it('is missing on a run without scores, which can be deleted', async () => {
    await assertSucceeds(edit((batch, db) => batch.delete(doc(db, runPath))));
  });

  it('cannot be taken off by the head judge', async () => {
    await assertSucceeds(submit(as(JO), JO));
    await assertFails(edit((batch, db) => batch.update(doc(db, runPath), { hasScores: false })));
  });
});

describe('the answer to a rule change', () => {
  const TASK_PATH = `${LIVE}/tasks/probing`;
  const answer = (part: DocumentData = {}): DocumentData => ({
    decision: 'recalculate',
    timeDeductions: [],
    items: [{ ruleId: 'R1' }],
    decidedAt: serverTimestamp(),
    decidedBy: HEAD.uid,
    ...part,
  });

  function changeRules(db: Db, stored: DocumentData | null, version = '2') {
    const batch = writeBatch(db);
    batch.update(doc(db, TASK_PATH), { items: [{ ruleId: 'R1' }], rulesVersion: 2 });
    if (stored) {
      batch.set(doc(db, `${TASK_PATH}/ruleChanges/${version}`), stored);
    }
    batch.update(doc(db, LIVE), { revision: 1 });
    return batch.commit();
  }

  it.each(['keep', 'recalculate', 'noEffect'])('can be "%s"', async (decision) => {
    await assertSucceeds(changeRules(head(), answer({ decision })));
  });

  it('is needed for the change', async () => {
    await assertFails(changeRules(head(), null));
    await assertFails(changeRules(head(), answer(), '3'));
    await assertSucceeds(changeRules(head(), answer()));
  });

  it.each<[string, DocumentData]>([
    ['another word', { decision: 'maybe' }],
    ['another author', { decidedBy: JO.uid }],
    ['another time', { decidedAt: new Date(2027, 0, 1) }],
    ['no rules', { items: null }],
    ['unknown fields', { extra: true }],
  ])('is refused with %s', async (_, part) => {
    await assertFails(changeRules(head(), answer(part)));
  });

  it('is given only by the head judge', async () => {
    for (const role of ['judge', 'taskMainJudge']) {
      await assertFails(changeRules(as(HEAD, { role }), answer()));
    }
    await assertSucceeds(changeRules(head(), answer()));
  });

  it('is not given without a change, and never changes afterwards', async () => {
    const db = head();
    const alone = writeBatch(db);
    alone.set(doc(db, `${TASK_PATH}/ruleChanges/1`), answer());
    alone.update(doc(db, LIVE), { revision: 1 });
    await assertFails(alone.commit());

    await assertSucceeds(changeRules(db, answer()));
    const stored = doc(db, `${TASK_PATH}/ruleChanges/2`);
    for (const change of [
      (batch: WriteBatch) => batch.update(stored, { decision: 'keep' }),
      (batch: WriteBatch) => batch.delete(stored),
    ]) {
      const batch = writeBatch(db);
      change(batch);
      batch.update(doc(db, LIVE), { revision: 2 });
      await assertFails(batch.commit());
    }
  });

  it('is read by the jury only', async () => {
    await assertSucceeds(changeRules(head(), answer()));
    const path = `${TASK_PATH}/ruleChanges`;
    await assertSucceeds(getDocs(collection(as(JO), path)));
    await assertFails(getDocs(collection(as(JO, { role: null }), path)));
    await assertFails(getDocs(collection(testEnv.unauthenticatedContext().firestore(), path)));
  });
});
