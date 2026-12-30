import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

const isCI = !!process.env['CI'];
/** These replace the current edition every other spec reads, so they run last, one at a time. */
const IMPORT_SPEC = /competition-import\.spec\.ts/;
const EDIT_SPEC = /competition-edit\.spec\.ts/;
const SCORE_SPEC =
  /(scoring|science|navigation|two-judges|qualification|judges|cold-start)\.spec\.ts/;

/**
 * Emulator e2e (offline sync + sign-in): runs the emulator build of the app (port 4300)
 * against dedicated Firestore (port 8180), Auth (port 9190) and Functions (port 5190, the bundle in
 * dist/apps/functions) emulators (firebase.e2e.json),
 * so it can run in parallel with the rules suite (8080) and the default e2e project (4200).
 * `globalSetup` runs after the web servers are up and seeds the judge accounts.
 *
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  retries: isCI ? 2 : 0,
  globalSetup: './src/global-setup.ts',
  use: {
    baseURL: 'http://localhost:4300',
    trace: 'on-first-retry',
    // The outages use page.route, which can't see requests that a service worker answers.
    serviceWorkers: 'block',
  },
  webServer: [
    {
      // Built here, not by `dependsOn`: that lets Nx start the default e2e first, and this suite, which
      // runs alone, then waits forever for its dev server to stop.
      command:
        'npx nx build functions && npx firebase emulators:start --only firestore,auth,functions --project demo-erc-mission-control --config firebase.e2e.json',
      url: 'http://127.0.0.1:8180',
      reuseExistingServer: !isCI,
      cwd: workspaceRoot,
      timeout: 120_000,
      // The CLI runs the emulator JVM in its own process group; a SIGKILL (Playwright's
      // default) would orphan it on 8180/9190. SIGINT lets the CLI stop the emulator first.
      gracefulShutdown: { signal: 'SIGINT', timeout: 15_000 },
    },
    {
      // Not `nx run erc-mission-control:serve-static:emulator`: @nx/playwright would infer a
      // dependency on `serve-static` without the `:emulator` configuration (production build
      // on port 4200). In this form Playwright starts the emulator build itself.
      command: 'npx nx serve-static erc-mission-control --configuration=emulator',
      url: 'http://localhost:4300',
      reuseExistingServer: !isCI,
      cwd: workspaceRoot,
      timeout: 180_000,
    },
  ],
  projects: [
    {
      name: 'chromium',
      testIgnore: [IMPORT_SPEC, EDIT_SPEC, SCORE_SPEC],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-webkit',
      testIgnore: [IMPORT_SPEC, EDIT_SPEC, SCORE_SPEC],
      use: { ...devices['iPhone 13'] },
    },
    {
      name: 'import-chromium',
      testMatch: IMPORT_SPEC,
      dependencies: ['chromium', 'mobile-webkit'],
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'import-mobile-webkit',
      testMatch: IMPORT_SPEC,
      dependencies: ['import-chromium'],
      fullyParallel: false,
      use: { ...devices['iPhone 13'] },
    },
    {
      name: 'edit-chromium',
      testMatch: EDIT_SPEC,
      dependencies: ['import-mobile-webkit'],
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'edit-mobile-webkit',
      testMatch: EDIT_SPEC,
      dependencies: ['edit-chromium'],
      fullyParallel: false,
      use: { ...devices['iPhone 13'] },
    },
    {
      name: 'score-chromium',
      testMatch: SCORE_SPEC,
      dependencies: ['edit-mobile-webkit'],
      fullyParallel: false,
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'score-mobile-webkit',
      testMatch: SCORE_SPEC,
      dependencies: ['score-chromium'],
      fullyParallel: false,
      workers: 1,
      use: { ...devices['iPhone 13'] },
    },
  ],
});
