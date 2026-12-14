import { expect, test, type Page } from '@playwright/test';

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

// Emulator origins from environment.emulator.ts / firebase.e2e.json.
const AUTH_EMULATOR_ROUTE = 'http://127.0.0.1:9190/**';
const FIRESTORE_EMULATOR_ROUTE = 'http://127.0.0.1:8180/**';

async function signIn(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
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
