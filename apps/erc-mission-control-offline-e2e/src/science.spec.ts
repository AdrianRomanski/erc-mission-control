import { expect, test } from '@playwright/test';
import { addSampling } from '../../../libs/data-access/src/lib/competition.sample';
import { VISUAL_TIMEZONE, seedCompetition, withFirestore } from './schedule-fixture';
import { EMULATOR_ROUTE, freezeDay, item, signInAsJo, storedScores } from './score-steps';

/**
 * A Sampling run in a browser (S-04): grams, centimetres and percent become points on the device, and
 * survive Firestore. Runs with the scoring specs, one at a time (playwright.config.mts).
 */

test.use({ timezoneId: VISUAL_TIMEZONE });

/** An invented run, with points worked out by hand. */
const MEASURED: [rule: string, value: string, points: string][] = [
  ['O/SCI-210-1', '30', '10 of 25 pts'],
  ['O/SCI-210-3', '120', '25 of 25 pts'],
  ['O/SCI-210-4', '16', '30 of 30 pts'],
  ['O/SCI-240-1', '35', '6 of 10 pts'],
  ['O/SCI-240-2', '120.5', '10 of 10 pts'],
  ['O/SCI-310-1', '60', '20 of 50 pts'],
  ['O/SCI-310-2', '35', '70 of 70 pts'],
  ['O/SCI-340', '100', '3 of 10 pts'],
];
const MARKS: [rule: string, value: string][] = [
  ['O/SCI-210-2', '0'],
  ['O/SCI-210-5', '10'],
  ['O/SCI-220', '20'],
  ['O/SCI-310-3', '50'],
  ['O/SCI-320', '15'],
];

test('a judge measures a Sampling run in an outage, and the jury gets the points', async ({
  page,
}) => {
  await withFirestore((firestore) => seedCompetition(firestore, addSampling));
  await freezeDay(page);
  await signInAsJo(page);
  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('next-team').getByTestId('score-link').click();

  for (const [rule, value, points] of MEASURED) {
    await item(page, rule).getByTestId('item-value').fill(value);
    await expect(item(page, rule).getByTestId('item-points')).toHaveText(points);
  }
  await expect(item(page, 'O/SCI-240-1').getByTestId('item-comparison')).toHaveText(
    'Difference from O/SCI-210-1 (30 g): 5 g.',
  );
  for (const [rule, value] of MARKS) {
    await item(page, rule).getByTestId('item-value').fill(value);
  }
  await item(page, 'O/SCI-230')
    .getByRole('textbox', { name: 'Samples in the container' })
    .fill('2');
  await item(page, 'O/SCI-900').getByRole('button', { name: 'One more: Rover change' }).click();
  await expect(page.getByTestId('score-total')).toHaveText('Total: 269 pts');
  // 289 points were scored; the rover change isn't part of what the percentage takes off.
  await item(page, 'O/SCI-940').getByTestId('item-value').fill('10');
  await expect(page.getByTestId('score-total')).toHaveText('Total: 240.1 pts');

  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-problems')).toBeVisible();
  // Every item that lost points asks why.
  for (const feedback of await page.getByTestId('item-feedback').all()) {
    await feedback.fill('Seen during the run.');
  }
  await page.getByTestId('score-submit').click();
  await expect(page.getByTestId('score-status')).toHaveText('Waiting to sync');
  await page.reload();
  await expect(page.getByTestId('score-total')).toHaveText('Total: 240.1 pts');

  await page.unroute(EMULATOR_ROUTE);
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
  const [score] = await storedScores();
  expect(score).toMatchObject({ taskId: 'sampling', result: { net: 240.1, total: 240.1 } });

  // Read back from the server alone, the bands still work.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury');
  await item(page, 'O/SCI-310-2').getByTestId('item-value').fill('15');
  await expect(item(page, 'O/SCI-310-2').getByTestId('item-points')).toHaveText('40 of 70 pts');
});
