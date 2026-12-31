import { expect, test, type Frame, type Page } from '@playwright/test';

// Accounts seeded by global-setup.ts from tools/seed-judges/judges.emulator.json.
const PASSWORD = 'test-password-1';
const HEAD_JUDGE = { email: 'hanna.head@example.test', name: 'Hanna Head', label: 'Head judge' };
const TASK_MAIN_JUDGE = {
  email: 'tom.taskmain@example.test',
  name: 'Tom Taskmain',
  label: 'Task main judge',
};
const JUDGE = { email: 'jo.judge@example.test', name: 'Jo Judge', label: 'Judge' };
const NO_ROLE = { email: 'nora.norole@example.test' };
// Seeded without a password: signs in with Google only.
const GOOGLE_JUDGE = { email: 'gina.google@example.test', name: 'Gina Google', label: 'Judge' };

// Emulator origins from environment.emulator.ts / firebase.e2e.json.
const AUTH_EMULATOR_ROUTE = 'http://127.0.0.1:9190/**';
const FIRESTORE_EMULATOR_ROUTE = 'http://127.0.0.1:8180/**';

async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

/** Attempts at opening the Google popup before giving up on the emulator's relay iframe. */
const GOOGLE_POPUP_ATTEMPTS = 3;
const RELAY_READY_TIMEOUT_MS = 5_000;

/**
 * Signs in through the Auth emulator's fake Google popup. Seeded (admin-created) users are
 * never listed there for their first Google sign-in, so the account is always added by email.
 * The emulator copies the popup's profile name over the seeded displayName on linking, so the
 * name is filled in as a real Google profile would supply it.
 */
async function signInWithGoogle(page: Page, email: string, displayName?: string): Promise<void> {
  const popup = await openGooglePopup(page);
  // The popup's handlers attach only after its scripts (Material JS from unpkg) load; a click
  // before that is lost.
  await popup.waitForLoadState('load');

  await popup.locator('#add-account-button').click();
  await popup.locator('#email-input').fill(email);
  if (displayName) {
    await popup.locator('#display-name-input').fill(displayName);
  }
  await popup.locator('#sign-in').click();
}

/**
 * Opens the Google popup from /login once the emulator's hidden relay iframe is connected.
 * The popup hands its result to that iframe, which first loads gapi from apis.google.com; on
 * chromium it occasionally never finishes loading (document stuck in `loading`), and a result
 * sent to it is lost. On webkit the popup itself waits for it, for up to 30 s. That page is
 * abandoned and the flow starts over on a fresh /login.
 */
async function openGooglePopup(page: Page): Promise<Page> {
  for (let attempt = 1; ; attempt++) {
    await page.goto('/login');
    const popupOpened = page
      .waitForEvent('popup', { timeout: RELAY_READY_TIMEOUT_MS })
      .catch(() => null);
    await page.getByTestId('login-google').click();
    const popup = await popupOpened;
    if (popup && (await authRelayReady(page))) {
      return popup;
    }
    await popup?.close();
    if (attempt === GOOGLE_POPUP_ATTEMPTS) {
      throw new Error(`Auth emulator relay iframe not ready after ${attempt} attempts`);
    }
  }
}

async function authRelayReady(page: Page): Promise<boolean> {
  try {
    let relay: Frame | undefined;
    await expect
      .poll(() => (relay = page.frames().find((f) => f.url().includes('/emulator/auth/iframe'))), {
        timeout: RELAY_READY_TIMEOUT_MS,
      })
      .toBeDefined();
    await relay!.waitForFunction(
      () => (window as unknown as { parentContainer?: unknown }).parentContainer != null,
      undefined,
      { timeout: RELAY_READY_TIMEOUT_MS },
    );
    return true;
  } catch {
    return false;
  }
}

async function expectHome(page: Page, name: string, label: string): Promise<void> {
  await expect(page).toHaveURL((url) => url.pathname === '/');
  await expect(page.getByTestId('home-name')).toHaveText(name);
  await expect(page.getByTestId('home-role')).toHaveText(label);
}

/** Records every main-frame URL the page commits to, including client-side route changes. */
function recordNavigations(page: Page): string[] {
  const urls: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      urls.push(frame.url());
    }
  });
  return urls;
}

function loginNavigations(urls: readonly string[]): string[] {
  return urls.filter((url) => new URL(url).pathname.startsWith('/login'));
}

test.describe('sign-in (judge accounts)', () => {
  test('a signed-out visit to / goes to /login', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-email')).toBeVisible();
  });

  test('a wrong password shows an error and stays on /login', async ({ page }) => {
    await signIn(page, HEAD_JUDGE.email, 'not-the-password');

    await expect(page.getByTestId('login-error')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  for (const account of [HEAD_JUDGE, TASK_MAIN_JUDGE, JUDGE]) {
    test(`${account.label} signs in and sees their name and role`, async ({ page }) => {
      await signIn(page, account.email);

      await expectHome(page, account.name, account.label);
    });
  }

  test('a user without a role lands on /no-access and cannot reach /', async ({ page }) => {
    await signIn(page, NO_ROLE.email);
    await expect(page).toHaveURL(/\/no-access$/);
    await expect(page.getByTestId('no-access')).toBeVisible();

    await page.goto('/');

    await expect(page).toHaveURL(/\/no-access$/);
    await expect(page.getByTestId('no-access')).toBeVisible();
  });

  test('a seeded Google judge signs in with Google and sees their name and role', async ({
    page,
  }) => {
    await signInWithGoogle(page, GOOGLE_JUDGE.email, GOOGLE_JUDGE.name);

    await expectHome(page, GOOGLE_JUDGE.name, GOOGLE_JUDGE.label);
  });

  test('an unseeded Google account lands on /no-access', async ({ page }, testInfo) => {
    // The emulator ignores disabled sign-up and creates this user, so this checks the
    // fail-closed path: no role claim, no app. Unique per project and run.
    const email = `uninvited.${testInfo.project.name}.${Date.now()}@example.test`;

    await signInWithGoogle(page, email);

    await expect(page).toHaveURL(/\/no-access$/);
    await expect(page.getByTestId('no-access')).toBeVisible();
  });

  test('a reload keeps the judge on home without a login flash', async ({ page }) => {
    await signIn(page, HEAD_JUDGE.email);
    await expectHome(page, HEAD_JUDGE.name, HEAD_JUDGE.label);
    const navigations = recordNavigations(page);

    await page.reload();

    await expectHome(page, HEAD_JUDGE.name, HEAD_JUDGE.label);
    expect(navigations.length).toBeGreaterThan(0);
    expect(loginNavigations(navigations)).toEqual([]);
  });

  test('a reload with the emulators unreachable restores the session and role', async ({
    page,
  }) => {
    await signIn(page, JUDGE.email);
    await expectHome(page, JUDGE.name, JUDGE.label);
    const navigations = recordNavigations(page);

    // Outage: abort only the emulator traffic, so the static app server still serves the reload.
    await page.route(AUTH_EMULATOR_ROUTE, (route) => route.abort());
    await page.route(FIRESTORE_EMULATOR_ROUTE, (route) => route.abort());

    await page.reload();

    await expectHome(page, JUDGE.name, JUDGE.label);
    expect(navigations.length).toBeGreaterThan(0);
    expect(loginNavigations(navigations)).toEqual([]);
  });

  test('signing out after confirming goes to /login and stays there on reload', async ({
    page,
  }) => {
    await signIn(page, TASK_MAIN_JUDGE.email);
    await expectHome(page, TASK_MAIN_JUDGE.name, TASK_MAIN_JUDGE.label);

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByTestId('sign-out').click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-email')).toBeVisible();

    await page.reload();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId('login-email')).toBeVisible();
  });
});
