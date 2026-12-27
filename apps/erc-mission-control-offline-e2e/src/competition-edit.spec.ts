import { expect, test, type Page } from '@playwright/test';
import {
  COMPETITION_DAY,
  E2E_EDITION,
  JUDGES,
  VISUAL_TIMEZONE,
  seedCompetition,
  withFirestore,
} from './schedule-fixture';

/**
 * Correcting the imported competition in a browser, against the real rules. It replaces the shared
 * current edition, so it runs in its own Playwright projects, last (playwright.config.mts).
 */

const EMULATOR_ROUTE = 'http://127.0.0.1:8180/**';
const RUN_1 = `${COMPETITION_DAY}-0900~probing~T01`;

// A device far from the venue, to prove that times are venue time.
test.use({ timezoneId: 'America/New_York' });

test.beforeEach(() => withFirestore(seedCompetition));

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill('test-password-1');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
}

async function openEditing(page: Page, section: 'teams' | 'tasks' | 'schedule'): Promise<void> {
  await signIn(page, JUDGES.hanna.email);
  await page.getByTestId('open-edit').click();
  await page.getByTestId(`edit-section-${section}`).click();
  await expect(page.getByTestId(`edit-section-${section}`)).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('edit-row').first()).toBeVisible();
}

const editButton = (page: Page, name: string) =>
  page.getByRole('button', { name: `Edit ${name}`, exact: true });

async function stored(path: string) {
  return withFirestore(async (firestore) => {
    const snapshot = await firestore.doc(`editions/${E2E_EDITION.id}${path}`).get();
    return snapshot.data();
  });
}

test('a moved run moves on a judge’s open screen and keeps its id', async ({ page, browser }) => {
  const judgeContext = await browser.newContext({ timezoneId: VISUAL_TIMEZONE });
  const judge = await judgeContext.newPage();
  // In the past, so the ID token never looks expired (see VISUAL_NOW).
  await judge.clock.setFixedTime(new Date(`${COMPETITION_DAY}T06:30:00Z`));
  await signIn(judge, JUDGES.jo.email);
  await expect(judge.getByTestId('next-team-countdown')).toHaveText(/Starts in 30 min/);

  await openEditing(page, 'schedule');
  await editButton(page, '09:00 Rover Team Alpha, Probing').click();
  await expect(page.getByTestId('field-date')).toBeFocused();
  await page.getByTestId('field-start').fill('09:15');
  await page.getByTestId('field-end').fill('09:45');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-status')).toContainText(
    `Saved: ${COMPETITION_DAY} 09:15 Rover Team Alpha`,
  );
  await expect(editButton(page, '09:15 Rover Team Alpha, Probing')).toBeFocused();

  await expect(judge.getByTestId('next-team-countdown')).toHaveText(/Starts in 45 min/);
  await judgeContext.close();
  expect((await stored(`/schedule/${RUN_1}`))?.['startsAt'].toDate()).toEqual(
    new Date(`${COMPETITION_DAY}T07:15:00Z`),
  );
  expect(await stored('')).toMatchObject({ revision: 1 });
});

test('a renamed team changes in its runs, and one with runs stays', async ({ page }) => {
  await openEditing(page, 'teams');
  await page.getByTestId('edit-find-team').fill('wrocław');
  await expect(page.getByTestId('edit-row')).toHaveCount(1);
  await editButton(page, 'Rover Team Alpha').click();
  await expect(page.getByTestId('edit-remove')).toHaveCount(0);
  await expect(page.getByTestId('edit-remove-refusal')).toContainText('This team has 1 run');

  await page.getByTestId('field-name').fill('Alpha');
  await page.getByTestId('edit-save').click();

  await expect(page.getByTestId('edit-status')).toHaveText('Saved: Alpha.');
  expect(await stored(`/schedule/${RUN_1}`)).toMatchObject({ teamName: 'Alpha' });
});

test('a changed rule gets a new version and an answer about scores', async ({ page }) => {
  await openEditing(page, 'tasks');
  await editButton(page, 'O/PRB-010 Find probes').click();
  await page.getByTestId('field-points').fill('30');
  await page.getByTestId('edit-save').click();
  await page.getByTestId('edit-recalculate').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Saved: O/PRB-010 Find probes.');
  expect(await stored('/tasks/probing')).toMatchObject({ rulesVersion: 2, order: 0 });
  expect(await stored('/tasks/probing/ruleChanges/2')).toMatchObject({ decision: 'recalculate' });
});

test('a team is added and deleted', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await openEditing(page, 'teams');
  await page.getByTestId('add-teams').click();
  await page.getByTestId('field-id').fill('T99');
  await page.getByTestId('field-name').fill('Late Arrivals');
  await page.getByTestId('field-origin').fill('Czechia, Brno');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Saved: Late Arrivals.');
  expect(await stored('/teams/T99')).toEqual({ name: 'Late Arrivals', origin: 'Czechia, Brno' });

  await editButton(page, 'Late Arrivals').click();
  await page.getByTestId('edit-remove').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Deleted: Late Arrivals.');
  expect(await stored('/teams/T99')).toBeUndefined();
});

test('two pages: different rows both save, the same row is a conflict', async ({
  page,
  context,
}) => {
  await openEditing(page, 'teams');
  const other = await context.newPage();
  await other.goto('/competition/edit/teams');

  await editButton(page, 'Mars Explorers').click();
  await editButton(other, 'Rover Team Alpha').click();
  await other.getByTestId('field-name').fill('Alpha');
  await other.getByTestId('edit-save').click();
  await expect(other.getByTestId('edit-status')).toHaveText('Saved: Alpha.');

  await page.getByTestId('field-origin').fill('Germany');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Saved: Mars Explorers.');

  await editButton(other, 'Mars Explorers').click();
  await other.getByTestId('field-name').fill('Explorers');
  await other.getByTestId('edit-save').click();
  await expect(other.getByTestId('edit-alert')).toContainText('Origin: Germany');
  await other.getByTestId('edit-latest').click();
  await expect(other.getByTestId('field-name')).toHaveValue('Explorers');
  await other.getByTestId('edit-save').click();
  await expect(other.getByTestId('edit-status')).toHaveText('Saved: Explorers.');
  expect(await stored('/teams/T02')).toEqual({ name: 'Explorers', origin: 'Germany' });
});

test('a save without a connection stores nothing, and works on retry', async ({ page }) => {
  await openEditing(page, 'teams');
  await editButton(page, 'Rover Team Alpha').click();
  await page.getByTestId('field-name').fill('Alpha');

  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-alert')).toContainText('Nothing was saved', {
    timeout: 45_000,
  });
  await expect(page.getByTestId('field-name')).toHaveValue('Alpha');
  expect(await stored('')).not.toHaveProperty('revision');

  await page.unroute(EMULATOR_ROUTE);
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Saved: Alpha.', { timeout: 30_000 });
});

test('the result is in view after saving a row far down the list', async ({ page }) => {
  await openEditing(page, 'teams');
  await editButton(page, 'Crater Crew 9').click();
  await page.getByTestId('field-origin').fill('Italy, Milan');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Saved: Crater Crew 9.');
  await expect(page.getByTestId('edit-status')).toBeInViewport({ ratio: 1 });
  await expect(editButton(page, 'Crater Crew 9')).toBeInViewport({ ratio: 1 });
});

test('a row someone else deleted keeps its form and says so', async ({ page }) => {
  await openEditing(page, 'teams');
  await editButton(page, 'Crater Crew 6').click();
  await page.getByTestId('field-name').fill('Mine');
  await withFirestore(async (firestore) => {
    const edition = firestore.doc(`editions/${E2E_EDITION.id}`);
    await firestore
      .batch()
      .delete(edition.collection('teams').doc('T06'))
      .update(edition, { revision: 1 })
      .commit();
  });
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-alert')).toContainText('deleted meanwhile');
  await expect(page.getByTestId('edit-alert')).toBeInViewport({ ratio: 1 });
  await page.getByTestId('edit-leave').click();
  await expect(page.getByTestId('edit-row')).toHaveCount(39);
});

test('a save on a connection that passes no data ends, and can be repeated', async ({ page }) => {
  await openEditing(page, 'teams');
  await editButton(page, 'Rover Team Alpha').click();
  await page.getByTestId('field-name').fill('Alpha');

  // Never answered.
  await page.route('**/documents:commit*', () => undefined);
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-alert')).toContainText("couldn't be confirmed", {
    timeout: 30_000,
  });
  await expect(page.getByTestId('edit-alert')).toBeFocused();
  expect(await stored('/teams/T01')).toMatchObject({ name: 'Rover Team Alpha' });

  await page.unroute('**/documents:commit*');
  await page.getByTestId('edit-save').click();
  await expect(page.getByTestId('edit-status')).toHaveText('Saved: Alpha.');
  expect(await stored('')).toMatchObject({ revision: 1 });
});

test('leaving a changed form asks first', async ({ page }) => {
  await openEditing(page, 'teams');
  await editButton(page, 'Rover Team Alpha').click();
  await page.getByTestId('field-name').fill('Alpha');

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByTestId('edit-section-schedule').click();
  await expect(page.getByTestId('field-name')).toHaveValue('Alpha');

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByTestId('edit-section-schedule').click();
  await expect(page.getByTestId('edit-list-schedule')).toBeVisible();
  await expect(page.getByTestId('field-name')).toHaveCount(0);
});

test('a judge cannot open the editing, and an unknown section opens the teams', async ({
  page,
}) => {
  await signIn(page, JUDGES.jo.email);
  await expect(page.getByTestId('open-edit')).toHaveCount(0);
  await page.goto('/competition/edit/teams');
  await expect(page).toHaveURL((url) => url.pathname === '/');

  page.on('dialog', (dialog) => dialog.accept());
  await page.getByTestId('sign-out').click();
  // A page load before this would interrupt the sign-out.
  await expect(page).toHaveURL((url) => url.pathname === '/login');
  await signIn(page, JUDGES.hanna.email);
  await page.goto('/competition/edit/nothing');
  await expect(page).toHaveURL((url) => url.pathname === '/competition/edit/teams');
});

test('screenshots: the three sections and an open form', async ({ page }) => {
  const options = { maxDiffPixels: 100, threshold: 0.05, fullPage: true } as const;
  await openEditing(page, 'teams');
  await page.getByTestId('edit-find-team').fill('crew 1');
  await expect(page.getByTestId('edit-row')).toHaveCount(10);
  await page.getByRole('heading', { level: 1 }).click();
  await expect(page).toHaveScreenshot('edit-teams.png', options);

  for (const section of ['tasks', 'schedule']) {
    await page.getByTestId(`edit-section-${section}`).click();
    await expect(page.getByTestId('edit-row').first()).toBeVisible();
    await page.getByRole('heading', { level: 1 }).click();
    await expect(page).toHaveScreenshot(`edit-${section}.png`, options);
  }

  await editButton(page, '09:00 Rover Team Alpha, Probing').click();
  await page.getByRole('heading', { level: 1 }).click();
  await expect(page).toHaveScreenshot('edit-form.png', options);
});
