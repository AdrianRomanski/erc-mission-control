import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

const isCI = !!process.env['CI'];

/**
 * Emulator e2e (offline sync + sign-in): runs the emulator build of the app (port 4300)
 * against dedicated Firestore (port 8180) and Auth (port 9190) emulators (firebase.e2e.json),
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
  },
  webServer: [
    {
      command:
        'npx firebase emulators:start --only firestore,auth --project demo-erc-mission-control --config firebase.e2e.json',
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
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-webkit',
      use: { ...devices['iPhone 13'] },
    },
  ],
});
