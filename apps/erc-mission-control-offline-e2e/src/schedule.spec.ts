import { expect, test, type Page } from '@playwright/test';
import { JUDGES, withFirestore, writeSlot } from './schedule-fixture';

// Accounts seeded by global-setup.ts from tools/seed-judges/judges.emulator.json; the shared day
// comes from schedule-fixture.ts (seedSchedule), with times relative to when the run started.
const PASSWORD = 'test-password-1';

/**
 * A fixed-offset zone where it is about midday right now, so the fixture's runs (a few hours
 * either side of now) always fall on the browser's "today", whenever CI runs. `Etc/GMT-2` is UTC+2.
 */
function middayTimezone(): string {
  const offset = 12 - new Date().getUTCHours();
  return offset === 0 ? 'Etc/UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

test.use({ timezoneId: middayTimezone() });

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL((url) => url.pathname === '/');
}

test.describe('next team and day schedule', () => {
  test('a judge sees their next team with a countdown, and the whole day with its judges', async ({
    page,
  }) => {
    await signIn(page, JUDGES.jo.email);

    const next = page.getByTestId('next-team');
    // Seeded 45 minutes ahead by global-setup; a slow run eats a few minutes before this test.
    await expect(next.getByTestId('next-team-countdown')).toHaveText(/Starts in 4[0-5] min/);
    await expect(next.getByTestId('next-team-name')).toHaveText('Rover Team Alpha');
    await expect(next.getByTestId('next-team-origin')).toHaveText('Poland, Wrocław');
    await expect(next.getByTestId('next-team-task')).toHaveText('Probing');
    await expect(next.getByTestId('next-team-other-judge')).toHaveText('Gina Google');

    const slots = page.getByTestId('schedule-slot');
    const teams = slots.getByTestId('schedule-slot-team');
    await expect(teams.filter({ hasText: 'Dust Devils' })).toHaveCount(1);
    await expect(teams.filter({ hasText: 'Rover Team Alpha' })).toHaveCount(1);
    await expect(teams.filter({ hasText: 'Red Planet Robotics' })).toHaveCount(1);

    const own = slots.filter({ hasText: 'Rover Team Alpha' });
    await expect(own.getByTestId('schedule-slot-judges')).toHaveText('You and Gina Google');
    await expect(own).toHaveClass(/today__slot--mine/);
    const others = slots.filter({ hasText: 'Red Planet Robotics' });
    await expect(others.getByTestId('schedule-slot-judges')).toHaveText(
      'Hanna Head and Gina Google',
    );
    await expect(slots.filter({ hasText: 'Dust Devils' })).toHaveClass(/today__slot--ended/);
  });

  test('a slipped run updates the countdown without a reload', async ({ page }, testInfo) => {
    // Rewrites one shared document; running it in one project keeps the projects independent.
    // Tom Taskmain and Gina Google are nobody else's "next team" in this file.
    test.skip(testInfo.project.name !== 'chromium', 'writes shared emulator data');

    await withFirestore((firestore) =>
      writeSlot(firestore, 'e2e-tom', {
        startsInMinutes: 90,
        durationMinutes: 30,
        taskName: 'Maintenance',
        teamName: 'Olympus Mons Crew',
        teamOrigin: 'India, Bengaluru',
        judges: [JUDGES.tom, JUDGES.gina],
      }),
    );
    await signIn(page, JUDGES.tom.email);
    // Exact minutes: the view re-reads the clock on every snapshot, so neither value depends on
    // when the 15 s tick last ran.
    const countdown = page.getByTestId('next-team-countdown');
    await expect(countdown).toHaveText(/Starts in 1 h 30 min/);
    await expect(page.getByTestId('next-team-other-judge')).toHaveText('Gina Google');

    await withFirestore((firestore) =>
      writeSlot(firestore, 'e2e-tom', {
        startsInMinutes: 20,
        durationMinutes: 30,
        taskName: 'Maintenance',
        teamName: 'Olympus Mons Crew',
        teamOrigin: 'India, Bengaluru',
        judges: [JUDGES.tom, JUDGES.gina],
      }),
    );

    await expect(countdown).toHaveText(/Starts in 20 min/);
    await expect(page.getByTestId('next-team-name')).toHaveText('Olympus Mons Crew');
  });

  test('the head judge sees the day too, with their own run as next', async ({ page }) => {
    await signIn(page, JUDGES.hanna.email);

    await expect(page.getByTestId('next-team-name')).toHaveText('Red Planet Robotics');
    await expect(page.getByTestId('next-team-other-judge')).toHaveText('Gina Google');
    await expect(
      page.getByTestId('schedule-slot').filter({ hasText: 'Rover Team Alpha' }),
    ).toContainText('Jo Judge and Gina Google');
  });
});
