import { expect, test, type Page } from '@playwright/test';
import {
  E2E_EDITION,
  JUDGES,
  VISUAL_TIMEZONE,
  seedCompetition,
  withFirestore,
} from './schedule-fixture';
import {
  EMULATOR_ROUTE,
  RUN_1,
  fillLogin,
  fillScore,
  freezeDay,
  item,
  signIn,
  storedScores,
} from './score-steps';

/**
 * Both judges of a run score it on their own (S-03, FR-010), against the real rules. Their totals
 * differ, so a mix-up shows. It runs with the other scoring specs (playwright.config.mts).
 */

test.use({ timezoneId: VISUAL_TIMEZONE });
// Several sign-ins and syncs each.
test.slow();

test.beforeEach(async () => {
  await withFirestore(async (firestore) => {
    await seedCompetition(firestore);
    // The sample's second judge has no password to sign in with.
    const judges = [JUDGES.jo, JUDGES.tom];
    const judgeEmails = judges.map(({ email }) => email);
    await firestore
      .doc(`editions/${E2E_EDITION.id}/schedule/${RUN_1}`)
      .update({ judges, judgeEmails });
  });
});

const openRun = (page: Page) => page.getByTestId('next-team').getByTestId('score-link').click();

/** A perfect run in five minutes: 120 + 60 + 20. */
async function fillPerfectScore(page: Page): Promise<void> {
  await page.getByTestId('score-minutes').fill('5');
  await item(page, 'O/PRB-010').getByRole('textbox', { name: 'Find probes' }).fill('3');
  await item(page, 'O/PRB-020').getByRole('textbox', { name: 'Load probes' }).fill('3');
  await item(page, 'O/PRB-050').getByTestId('item-yes').click();
  await expect(page.getByTestId('score-total')).toHaveText('Total: 200 pts');
}

async function expectBlank(page: Page): Promise<void> {
  await expect(page.getByTestId('score-team')).toHaveText('Rover Team Alpha');
  await expect(page.getByTestId('score-total')).toHaveText('Total: 0 pts');
  await expect(page.getByTestId('score-minutes')).toHaveValue('');
  await expect(page.getByTestId('score-seconds')).toHaveValue('');
  await expect(page.getByTestId('score-status')).toHaveText('');
  await expect(item(page, 'O/PRB-010').getByTestId('item-feedback')).toHaveCount(0);
}

/** Total by judge, as the server has them. */
async function storedTotals(): Promise<Record<string, number>> {
  const scores = await storedScores();
  return Object.fromEntries(scores.map((score) => [score['judgeEmail'], score['result'].total]));
}

test('two judges score one run in an outage, and both scores arrive as entered', async ({
  page: jo,
  browser,
}) => {
  const context = await browser.newContext({ timezoneId: VISUAL_TIMEZONE });
  const tom = await context.newPage();
  for (const [page, judge] of [
    [jo, JUDGES.jo],
    [tom, JUDGES.tom],
  ] as const) {
    await freezeDay(page);
    await signIn(page, judge);
    await page.route(EMULATOR_ROUTE, (route) => route.abort());
    await openRun(page);
  }
  await expect(jo.getByTestId('score-other-judge')).toContainText('Tom Taskmain');
  await expect(tom.getByTestId('score-other-judge')).toContainText('Jo Judge');

  await fillScore(jo);
  await jo.getByTestId('score-submit').click();
  await fillPerfectScore(tom);
  await tom.getByTestId('score-submit').click();
  await expect(tom.getByTestId('score-status')).toHaveText('Waiting to sync');

  // Jo's score arrives while Tom's is still waiting.
  await jo.unroute(EMULATOR_ROUTE);
  await expect(jo.getByTestId('score-status')).toHaveText('Sent to the jury', { timeout: 30_000 });
  await tom.unroute(EMULATOR_ROUTE);
  await expect(tom.getByTestId('score-status')).toHaveText('Sent to the jury', { timeout: 30_000 });
  expect(await storedTotals()).toEqual({ [JUDGES.jo.email]: 72, [JUDGES.tom.email]: 200 });

  // A correction is about one's own score only.
  await jo.getByTestId('score-seconds').fill('0');
  await jo.getByTestId('score-minutes').fill('7');
  await jo.getByTestId('score-submit').click();
  await expect.poll(storedTotals).toEqual({ [JUDGES.jo.email]: 80, [JUDGES.tom.email]: 200 });

  // What each judge gets from the server on a fresh start.
  for (const [page, total] of [
    [jo, 80],
    [tom, 200],
  ] as const) {
    // Without this device's own copy, which would say the same.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury');
    await expect(page.getByTestId('score-total')).toHaveText(`Total: ${total} pts`);
    await expect(page.getByTestId('score-conflict')).toHaveCount(0);
  }
  await context.close();
});

test('two judges on one device: neither gets the other’s score, nor sends it', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  // No page load in between: what the app holds in memory must not pass on either.
  const handOver = async (judge: { email: string }) => {
    await page.getByTestId('score-back').click();
    await page.getByTestId('sign-out').click();
    await fillLogin(page, judge);
  };
  await freezeDay(page);
  await signIn(page, JUDGES.jo);
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await openRun(page);
  await fillScore(page);
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');
  await handOver(JUDGES.tom);
  await page.unroute(EMULATOR_ROUTE);

  await expect(page.getByTestId('unsent-scores')).toHaveCount(0);
  await openRun(page);
  await expectBlank(page);
  await fillPerfectScore(page);
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
  // Jo's waits on the device for Jo.
  expect(await storedTotals()).toEqual({ [JUDGES.tom.email]: 200 });

  await handOver(JUDGES.jo);
  await openRun(page);
  await expect(page.getByTestId('score-total')).toHaveText('Total: 72 pts');
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
  expect(await storedTotals()).toEqual({ [JUDGES.jo.email]: 72, [JUDGES.tom.email]: 200 });
});
