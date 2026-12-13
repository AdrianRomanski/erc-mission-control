import { expect, test, type APIRequestContext } from '@playwright/test';

const EMULATOR_ORIGIN = 'http://127.0.0.1:8180';
const EMULATOR_ROUTE = `${EMULATOR_ORIGIN}/**`;
const PROBE_DOCS_URL = `${EMULATOR_ORIGIN}/v1/projects/demo-erc-mission-control/databases/(default)/documents/syncProbe`;

function uniqueProbeId(projectName: string): string {
  return `probe-${projectName}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Reads the probe doc straight from the emulator; `Bearer owner` bypasses security rules. */
async function probeDocStatus(request: APIRequestContext, id: string): Promise<number> {
  const response = await request.get(`${PROBE_DOCS_URL}/${id}`, {
    headers: { Authorization: 'Bearer owner' },
  });
  return response.status();
}

test.describe('offline sync (no lost scores)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/__sync-probe');
    await expect(page.getByTestId('probe-write')).toBeVisible();
  });

  test('a write made during an outage survives a reload and syncs on reconnect', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueProbeId(testInfo.project.name);
    const row = page.getByTestId(`probe-row-${id}`);

    // Outage: abort only the emulator traffic, so the static app server still serves the reload.
    await page.route(EMULATOR_ROUTE, (route) => route.abort());

    await page.getByTestId('probe-id').fill(id);
    await page.getByTestId('probe-write').click();
    await expect(row).toHaveAttribute('data-state', 'pending');

    await page.reload();
    await expect(row).toHaveAttribute('data-state', 'pending');

    expect(await probeDocStatus(request, id)).toBe(404);

    await page.unroute(EMULATOR_ROUTE);

    await expect(row).toHaveAttribute('data-state', 'synced', { timeout: 30_000 });
    expect(await probeDocStatus(request, id)).toBe(200);
  });

  test('a write made while online goes straight to synced (harness control)', async ({
    page,
    request,
  }, testInfo) => {
    const id = uniqueProbeId(testInfo.project.name);

    await page.getByTestId('probe-id').fill(id);
    await page.getByTestId('probe-write').click();

    await expect(page.getByTestId(`probe-row-${id}`)).toHaveAttribute('data-state', 'synced');
    expect(await probeDocStatus(request, id)).toBe(200);
  });
});
