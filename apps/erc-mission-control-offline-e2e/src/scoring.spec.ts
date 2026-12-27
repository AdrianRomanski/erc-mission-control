import { expect, test } from '@playwright/test';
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
  fillScore,
  freezeDay,
  item,
  signInAsJo,
  storedScores,
} from './score-steps';

/**
 * A judge scores a run in a browser, against the real rules (S-02). It replaces the shared current
 * edition, so it runs in its own Playwright projects, last (playwright.config.mts).
 */

test.use({ timezoneId: VISUAL_TIMEZONE });

test.beforeEach(async ({ page }) => {
  await withFirestore(seedCompetition);
  await freezeDay(page);
  await signInAsJo(page);
});

test('a run opened for the first time in an outage is scored, survives a reload, and syncs', async ({
  page,
}) => {
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('next-team').getByTestId('score-link').click();
  await expect(page.getByTestId('score-team')).toHaveText('Rover Team Alpha');
  await item(page, 'O/PRB-010').getByText('Full rule').click();
  await expect(item(page, 'O/PRB-010').getByText('40 pts per probe.')).toBeVisible();

  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-problems')).toBeVisible();
  await expect(page.getByTestId('score-minutes')).toBeFocused();
  await fillScore(page);
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');

  await page.reload();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');
  await expect(page.getByTestId('score-total')).toHaveText('Total: 72 pts');
  expect(await storedScores()).toHaveLength(0);

  await page.unroute(EMULATOR_ROUTE);
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
  const [score, ...others] = await storedScores();
  expect(others).toHaveLength(0);
  expect(score).toMatchObject({
    runId: RUN_1,
    judgeEmail: JUDGES.jo.email,
    status: 'submitted',
    result: { net: 80, timePercent: 10, total: 72 },
  });

  // Corrected afterwards: a new submission in place of the first.
  await page.getByTestId('score-seconds').fill('0');
  await page.getByTestId('score-minutes').fill('7');
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury');
  await expect.poll(async () => (await storedScores())[0]['result'].total).toBe(80);
  expect((await storedScores())[0]['replaces']).toBe(score['submissionId']);
});

test('a score the server refuses stays on the device, and home says so', async ({ page }) => {
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('next-team').getByTestId('score-link').click();
  await fillScore(page);
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');

  // The head judge gives the run to someone else meanwhile.
  await withFirestore(async (firestore) => {
    const run = firestore.doc(`editions/${E2E_EDITION.id}/schedule/${RUN_1}`);
    await run.update({ judges: [JUDGES.gina], judgeEmails: [JUDGES.gina.email] });
  });
  await page.unroute(EMULATOR_ROUTE);

  await expect(page.getByTestId('score-blocked')).toContainText("You're no longer a judge", {
    timeout: 30_000,
  });
  await expect(page.getByTestId('score-status')).toHaveText('Not accepted');
  expect(await storedScores()).toHaveLength(0);

  await page.getByTestId('score-back').click();
  const unsent = page.getByTestId('unsent-score');
  await expect(unsent).toContainText('Rover Team Alpha');
  await expect(unsent.getByTestId('score-link-status')).toHaveText('Not accepted');
  await unsent.getByTestId('score-link').click();
  await expect(page.getByTestId('score-total')).toHaveText('Total: 72 pts');
});

test('the keyboard never goes behind the total, and what is missing is on screen', async ({
  page,
}) => {
  await page.getByTestId('next-team').getByTestId('score-link').click();
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-problems')).toBeInViewport({ ratio: 1 });

  const bar = page.locator('.score__bar');
  await page.getByTestId('score-back').focus();
  for (let steps = 0; steps < 60; steps++) {
    await page.keyboard.press('Tab');
    if (await page.getByTestId('score-submit').evaluate((el) => el === document.activeElement)) {
      break;
    }
    const covered = () =>
      bar.evaluate((el) => {
        const focused = document.activeElement!.getBoundingClientRect();
        const { top, bottom } = el.getBoundingClientRect();
        const name = document.activeElement!.getAttribute('data-testid');
        return focused.bottom > top && focused.top < bottom ? (name ?? 'a control') : null;
      });
    // WebKit scrolls to the focused control a moment after the key.
    await expect.poll(covered).toBeNull();
  }
  await expect(page.getByTestId('score-submit')).toBeFocused();

  // A button that goes away hands the focus on.
  const probes = item(page, 'O/PRB-010');
  await probes.getByTestId('item-change-points').press('Enter');
  await expect(probes.getByTestId('item-override')).toBeFocused();
  await probes.getByTestId('item-calculated').press('Enter');
  await expect(probes.getByTestId('item-change-points')).toBeFocused();
});

test('two devices of one judge: the later one asks, and never overwrites', async ({
  page,
  browser,
}) => {
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('next-team').getByTestId('score-link').click();
  await fillScore(page);
  await page.getByTestId('score-submit').click();
  // A second submission in the queue must not slip past the first one's refusal.
  await page.getByTestId('score-minutes').fill('7');
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');

  const context = await browser.newContext({ timezoneId: VISUAL_TIMEZONE });
  const other = await context.newPage();
  await freezeDay(other);
  await signInAsJo(other);
  await other.getByTestId('next-team').getByTestId('score-link').click();
  await fillScore(other);
  await other.getByTestId('score-submit').click();
  await expect(other.getByTestId('score-status')).toHaveText('Sent to the jury');

  await page.unroute(EMULATOR_ROUTE);
  await expect(page.getByTestId('score-conflict')).toContainText(
    'another device: 72 pts. This device has 80 pts.',
    { timeout: 30_000 },
  );
  expect((await storedScores())[0]['result'].total).toBe(72);

  await page.getByTestId('score-keep-mine').click();
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury');
  await expect(other.getByTestId('score-total')).toHaveText('Total: 80 pts');
  await context.close();
});
