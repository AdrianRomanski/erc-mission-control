import { expect, type Page } from '@playwright/test';
import { COMPETITION_DAY, E2E_EDITION, JUDGES, withFirestore } from './schedule-fixture';

export const EMULATOR_ROUTE = 'http://127.0.0.1:8180/**';
export const RUN_1 = `${COMPETITION_DAY}-0900~probing~T01`;

/** Half an hour before Jo's first run; in the past, so the ID token never looks expired. */
export async function freezeDay(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(`${COMPETITION_DAY}T06:30:00Z`));
}

export async function signInAsJo(page: Page, origin = ''): Promise<void> {
  await page.goto(`${origin}/login`);
  await page.getByTestId('login-email').fill(JUDGES.jo.email);
  await page.getByTestId('login-password').fill('test-password-1');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('next-team-name')).toHaveText('Rover Team Alpha');
  await expect(page.getByTestId('schedule-offline')).toHaveCount(0);
}

export const item = (page: Page, rule: string) =>
  page.locator(`[data-testid="score-item"][data-rule="${rule}"]`);

/** 2 probes found, 1 loaded, 1 contact, 8:15: (80 + 20 - 20) less 10%. */
export async function fillScore(page: Page): Promise<void> {
  await page.getByTestId('score-minutes').fill('8');
  await page.getByTestId('score-seconds').fill('15');
  await item(page, 'O/PRB-010').getByRole('textbox', { name: 'Find probes' }).fill('2');
  await item(page, 'O/PRB-010').getByTestId('item-feedback').fill('The third was never found.');
  await item(page, 'O/PRB-020').getByRole('button', { name: 'One more: Load probes' }).click();
  await item(page, 'O/PRB-020').getByTestId('item-feedback').fill('Two fell off.');
  await item(page, 'O/PRB-050').getByTestId('item-feedback').fill('Not all probes loaded.');
  await item(page, 'O/PRB-110').getByRole('button', { name: 'One more: Observer contact' }).click();
  await item(page, 'O/PRB-110').getByTestId('item-feedback').fill('Stuck at the start.');
  await expect(page.getByTestId('score-total')).toHaveText('Total: 72 pts');
}

/** Everything the server has for Jo's scores, past the security rules. */
export async function storedScores() {
  return withFirestore(async (firestore) => {
    const { docs } = await firestore.collection(`editions/${E2E_EDITION.id}/scores`).get();
    return docs.map((score) => score.data());
  });
}
