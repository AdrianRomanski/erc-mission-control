import { test, expect } from '@playwright/test';

test('has title', async ({ page }) => {
  await page.goto('/');

  // Expect the app shell to render.
  await expect(page).toHaveTitle('erc-mission-control');
  await expect(page.locator('app-root router-outlet')).toBeAttached();
});
