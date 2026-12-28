import { expect, test, type Page } from '@playwright/test';
import { addQualification } from '../../../libs/data-access/src/lib/competition.sample';
import {
  COMPETITION_DAY,
  E2E_EDITION,
  JUDGES,
  VISUAL_TIMEZONE,
  seedCompetition,
  withFirestore,
} from './schedule-fixture';
import { expectSent, freezeDay, item } from './score-steps';

/**
 * Qualification checker scoring (S-06, FR-011): two checkers score Preliminary Report blindly,
 * agreeing scores are averaged, and a >50% item gap routes to a blind 3rd checker whose score
 * completes the 3-way average.
 */
test.use({ timezoneId: VISUAL_TIMEZONE });
test.slow();

const RUN_T01 = `${COMPETITION_DAY}-0900~preliminary-report~T01`;
const RUN_T02 = `${COMPETITION_DAY}-1000~preliminary-report~T02`;

test.beforeEach(async () => {
  await withFirestore(async (firestore) => {
    await seedCompetition(firestore, addQualification);
    const judges = [JUDGES.jo, JUDGES.tom];
    const judgeEmails = judges.map(({ email }) => email);
    for (const runId of [RUN_T01, RUN_T02]) {
      await firestore
        .doc(`editions/${E2E_EDITION.id}/schedule/${runId}`)
        .update({ judges, judgeEmails });
    }
  });
});

async function loginAs(page: Page, judge: { email: string; name: string }): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(judge.email);
  await page.getByTestId('login-password').fill('test-password-1');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('home-name')).toBeVisible();
}

async function scoreQualificationRun(
  page: Page,
  runId: string,
  p1: number,
  p2: number,
): Promise<void> {
  await page.getByTestId(`qual-assigned-${runId}`).getByRole('link').click();
  await expect(page.getByTestId('score-team')).toBeVisible();

  await item(page, 'O/PRR-010').getByRole('textbox', { name: 'Points' }).fill(String(p1));
  if (p1 < 10) {
    await item(page, 'O/PRR-010').getByTestId('item-feedback').fill('Compliance feedback');
  }

  await item(page, 'O/PRR-020').getByRole('textbox', { name: 'Points' }).fill(String(p2));
  if (p2 < 20) {
    await item(page, 'O/PRR-020').getByTestId('item-feedback').fill('Test plan feedback');
  }

  await page.getByTestId('score-submit').click();
  await expectSent(page);
  await page.getByTestId('score-back').click();
}

test('averages two checkers in agreement and routes >50% gap to a blind third checker', async ({
  page: jo,
  browser,
}) => {
  const tomContext = await browser.newContext({ timezoneId: VISUAL_TIMEZONE });
  const tom = await tomContext.newPage();
  const hannaContext = await browser.newContext({ timezoneId: VISUAL_TIMEZONE });
  const hanna = await hannaContext.newPage();

  await Promise.all([
    freezeDay(jo).then(() => loginAs(jo, JUDGES.jo)),
    freezeDay(tom).then(() => loginAs(tom, JUDGES.tom)),
    freezeDay(hanna).then(() => loginAs(hanna, JUDGES.hanna)),
  ]);

  // Both checkers see Preliminary Report under "Your qualification checks" (not Today's schedule).
  await expect(jo.getByTestId(`qual-assigned-${RUN_T01}`)).toBeVisible();
  await expect(tom.getByTestId(`qual-assigned-${RUN_T01}`)).toBeVisible();

  // T01: within 50% on every item (8 vs 6 out of 10 = 20%; 16 vs 18 out of 20 = 10%) -> average 24.
  await scoreQualificationRun(jo, RUN_T01, 8, 16);
  await scoreQualificationRun(tom, RUN_T01, 6, 18);

  // T02: >50% gap on O/PRR-010 (2 vs 9 out of 10 = 70% > 50%) -> Needs 3rd checker.
  await scoreQualificationRun(jo, RUN_T02, 2, 14);
  await scoreQualificationRun(tom, RUN_T02, 9, 16);

  // Head judge opens /qualification from Home.
  await hanna.getByTestId('open-qualification').click();
  await expect(hanna.getByTestId(`qual-status-${RUN_T01}`)).toHaveText('Averaged');
  await expect(hanna.getByTestId(`qual-total-${RUN_T01}`)).toContainText('24');

  await expect(hanna.getByTestId(`qual-status-${RUN_T02}`)).toHaveText('Needs 3rd checker');
  await expect(hanna.getByTestId(`qual-gap-${RUN_T02}-O/PRR-010`)).toContainText('Gap > 50% (70%)');

  // Assign Hanna as the blind 3rd checker on T02.
  const form = hanna.getByTestId(`qual-third-form-${RUN_T02}`);
  await form.getByLabel('Third checker email').fill(JUDGES.hanna.email);
  await form.getByLabel('Third checker name').fill(JUDGES.hanna.name);
  await hanna.getByTestId(`qual-assign-third-${RUN_T02}`).click();

  // Because Hanna is now assigned and hasn't scored yet, blind guard hides Checker 1 & 2 scores.
  await expect(hanna.getByTestId(`qual-blind-${RUN_T02}`)).toBeVisible();

  // Hanna opens T02 via Home's qualification list and scores blindly (7 and 15).
  await hanna.getByTestId('qual-back').click();
  await expect(hanna.getByTestId(`qual-assigned-${RUN_T02}`)).toBeVisible();
  await hanna.getByTestId(`qual-assigned-${RUN_T02}`).getByRole('link').click();
  await expect(hanna.getByTestId('score-other-judge')).toContainText(
    "Jo Judge and Tom Taskmain score this run too. You don't see each other's scores.",
  );
  await item(hanna, 'O/PRR-010').getByRole('textbox', { name: 'Points' }).fill('7');
  await item(hanna, 'O/PRR-010')
    .getByTestId('item-feedback')
    .fill('Third checker compliance feedback');
  await item(hanna, 'O/PRR-020').getByRole('textbox', { name: 'Points' }).fill('15');
  await item(hanna, 'O/PRR-020')
    .getByTestId('item-feedback')
    .fill('Third checker test plan feedback');
  await hanna.getByTestId('score-submit').click();
  await expectSent(hanna);

  // Return to /qualification -> T02 is now Final (3 checkers) with (2+9+7)/3 + (14+16+15)/3 = 6 + 15 = 21.
  await hanna.getByTestId('score-back').click();
  await hanna.getByTestId('open-qualification').click();
  await expect(hanna.getByTestId(`qual-status-${RUN_T02}`)).toHaveText('Final (3 checkers)');
  await expect(hanna.getByTestId(`qual-total-${RUN_T02}`)).toContainText('21');

  await tomContext.close();
  await hannaContext.close();
});
