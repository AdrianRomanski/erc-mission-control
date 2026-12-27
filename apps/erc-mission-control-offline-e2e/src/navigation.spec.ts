import { expect, test } from '@playwright/test';
import {
  type SampleRows,
  addNavigation,
} from '../../../libs/data-access/src/lib/competition.sample';
import { VISUAL_TIMEZONE, seedCompetition, withFirestore } from './schedule-fixture';
import { EMULATOR_ROUTE, freezeDay, item, signInAsJo, storedScores } from './score-steps';

/**
 * Traverse, mass and Presentation in a browser (S-05): metres and kilograms become points on the
 * device, and survive Firestore. Runs with the scoring specs, one at a time (playwright.config.mts).
 */

test.use({ timezoneId: VISUAL_TIMEZONE });

const CHECKLIST = Array.from({ length: 12 }, (_, n) => `${n + 1}. Something to show (4 pts).`);

/** Also gives Jo a Presentation run whose only item has a long text. */
function addRuns(rows: SampleRows): void {
  addNavigation(rows);
  rows.items.find(([taskId]) => taskId === 'presentation')![3] = CHECKLIST.join('\n');
  // prettier-ignore
  rows.schedule.push(
    ['2027-09-10', '12:00', '12:30', 'presentation', 'T01', 'jo.judge@example.test', 'Jo Judge', null, null],
  );
}

test.beforeEach(async ({ page }) => {
  await withFirestore((firestore) => seedCompetition(firestore, addRuns));
  await freezeDay(page);
  await signInAsJo(page);
});

test('a judge measures a Traverse run in an outage, and the jury gets the points', async ({
  page,
}) => {
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('next-team').getByTestId('score-link').click();

  // An invented run, with points worked out by hand: 30 - 6 for each metre, rounded.
  const measured = [
    ['O/NAV-010-1', '0', '30 of 30 pts'],
    ['O/NAV-010-2', '0.4', '28 of 30 pts'],
    ['O/NAV-010-3', '1,5', '21 of 30 pts'],
  ];
  for (const [rule, value, points] of measured) {
    await item(page, rule).getByTestId('item-value').fill(value);
    await expect(item(page, rule).getByTestId('item-points')).toHaveText(points);
  }
  await item(page, 'O/NAV-030').getByTestId('item-yes').click();
  await page.getByTestId('score-minutes').fill('20');
  await page.getByTestId('score-seconds').fill('1');
  await item(page, 'O/NAV-020')
    .getByRole('textbox', { name: 'Waypoints reached autonomously' })
    .fill('1');

  // The fourth waypoint wasn't reached. The page asks, and says how to enter that.
  await page.getByTestId('score-submit').click();
  const last = item(page, 'O/NAV-010-4');
  await expect(last).toContainText('change the points to 0 if there is none');
  await last.getByTestId('item-change-points').click();
  await last.getByTestId('item-override').fill('0');
  for (const feedback of await page.getByTestId('item-feedback').all()) {
    await feedback.fill('Seen during the run.');
  }
  // 30 + 28 + 21 + 25 + 25 = 129, less 10% for a second too long.
  await expect(page.getByTestId('score-total')).toHaveText('Total: 116.1 pts');
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');
  await page.reload();
  await expect(page.getByTestId('score-total')).toHaveText('Total: 116.1 pts');

  await page.unroute(EMULATOR_ROUTE);
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
  const [score] = await storedScores();
  expect(score).toMatchObject({ taskId: 'traverse', result: { net: 129, total: 116.1 } });
});

test('a judge weighs a rover and a drone in an outage, and corrects a penalty', async ({
  page,
}) => {
  const run = page.getByTestId('schedule-slot').filter({ hasText: 'Additional Points' });
  await expect(run).toBeVisible();
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await run.getByTestId('score-link').click();
  await item(page, 'O/ADP-TRV').getByTestId('item-value').fill('68.5');
  await expect(item(page, 'O/ADP-TRV').getByTestId('item-points')).toHaveText('21 of 30 pts');
  await item(page, 'O/ADP-DRN').getByTestId('item-value').fill('5.6');
  await expect(item(page, 'O/ADP-DRN').getByTestId('item-points')).toHaveText('−10 of 20 pts');
  const heavy = item(page, 'O/ADP-MNT');
  await heavy.getByTestId('item-value').fill('80.2');
  await expect(heavy.getByTestId('item-points')).toHaveText('−11 of 30 pts');
  await expect(page.getByTestId('score-total')).toHaveText('Total: 0 pts');

  // Taking points off is chosen already, as the calculated ones do.
  await heavy.getByTestId('item-change-points').click();
  await heavy.getByTestId('item-override').fill('8');
  await expect(page.getByTestId('score-total')).toHaveText('Total: 3 pts');
  for (const feedback of await page.getByTestId('item-feedback').all()) {
    await feedback.fill('Weighed twice.');
  }
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');
  await page.unroute(EMULATOR_ROUTE);
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
  const [score] = await storedScores();
  expect(score).toMatchObject({ taskId: 'additional-points', result: { total: 3 } });
  expect(score['entries'].items).toContainEqual({
    ruleId: 'O/ADP-MNT',
    value: 80.2,
    override: -8,
    feedback: 'Weighed twice.',
  });

  // Read from the submitted score, not from this device's own copy, the side is still known.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(heavy.getByTestId('item-minus')).toHaveAttribute('aria-pressed', 'true');
  await heavy.getByTestId('item-calculated').click();
  await expect(page.getByTestId('score-total')).toHaveText('Total: 0 pts');
});

test('a long checklist stays closed until the judge opens it', async ({ page }) => {
  const run = page.getByTestId('schedule-slot').filter({ hasText: 'Presentation' });
  await run.getByTestId('score-link').click();
  const content = item(page, 'O/PRS-010');
  await expect(content.getByText(CHECKLIST[11])).toBeHidden();
  await content.getByText('Full rule').click();
  await expect(content.getByText(CHECKLIST[11])).toBeVisible();
});
