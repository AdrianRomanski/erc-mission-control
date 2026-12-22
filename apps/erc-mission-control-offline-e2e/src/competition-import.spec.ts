import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import { expect, test, type Page } from '@playwright/test';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
} from '../../../libs/data-access/src/lib/editions';
import { JUDGES, VISUAL_TIMEZONE, resetEditions, withFirestore } from './schedule-fixture';

/**
 * The whole import in a browser. It replaces the shared current edition, so it runs in its own
 * Playwright projects, after every other spec (playwright.config.mts).
 */

/** Filled in and saved by LibreOffice: two runs on 2026-09-10. */
const FILE = resolve(
  workspaceRoot,
  'apps/erc-mission-control-offline-e2e/src/fixtures/competition.xlsx',
);
const EMULATOR_ROUTE = 'http://127.0.0.1:8180/**';

// A device far from the venue, to prove that the sheet's times are venue time.
test.use({ timezoneId: 'America/New_York' });

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill('test-password-1');
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
}

async function editions() {
  return withFirestore(async (firestore) => {
    const all = await firestore.collection(EDITIONS_COLLECTION).get();
    const current = await firestore.doc(CURRENT_EDITION_PATH).get();
    return { ids: all.docs.map((d) => d.id), current: current.data() };
  });
}

test.beforeEach(() => withFirestore(resetEditions));

test('the head judge imports a file and judges get its schedule', async ({ page, browser }) => {
  // A judge who already has the app open on the day of the imported runs.
  const judgeContext = await browser.newContext({ timezoneId: VISUAL_TIMEZONE });
  const judge = await judgeContext.newPage();
  // In the past, so the ID token never looks expired (see VISUAL_NOW).
  await judge.clock.setFixedTime(new Date('2026-09-10T06:30:00Z'));
  await signIn(judge, JUDGES.jo.email);
  await expect(judge.getByTestId('day-schedule-empty')).toBeVisible();

  await signIn(page, JUDGES.hanna.email);
  await page.getByTestId('open-import').click();
  await page.getByTestId('import-file').setInputFiles(FILE);
  await expect(page.getByTestId('preview-runs')).toHaveText('2');
  await expect(page.getByTestId('preview-replaces')).toContainText('"E2E edition" stays stored');
  await page.getByTestId('edition-name').fill('ERC 2026');
  await page.getByTestId('import-confirm').click();
  await expect(page.getByTestId('import-done')).toContainText('"ERC 2026" is imported');

  // 08:30 at the venue; the run starts at 09:00 venue time. No reload.
  await expect(judge.getByTestId('next-team-name')).toHaveText('Rover Team Alpha');
  await expect(judge.getByTestId('next-team-countdown')).toHaveText(/Starts in 30 min/);
  await expect(judge.getByTestId('next-team-other-judge')).toHaveText('Gina Google');
  await expect(judge.getByTestId('schedule-slot')).toHaveCount(2);
  await judgeContext.close();

  const { ids, current } = await editions();
  expect(ids).toHaveLength(2);
  expect(ids).toContain('e2e');
  expect(current).toMatchObject({ name: 'ERC 2026' });
});

test('an import without a connection changes nothing, and works on retry', async ({ page }) => {
  await signIn(page, JUDGES.hanna.email);
  await page.getByTestId('open-import').click();
  await page.getByTestId('import-file').setInputFiles(FILE);
  await page.getByTestId('edition-name').fill('ERC 2026');

  await page.route(EMULATOR_ROUTE, (route) => route.abort());
  await page.getByTestId('import-confirm').click();
  await expect(page.getByTestId('import-error')).toContainText('Check your connection', {
    timeout: 45_000,
  });
  expect((await editions()).ids).toEqual(['e2e']);

  await page.unroute(EMULATOR_ROUTE);
  await page.getByTestId('import-confirm').click();
  await expect(page.getByTestId('import-done')).toBeVisible({ timeout: 30_000 });
  expect((await editions()).ids).toHaveLength(2);
});

test('the template downloads, and importing it empty explains what is missing', async ({
  page,
}) => {
  await signIn(page, JUDGES.hanna.email);
  await page.getByTestId('open-import').click();

  const download = page.waitForEvent('download');
  await page.getByTestId('template-download').click();
  const template = await download;
  expect(template.suggestedFilename()).toBe('erc-import-template.xlsx');

  await page.getByTestId('import-file').setInputFiles({
    name: 'template.xlsx',
    mimeType: 'application/octet-stream',
    buffer: readFileSync(await template.path()),
  });
  await expect(page.getByTestId('import-problem')).toHaveText([
    /Teams\s*Add at least one team/,
    /Tasks\s*Add at least one task/,
  ]);
});

test('a judge cannot open the import', async ({ page }) => {
  await signIn(page, JUDGES.jo.email);
  await expect(page.getByTestId('home-section-judge')).toBeVisible();
  await expect(page.getByTestId('open-import')).toHaveCount(0);

  await page.goto('/competition/import');

  await expect(page).toHaveURL((url) => url.pathname === '/');
});

test('screenshots: home, checked file and finished import', async ({ page }) => {
  const options = { maxDiffPixels: 100, threshold: 0.05, fullPage: true } as const;
  await signIn(page, JUDGES.hanna.email);
  // The e2e edition is empty here, so home shows no times.
  await expect(page.getByTestId('day-schedule-empty')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('home-head-judge.png', options);

  await page.getByTestId('open-import').click();
  await page.getByTestId('import-file').setInputFiles(FILE);
  await expect(page.getByTestId('preview-replaces')).toContainText('E2E edition');
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('competition-import.png', {
    ...options,
    // The browser draws the chosen file's name itself, shortened differently per platform.
    mask: [page.getByTestId('import-file')],
  });

  await page.getByTestId('edition-name').fill('ERC 2026');
  await page.getByTestId('import-confirm').click();
  await expect(page.getByTestId('import-done')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('competition-import-done.png', options);
});
