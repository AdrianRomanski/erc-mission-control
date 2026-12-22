import { expect, test, type Page } from '@playwright/test';

/**
 * Screenshot gate for the design-system contract (context/changes/ui-tokens-auth-views/states.md):
 * the kitchen sink, with the hover and focus-visible states it can't show statically, and the
 * real login view. Baselines live in visual.spec.ts-snapshots/, one per project and platform.
 * These pages have no dates, avatars or counters, so nothing is masked.
 *
 * `threshold` is the per-pixel colour tolerance (Playwright's default 0.2). At 0.2, swapping
 * --color-primary from indigo #1a237e to green #1b5e20 still passed: two dark colours of similar
 * brightness count as the same pixel. 0.05 catches a token swap; maxDiffPixels absorbs
 * anti-aliasing noise.
 */
const SCREENSHOT = { maxDiffPixels: 100, threshold: 0.05 } as const;

/**
 * Opens a page and waits until the startup loader is gone: both the static copy in index.html
 * and the `<app-loader>` overlay carry `.app-loader--boot`. The kitchen sink's own example
 * loader (`ks-loader`) doesn't, so it stays in the picture.
 */
async function open(page: Page, path: string, anchorTestId: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('.app-loader--boot')).toHaveCount(0);
  await expect(page.getByTestId(anchorTestId)).toBeVisible();
  // Text must be in the bundled Noto Sans, never a system fallback: system fonts differ between
  // this machine and the CI runner, which is what broke the first baselines.
  const notoLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(
      (face) => face.family.replace(/["']/g, '') === 'Noto Sans' && face.status === 'loaded',
    );
  });
  expect(notoLoaded).toBe(true);
}

test.describe('visual gate', () => {
  test('kitchen sink', async ({ page }) => {
    await open(page, '/__kitchen-sink', 'ks-legend');

    await expect(page).toHaveScreenshot('kitchen-sink.png', { ...SCREENSHOT, fullPage: true });
  });

  test('kitchen sink: primary button on hover', async ({ page }) => {
    await open(page, '/__kitchen-sink', 'ks-buttons');
    const button = page.getByTestId('ks-button-primary');

    await button.hover();

    await expect(button).toHaveScreenshot('ks-button-primary-hover.png', SCREENSHOT);
  });

  test('kitchen sink: first button focused by keyboard', async ({ page }) => {
    await open(page, '/__kitchen-sink', 'ks-buttons');

    // The legend has nothing focusable, so the first Tab lands on the first button.
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('ks-button-primary')).toBeFocused();

    // The focus ring sits outside the button's box, which an element screenshot would clip;
    // the whole buttons row keeps it in the picture.
    await expect(page.getByTestId('ks-buttons')).toHaveScreenshot(
      'ks-button-primary-focus.png',
      SCREENSHOT,
    );
  });

  test('login', async ({ page }) => {
    await open(page, '/login', 'login-email');

    await expect(page).toHaveScreenshot('login.png', { ...SCREENSHOT, fullPage: true });
  });

  test('login: empty submit shows the field errors', async ({ page }) => {
    await open(page, '/login', 'login-email');

    await page.getByTestId('login-submit').click();
    await expect(page.locator('#login-email-hint')).toBeVisible();
    await expect(page.locator('#login-password-hint')).toBeVisible();
    // Move the pointer off the submit button, so its hover state isn't in the picture.
    await page.mouse.move(0, 0);

    await expect(page).toHaveScreenshot('login-errors.png', { ...SCREENSHOT, fullPage: true });
  });
});
