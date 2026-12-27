import { expect, type Page } from '@playwright/test';
import { COMPETITION_DAY, E2E_EDITION, JUDGES, withFirestore } from './schedule-fixture';

export const EMULATOR_ROUTE = 'http://127.0.0.1:8180/**';
export const RUN_1 = `${COMPETITION_DAY}-0900~probing~T01`;

/** Half an hour before Jo's first run; in the past, so the ID token never looks expired. */
export async function freezeDay(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(`${COMPETITION_DAY}T06:30:00Z`));
}

export function signInAsJo(page: Page, origin = ''): Promise<void> {
  return signIn(page, JUDGES.jo, origin);
}

/** Any judge with a password who is on Jo's first run. */
export async function signIn(page: Page, judge: { email: string }, origin = ''): Promise<void> {
  await page.goto(`${origin}/login`);
  await fillLogin(page, judge);
}

/** On the login page already on screen, so nothing the app holds in memory is lost. */
export async function fillLogin(page: Page, { email }: { email: string }): Promise<void> {
  await page.getByTestId('login-email').fill(email);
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

/** Opens the judge's next run. */
export const openRun = (page: Page) =>
  page.getByTestId('next-team').getByTestId('score-link').click();

/** Why points were lost, the same for each item that asks. */
export async function fillFeedback(page: Page, text: string): Promise<void> {
  for (const feedback of await page.getByTestId('item-feedback').all()) {
    await feedback.fill(text);
  }
}

/** Also after an outage, when Firestore takes a while to try again. */
export async function expectSent(page: Page): Promise<void> {
  await expect(page.getByTestId('score-status')).toHaveText('Sent to the jury', {
    timeout: 30_000,
  });
}

/** Every score the server has, past the security rules. */
export async function storedScores() {
  return withFirestore(async (firestore) => {
    const { docs } = await firestore.collection(`editions/${E2E_EDITION.id}/scores`).get();
    return docs.map((score) => score.data());
  });
}
