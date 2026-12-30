import { execFileSync } from 'node:child_process';
import { workspaceRoot } from '@nx/devkit';
import { seedSchedule } from './schedule-fixture';

// Must match firebase.e2e.json and environment.emulator.ts.
const AUTH_EMULATOR_HOST = '127.0.0.1:9190';
const AUTH_EMULATOR_ORIGIN = `http://${AUTH_EMULATOR_HOST}`;
const PROJECT_ID = 'demo-erc-mission-control';
const ACCOUNTS_URL = `${AUTH_EMULATOR_ORIGIN}/emulator/v1/projects/${PROJECT_ID}/accounts`;
/** Answers once the emulator has loaded the bundle from dist/apps/functions. */
const HEALTH_URL = `http://127.0.0.1:5190/${PROJECT_ID}/europe-central2/health`;
const SEED_FILE = 'tools/seed-judges/judges.emulator.json';

const READY_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 500;

/**
 * Runs after Playwright's `webServer` entries are up: waits for the Auth and Functions emulators, wipes its
 * accounts and seeds the judges from `judges.emulator.json`, then replaces the schedule with the
 * day from `schedule-fixture.ts`, so every run starts from the same known accounts and runs.
 */
export default async function globalSetup(): Promise<void> {
  await waitForAuthEmulator();
  await waitFor(HEALTH_URL, 'Functions emulator', '--only firestore,auth,functions');
  await clearAccounts();
  seedJudges();
  await seedSchedule();
}

function waitForAuthEmulator(): Promise<void> {
  return waitFor(`${AUTH_EMULATOR_ORIGIN}/`, 'Auth emulator', '--only firestore,auth,functions');
}

async function waitFor(url: string, name: string, flags: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(
    `${name} not reachable at ${url} after ${READY_TIMEOUT_MS} ms ` +
      `(an already-running emulator must be started with ${flags}). Last error: ${String(lastError)}`,
  );
}

async function clearAccounts(): Promise<void> {
  const response = await fetch(ACCOUNTS_URL, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer owner' },
  });
  if (!response.ok) {
    throw new Error(`Clearing Auth emulator accounts failed: HTTP ${response.status}`);
  }
}

function seedJudges(): void {
  execFileSync(
    process.execPath,
    [
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
      'tools/seed-judges/seed-judges.ts',
      '--emulator',
      '--file',
      SEED_FILE,
    ],
    {
      cwd: workspaceRoot,
      env: { ...process.env, FIREBASE_AUTH_EMULATOR_HOST: AUTH_EMULATOR_HOST },
      stdio: 'inherit',
    },
  );
}
