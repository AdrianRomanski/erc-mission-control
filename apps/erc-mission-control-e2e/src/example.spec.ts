import { test, expect } from '@playwright/test';

test('signed-out visitor lands on the login screen', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('login-email')).toBeVisible();
});
