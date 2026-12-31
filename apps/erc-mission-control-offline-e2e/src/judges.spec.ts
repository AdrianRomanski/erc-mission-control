import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import {
  E2E_EDITION,
  JUDGES,
  VISUAL_TIMEZONE,
  seedCompetition,
  withFirestore,
} from './schedule-fixture';
import { RUN_1, expectSent, fillScore, freezeDay, openRun, storedScores } from './score-steps';

/**
 * Judge accounts (S-10, FR-003) through the app, the built functions and Auth: with an email, and on
 * site without one. Seeded accounts are never changed; other specs sign in with them.
 */
test.use({ timezoneId: VISUAL_TIMEZONE });
test.slow();

const OOB_CODES = 'http://127.0.0.1:9190/emulator/v1/projects/demo-erc-mission-control/oobCodes';

test.beforeEach(() => withFirestore((firestore) => seedCompetition(firestore)));

/** Accounts outlive a test, so a second project or a retry needs a new one. */
function newJudge(testInfo: TestInfo, name: string) {
  const unique = `${testInfo.project.name}.${testInfo.retry}.${Date.now()}`;
  return { name, email: `${name.toLowerCase().replace(' ', '.')}.${unique}@example.test` };
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

async function openJudges(page: Page): Promise<void> {
  await signIn(page, JUDGES.hanna.email, 'test-password-1');
  await page.getByTestId('open-judges').click();
  await expect(page.getByTestId('judge-jo.judge@example.test')).toBeVisible();
}

/** By email: an earlier project or retry left a judge of the same name. */
const card = (page: Page, { email }: { email: string }) => page.getByTestId(`judge-${email}`);

async function fillInvite(page: Page, judge: { name: string; email: string }): Promise<void> {
  await page.getByTestId('judges-invite').click();
  await page.getByTestId('judge-email').fill(judge.email);
  await page.getByTestId('judge-name').fill(judge.name);
  await page.getByTestId('judge-role').selectOption('Judge');
  await page.getByTestId('judge-tasks').getByLabel('Probing').check();
}

/** Creates access on site and returns the password on the head judge's screen. */
async function createOnSite(page: Page, judge: { name: string; email: string }): Promise<string> {
  await fillInvite(page, judge);
  await page.getByTestId('judge-access-password').check();
  await page.getByTestId('judge-save').click();
  return readPassword(page);
}

async function readPassword(page: Page): Promise<string> {
  const password = await page.getByTestId('judges-password-value').innerText();
  await page.getByTestId('judges-password-done').click();
  return password;
}

async function otherDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    timezoneId: VISUAL_TIMEZONE,
    serviceWorkers: 'block',
  });
  return context.newPage();
}

async function emailedLinks(email: string): Promise<string[]> {
  const { oobCodes } = (await (await fetch(OOB_CODES)).json()) as {
    oobCodes: { email: string; oobLink: string }[];
  };
  return oobCodes.filter((code) => code.email === email).map(({ oobLink }) => oobLink);
}

/** Opens the emailed link; in the emulator the new password is a part of it. */
async function setPassword(link: string, password: string): Promise<void> {
  const response = await fetch(`${link}&newPassword=${password}`);
  expect(response.ok).toBe(true);
}

test('an invited judge sets a password from the email and signs in', async ({
  page: hanna,
  browser,
}, testInfo) => {
  const judge = newJudge(testInfo, 'Ida Invited');
  await openJudges(hanna);
  await fillInvite(hanna, judge);
  await hanna.getByTestId('judge-save').click();
  await expect(hanna.getByTestId('judges-notice')).toContainText(`on its way to ${judge.email}`);
  await expect(card(hanna, judge)).toContainText('Judge: Probing');

  const [link] = await emailedLinks(judge.email);
  expect(new URL(link).searchParams.get('continueUrl')).toBe('http://localhost:4300/login');
  await setPassword(link, 'chosen-by-ida');

  const ida = await otherDevice(browser);
  await signIn(ida, judge.email, 'chosen-by-ida');
  await expect(ida.getByTestId('home-name')).toHaveText(judge.name);
  await expect(ida.getByTestId('home-role')).toHaveText('Judge');
  await expect(ida.getByTestId('open-judges')).toHaveCount(0);
  await ida.goto('/judges');
  await expect(ida.getByTestId('home-name')).toBeVisible();
  await ida.context().close();
});

test('a judge whose link is used up or expired gets a new one on the login page', async ({
  page,
  browser,
}, testInfo) => {
  const judge = newJudge(testInfo, 'Lena Late');
  await openJudges(page);
  await createOnSite(page, judge);

  const lena = await otherDevice(browser);
  await lena.goto('/login');
  await lena.getByTestId('login-email').fill(judge.email);
  await lena.getByTestId('login-send-link').click();
  await expect(lena.getByTestId('login-link-sent')).toContainText('on its way');

  await setPassword((await emailedLinks(judge.email))[0], 'chosen-by-lena');
  await signIn(lena, judge.email, 'chosen-by-lena');
  await expect(lena.getByTestId('home-name')).toHaveText(judge.name);
  await lena.context().close();
});

test('a reset on site ends the old access, and the score on the device survives it', async ({
  page: hanna,
  browser,
}, testInfo) => {
  const judge = newJudge(testInfo, 'Olga Onsite');
  await openJudges(hanna);
  const first = await createOnSite(hanna, judge);
  await withFirestore((firestore) =>
    firestore
      .doc(`editions/${E2E_EDITION.id}/schedule/${RUN_1}`)
      .update({ judges: [judge], judgeEmails: [judge.email] }),
  );

  const olga = await otherDevice(browser);
  await freezeDay(olga);
  await signIn(olga, judge.email, first);
  await openRun(olga);
  await fillScore(olga);

  hanna.once('dialog', (dialog) => dialog.accept());
  await card(hanna, judge).getByText('Reset access').click();
  const second = await readPassword(hanna);
  expect(second).not.toBe(first);

  // The reload asks Auth about the account, which otherwise happens within the hour.
  await olga.reload();
  await expect(olga).toHaveURL(/\/login$/);
  await expect(olga.getByTestId('login-ended')).toContainText('Scores on this device are kept');
  await signIn(olga, judge.email, first);
  await expect(olga.getByTestId('login-error')).toHaveText('Incorrect email or password.');

  await signIn(olga, judge.email, second);
  await openRun(olga);
  await expect(olga.getByTestId('score-total')).toHaveText('Total: 72 pts');
  await olga.getByTestId('score-submit').click();
  await expectSent(olga);
  expect((await storedScores()).map((score) => score['judgeEmail'])).toEqual([judge.email]);
  await olga.context().close();
});

test('a judge whose access is taken away gets no further than the login', async ({
  page: hanna,
  browser,
}, testInfo) => {
  const judge = newJudge(testInfo, 'Gus Gone');
  await openJudges(hanna);
  const password = await createOnSite(hanna, judge);

  await card(hanna, judge).getByText('Change').click();
  await hanna.getByTestId('judge-role').selectOption('No access');
  hanna.once('dialog', (dialog) => dialog.accept());
  await hanna.getByTestId('judge-save').click();
  await expect(hanna.getByTestId('judges-inactive')).toContainText(judge.email);

  const gus = await otherDevice(browser);
  await signIn(gus, judge.email, password);
  await expect(gus.getByTestId('no-access')).toBeVisible();
  await gus.context().close();
});
