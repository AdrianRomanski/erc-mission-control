# Offline Sync and Access-Rules Test Harness Implementation Plan

## Overview

Roadmap item **F-01** (`offline-sync-test-harness`). Add an emulator-backed test path to the CI gate. It proves two things before any feature code depends on them:

1. Firestore security rules behave as intended. Today that means the deny-all baseline; S-01 and later slices add role and ownership rules and extend the same suite.
2. A write made while Firestore is unreachable survives a page reload and syncs once the connection returns. This is the PRD guardrail "No lost scores".

This unlocks S-02 (`probing-run-scoring`), the north star, by giving it a ready verification path. It also gives S-01 (`judge-sign-in`) a place for its rules tests.

## Current State Analysis

- **No Firebase client code.** `package.json` has only `firebase-tools@^15` (dev); there is no `firebase` SDK and no `@firebase/rules-unit-testing`. `apps/erc-mission-control/src/app/app.routes.ts:3` is an empty route table, and `app.config.ts:5-10` registers only router and error-listener providers.
- **Rules are deny-all.** `firestore.rules` matches `/{document=**}` with `allow read, write: if false`.
- **The emulator is configured but cannot run locally.** `firebase.json` defines the Firestore emulator on port 8080 and the UI, with `singleProjectMode`. Java is **not installed** on the dev machine, and the Firestore emulator needs Java 21+.
- **The CI gate** (`.github/workflows/ci.yml`) runs `npx nx run-many -t lint test build e2e` on Node 24 after `npx playwright install --with-deps`. No Java setup step, no emulator.
- **The e2e project** `apps/erc-mission-control-e2e` uses an inferred `e2e` target from `playwright.config.mts`. In CI its webServer is `serve-static` (production build on port 4200), and it runs Chromium, Firefox and WebKit.
- **Nx inference:** the `@nx/playwright/plugin` infers `e2e` from any `**/playwright.config.{js,ts,cjs,cts,mjs,mts}`. `@nx/oxlint` infers `lint` for every project. Any project with a `test` target or an inferred `e2e` target joins the existing CI `run-many` automatically.
- **Versions:** `firebase@13.5.0` is current; `@firebase/rules-unit-testing@6.0.0` has peer `firebase ^13`.

## Desired End State

- `npx nx test firestore-rules-tests` starts the Firestore emulator for the `demo-erc-mission-control` project and runs a Vitest suite. The suite proves the production `firestore.rules` denies reads and writes for signed-out and signed-in users, including the `syncProbe` collection.
- `npx nx e2e erc-mission-control-offline-e2e` starts a Firestore emulator on separate ports with test-only rules, serves the app's `emulator` build, and passes the offline-sync scenario in Chromium (desktop) and WebKit (iPhone profile).
- `npx nx run-many -t lint test build e2e` (the CI gate) runs both new suites alongside the existing ones, without port or output-folder collisions. CI installs Java 21 first.
- The production build has no probe page, and its Firestore provider is not active.
- AGENTS.md documents the Java 21 prerequisite and the new commands.

### Key Discoveries:

- `firebase.json:12-19` already declares the emulator block. The rules suite reuses it; the e2e suite gets its own config with different ports so both can run in parallel under `run-many`.
- `apps/erc-mission-control/project.json:62-72` has `serve-static` on port 4200 serving `dist/apps/erc-mission-control/browser`. A parallel emulator build writing to the same folder would corrupt the main e2e run, so the emulator configuration needs its own `outputPath` and port.
- `apps/erc-mission-control-e2e/playwright.config.mts` shows the established pattern (`nxE2EPreset`, `getReadyUrl`, `webServer`), which the new e2e project mirrors.
- `context/foundation/tech-stack.md` §Backend & data layer: Firestore with `persistentLocalCache` is the offline mechanism; "all Firestore access goes through one data-access library"; use the modular `firebase` SDK, not AngularFire (AGENTS.md Hard Rules).

## What We're NOT Doing

- **Cold-start offline:** opening the app with no network at all needs an app-shell cache (service worker / PWA). Not in F-01. The scenario covered here is a judge whose page is open or gets reloaded while Firestore is unreachable. Noted as a gap for S-02 planning.
- **No real role or ownership rules:** those arrive with S-01 (`judge-sign-in`) as tests in this suite.
- **No Firebase Auth emulator:** rules tests use `@firebase/rules-unit-testing` auth contexts, which need no Auth emulator.
- **No production Firebase web config:** the production build doesn't initialize Firebase yet; S-01 adds the real config.
- **No sync-status UI for judges:** the probe page shows pending/synced for testing only. The judge-facing indicator is part of S-02.
- **No Firefox or desktop Safari** in the offline suite: Chromium plus mobile WebKit cover the phone engines judges use.
- **No changes to the existing `erc-mission-control-e2e` project.**
- **No CI auto-deploy** (parked in the roadmap).

## Implementation Approach

Three small, independently verifiable phases:

1. **Rules suite first.** It is the cheapest way to prove the emulator toolchain (Java, `emulators:exec`, Vitest in Node) works locally and in CI.
2. **Offline-capable Firestore client.** This is the minimal contract S-02 will consume: Firestore with a persistent cache, plus an emulator switch, in one data-access library. A probe page, present only in an `emulator` build, gives the browser test something real to drive.
3. **Offline e2e project.** It boots the emulator (test-only rules, `demo-` project) and the emulator build, then simulates loss of the Firestore backend by aborting its requests. Aborting requests instead of using `setOffline` keeps the app shell loadable on reload.

Using a `demo-` project ID in every test config ensures the emulator never touches the real `erc-mission-control` project, and test-only rules can never be deployed.

## Critical Implementation Details

- **Simulating the outage:** use Playwright request routing to abort requests to the e2e emulator host and port, not `context.setOffline(true)`. Offline mode also blocks the static server, so the reload step would fail. The abort route must be registered before the write and kept through the reload, then removed with `page.unroute` to restore connectivity.
- **Proving the sync on the server:** assert that the doc exists through the emulator REST API (`GET http://127.0.0.1:<e2e-port>/v1/projects/demo-erc-mission-control/databases/(default)/documents/syncProbe/<id>`) with header `Authorization: Bearer owner`, which bypasses rules. Don't rely only on the UI: the UI shows "synced" based on the SDK's `hasPendingWrites` metadata, and the REST check is the independent proof.
- **Pending state must come from snapshot metadata:** the probe page listens with `includeMetadataChanges: true` and derives "pending" from `metadata.hasPendingWrites`. That is the same signal S-02's sync indicator will use.
- **Ports and outputs under `run-many`:** rules suite emulator 8080 (existing `firebase.json`); e2e emulator 8180 with emulator UI disabled; emulator app build output `dist/apps/erc-mission-control-emulator`, served on port 4300.

## Phase 1: Rules test suite on the emulator

### Overview

Prove the emulator toolchain end to end with a deny-all baseline suite, wired into the CI gate.

### Changes Required:

#### 1. Java prerequisite (manual, dev machine)

**File**: — (developer environment)

**Intent**: The Firestore emulator needs a JRE. The developer installs JDK/JRE 21 once.

**Contract**: `java -version` reports 21 or newer (e.g. `sudo apt install openjdk-21-jre-headless`).

#### 2. Dependencies

**File**: `package.json`, `package-lock.json`

**Intent**: Add the rules-testing library and the SDK it depends on.

**Contract**: devDependency `@firebase/rules-unit-testing@^6`; dependency `firebase@^13` (also needed by Phase 2's client). Install with npm.

#### 3. Rules test project

**File**: `apps/firestore-rules-tests/project.json`, `apps/firestore-rules-tests/vitest.config.mts`, `apps/firestore-rules-tests/tsconfig.json`

**Intent**: A test-only Nx project whose `test` target runs the suite inside a short-lived emulator, so `run-many -t test` picks it up.

**Contract**:
- Project name `firestore-rules-tests`, `projectType: "application"`, `tags: ["type:test"]`.
- `test` target: `nx:run-commands`. It runs `npx firebase emulators:exec --only firestore --project demo-erc-mission-control "npx vitest run --config apps/firestore-rules-tests/vitest.config.mts"` from the workspace root.
- The target's `inputs` include `{projectRoot}/**/*` and `{workspaceRoot}/firestore.rules`, so a rules change busts the Nx cache.
- Vitest runs in `node` environment and includes `src/**/*.spec.ts`.
- `tsconfig.json` copies the strict flags from `apps/erc-mission-control/tsconfig.json` (AGENTS.md: strictness is per project).

#### 4. Deny-all baseline suite

**File**: `apps/firestore-rules-tests/src/deny-all.spec.ts`

**Intent**: Lock the current security posture so any rule loosening is a visible, deliberate test change.

**Contract**:
- `initializeTestEnvironment` with `projectId: 'demo-erc-mission-control'` and rules read from `firestore.rules`. Emulator host and port come from `FIRESTORE_EMULATOR_HOST`, which `emulators:exec` sets.
- `clearFirestore()` runs between tests.
- The suite asserts `assertFails` for:
  - Signed-out read and write on an arbitrary collection.
  - Signed-in read and write (`authenticatedContext('judge-1')`) on an arbitrary collection.
  - Signed-out and signed-in write on `syncProbe/{id}`, the collection only the e2e test rules open.
- A seeded doc (via `withSecurityRulesDisabled`) is still unreadable by a signed-in user.

#### 5. CI

**File**: `.github/workflows/ci.yml`

**Intent**: Make Java available before the gate runs.

**Contract**: An `actions/setup-java@v5` step with `distribution: temurin` and `java-version: '21'`, placed before `npm ci`. The `run-many` line is unchanged.

#### 6. Agent docs

**File**: `AGENTS.md`

**Intent**: Document the new prerequisite and commands so future agents don't rediscover them.

**Contract**:
- Under Build/Test: `npx nx test firestore-rules-tests`, with a note that it needs Java 21+.
- Under Testing Guidelines: new security rules ship with tests in `apps/firestore-rules-tests/src/`.

### Success Criteria:

#### Automated Verification:

- Rules suite passes on the emulator: `npx nx test firestore-rules-tests`
- Existing gate still passes: `npx nx run-many -t lint test build`
- Lint passes for the new project: `npx nx lint firestore-rules-tests`

#### Manual Verification:

- `java -version` on the dev machine reports 21 or newer
- Temporarily changing `firestore.rules` to `allow read: if true` makes the suite fail, then the change is reverted

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before Phase 2.

---

## Phase 2: Offline-capable Firestore client and sync probe page

### Overview

Introduce the minimal Firestore client contract that S-02 will consume, and a probe page, only in an `emulator` build, that exercises it.

### Changes Required:

#### 1. Data-access library

**File**: `libs/data-access/` (generated with `@nx/angular:library`, Vitest unit runner), mainly `libs/data-access/src/lib/firestore.ts` and `libs/data-access/src/index.ts`

**Intent**: The single home for Firestore access (tech-stack guardrail). It starts with one provider that initializes Firestore with the persistent offline cache and, when configured, connects to an emulator.

**Contract**:
- Import path `@erc-mission-control/data-access`.
- Exports an injection token `FIRESTORE` (type `Firestore`) and `provideFirestoreClient(config: FirestoreClientConfig)`.
- `FirestoreClientConfig = { firebase: FirebaseOptions; emulator?: { host: string; port: number } }`.
- Firestore is created lazily, through a factory on the token, with `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`. When `emulator` is set, `connectFirestoreEmulator` is called immediately after initialization.
- The tsconfig copies the app's strict flags.

#### 2. Environments and `emulator` build configuration

**File**: `apps/erc-mission-control/src/environments/environment.ts`, `apps/erc-mission-control/src/environments/environment.emulator.ts`, `apps/erc-mission-control/project.json`

**Intent**: Let one build carry the emulator wiring and the probe page while the production build carries neither.

**Contract**:
- `environment.ts` (default and production): `{ syncProbe: false, firestore: null }`.
- `environment.emulator.ts`: `{ syncProbe: true, firestore: { firebase: { projectId: 'demo-erc-mission-control', apiKey: 'demo-key', appId: 'demo-app' }, emulator: { host: '127.0.0.1', port: 8180 } } }`.
- In `project.json`:
  - `build.configurations.emulator`: `fileReplacements` swapping the environment file, `outputPath: dist/apps/erc-mission-control-emulator`, development-style optimization off.
  - `serve-static.configurations.emulator`: `buildTarget: erc-mission-control:build:emulator`, `staticFilePath: dist/apps/erc-mission-control-emulator/browser`, `port: 4300`.

#### 3. App wiring and probe route

**File**: `apps/erc-mission-control/src/app/app.config.ts`, `apps/erc-mission-control/src/app/app.routes.ts`

**Intent**: Register the Firestore provider and the probe route only when the environment enables them, so production code paths are unchanged.

**Contract**:
- `appConfig` spreads `provideFirestoreClient(environment.firestore)` only when `environment.firestore` is non-null.
- `appRoutes` adds `{ path: '__sync-probe', loadComponent: … }` only when `environment.syncProbe` is true. The lazy chunk and its route are absent from the production build.

#### 4. Sync probe page

**File**: `apps/erc-mission-control/src/app/sync-probe/sync-probe.ts`, `sync-probe.html`, `sync-probe.spec.ts`

**Intent**: A minimal test-only page that writes probe docs through the real offline cache and shows each doc's sync state, for Playwright to drive.

**Contract**:
- Standalone component `SyncProbe`, selector `app-sync-probe`, new file convention (no `.component` suffix).
- Input `data-testid="probe-id"` and button `data-testid="probe-write"`. The button calls `setDoc(doc(firestore, 'syncProbe', id), { writtenAt: <client timestamp> })` without awaiting server acknowledgement, because the write must not block while offline.
- A list renders one `data-testid="probe-row-<id>"` per doc in `syncProbe`, with a `data-state` attribute of `pending` or `synced`. The list comes from `onSnapshot(collection(...), { includeMetadataChanges: true })`, with `pending = docSnap.metadata.hasPendingWrites`.
- The listener is unsubscribed on destroy.
- The spec (TestBed, pattern from `app.spec.ts`) checks that the component renders with a stubbed `FIRESTORE` token; no emulator is needed for the unit test.

#### 5. Remove the welcome boilerplate from the shell

**File**: `apps/erc-mission-control/src/app/app.html`, `app.ts`, `app.spec.ts`, `nx-welcome.ts`

**Intent**: The welcome component would render above the probe page. AGENTS.md says to replace this boilerplate, not extend it.

**Contract**:
- `app.html` contains only `<router-outlet>`, and `nx-welcome.ts` is deleted.
- `app.spec.ts` and the existing `apps/erc-mission-control-e2e/src/example.spec.ts` are updated to assert the shell renders, without the welcome text. Adjust that existing e2e assertion only.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx run-many -t test -p erc-mission-control data-access`
- Production build passes and contains no probe page: `npx nx build erc-mission-control` and `grep -r "sync-probe\|__sync-probe" dist/apps/erc-mission-control/browser` returns nothing
- Emulator build passes: `npx nx build erc-mission-control --configuration emulator`
- Lint passes: `npx nx run-many -t lint`
- Existing e2e passes: `npx nx e2e erc-mission-control-e2e`

#### Manual Verification:

- With `npx firebase emulators:start --only firestore --project demo-erc-mission-control --config firebase.e2e.json` (created in Phase 3; alternatively, temporarily point the emulator env at 8080) and `npx nx run erc-mission-control:serve-static:emulator`, opening `http://localhost:4300/__sync-probe` and writing a probe shows a row that turns `synced`
- `http://localhost:4300/__sync-probe` is not reachable on the production build served at port 4200

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before Phase 3.

---

## Phase 3: Offline sync e2e

### Overview

A dedicated Playwright project proves the "no lost scores" guarantee against a real emulator in the phone browser engines.

### Changes Required:

#### 1. Test-only emulator config and rules

**File**: `firebase.e2e.json`, `firestore.e2e.rules`

**Intent**: An emulator config that can run in parallel with the rules suite and opens only the probe collection, without touching production rules.

**Contract**:
- `firebase.e2e.json` has only a `firestore` block (`rules: firestore.e2e.rules`) and an `emulators` block (`firestore.port: 8180`, `ui.enabled: false`, `singleProjectMode: true`). No `hosting` block, so it cannot deploy the site.
- `firestore.e2e.rules` allows `read, write` on `syncProbe/{id}` and denies everything else.
- A header comment in that file states it is emulator-only and used with the `demo-erc-mission-control` project.

#### 2. Offline e2e project

**File**: `apps/erc-mission-control-offline-e2e/project.json`, `playwright.config.mts`, `tsconfig.json`

**Intent**: A separate e2e project so its `e2e` target is inferred and joins the CI gate, with its own servers and browsers.

**Contract**:
- Project `erc-mission-control-offline-e2e`, `implicitDependencies: ["erc-mission-control"]`.
- The Playwright config mirrors the existing one (`nxE2EPreset`, `testDir: './src'`) with:
  - `baseURL: http://localhost:4300`.
  - Two `webServer` entries:
    1. `npx firebase emulators:start --only firestore --project demo-erc-mission-control --config firebase.e2e.json`, ready at `http://127.0.0.1:8180`.
    2. `npx nx run erc-mission-control:serve-static:emulator`, ready at `http://localhost:4300`.
    Both use `cwd: workspaceRoot` and `reuseExistingServer: !CI`.
  - Projects: `chromium` (`devices['Desktop Chrome']`) and `mobile-webkit` (`devices['iPhone 13']`).
  - `retries: CI ? 2 : 0`.
- The tsconfig mirrors `apps/erc-mission-control-e2e/tsconfig.json`.

#### 3. Offline sync scenario

**File**: `apps/erc-mission-control-offline-e2e/src/offline-sync.spec.ts`

**Intent**: Encode the PRD guarantee as one deterministic scenario.

**Contract**: Steps, in order:
1. Go to `/__sync-probe` and wait for the page to render.
2. `page.route('http://127.0.0.1:8180/**', r => r.abort())`.
3. Write probe `<unique id>`.
4. Expect `probe-row-<id>` with `data-state="pending"`.
5. `page.reload()` with the route still active.
6. Expect the same row is still present and `pending` (read from the IndexedDB cache).
7. Assert through emulator REST (`Authorization: Bearer owner`) that the doc does **not** exist yet.
8. `page.unroute(...)`.
9. Expect the row `data-state="synced"` within a generous timeout (≈30 s, to absorb SDK reconnect backoff).
10. Assert through emulator REST that the doc **exists**.

A second test checks that a probe written while online goes straight to `synced`, as a control for the harness itself.

### Success Criteria:

#### Automated Verification:

- Offline suite passes in both projects: `npx nx e2e erc-mission-control-offline-e2e`
- Full CI gate passes locally with both new suites running in parallel: `npx nx run-many -t lint test build e2e`
- CI workflow run on the branch is green

#### Manual Verification:

- Running the offline spec with `--headed` in Chromium visibly shows the row staying `pending` across the reload and flipping to `synced` after reconnect
- Removing the `persistentLocalCache` option in `libs/data-access/src/lib/firestore.ts` makes the reload step fail (the harness catches a regression), then the change is reverted

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation.

---

## Testing Strategy

### Unit Tests:

- `SyncProbe` renders with a stubbed Firestore token.
- `provideFirestoreClient` returns providers for the `FIRESTORE` token; emulator connection happens only when `emulator` is configured (spy on the factory path).

### Integration Tests:

- Rules suite (emulator, Node): deny-all baseline, signed-out and signed-in, including `syncProbe`.
- Offline e2e (emulator, browser): block → write → pending → reload → still pending → not on server → unblock → synced → on server. Plus an online control.

### Manual Testing Steps:

1. Install Java 21 and run `npx nx test firestore-rules-tests`.
2. Loosen `firestore.rules` temporarily and confirm the suite fails; revert.
3. Run the offline e2e headed and watch the pending → synced transition across a reload.
4. Remove the persistent cache temporarily and confirm the offline e2e fails; revert.

## Performance Considerations

Each CI run now starts two emulator instances and one extra app build. This is acceptable for a solo project. If CI time becomes a problem, the offline e2e can move to a separate job later without changing the tests.

## Migration Notes

None. There is no data and no deployed client code. The production `firestore.rules` and Hosting deploy are unchanged.

## References

- Roadmap item: `context/foundation/roadmap.md` §F-01
- PRD: `context/foundation/prd.md` §Non-Functional Requirements (offline), §Success Criteria Guardrails ("No lost scores")
- Stack decision: `context/foundation/tech-stack.md` §Backend & data layer decision
- Existing e2e pattern: `apps/erc-mission-control-e2e/playwright.config.mts`
- Emulator config: `firebase.json:12-19`
- CI gate: `.github/workflows/ci.yml`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Rules test suite on the emulator

#### Automated

- [x] 1.1 Rules suite passes on the emulator: `npx nx test firestore-rules-tests` — 0d6d0f6
- [x] 1.2 Existing gate still passes: `npx nx run-many -t lint test build` — 0d6d0f6
- [x] 1.3 Lint passes for the new project: `npx nx lint firestore-rules-tests` — 0d6d0f6

#### Manual

- [x] 1.4 `java -version` on the dev machine reports 21 or newer — 0d6d0f6
- [x] 1.5 Temporarily changing `firestore.rules` to `allow read: if true` makes the suite fail, then the change is reverted — 0d6d0f6

### Phase 2: Offline-capable Firestore client and sync probe page

#### Automated

- [x] 2.1 Unit tests pass: `npx nx run-many -t test -p erc-mission-control data-access` — 75a315e
- [x] 2.2 Production build passes and contains no probe page — 75a315e
- [x] 2.3 Emulator build passes: `npx nx build erc-mission-control --configuration emulator` — 75a315e
- [x] 2.4 Lint passes: `npx nx run-many -t lint` — 75a315e
- [x] 2.5 Existing e2e passes: `npx nx e2e erc-mission-control-e2e` — 75a315e

#### Manual

- [x] 2.6 Probe page on the emulator build writes a probe that turns `synced` — 75a315e
- [x] 2.7 Probe page is not reachable on the production build — 75a315e

### Phase 3: Offline sync e2e

#### Automated

- [x] 3.1 Offline suite passes in both projects: `npx nx e2e erc-mission-control-offline-e2e` — a5ae5ca
- [x] 3.2 Full CI gate passes locally with both new suites running in parallel — a5ae5ca
- [x] 3.3 CI workflow run on the branch is green — a5ae5ca

#### Manual

- [x] 3.4 Headed run shows the row staying `pending` across the reload and flipping to `synced` after reconnect — a5ae5ca
- [x] 3.5 Removing `persistentLocalCache` makes the reload step fail, then the change is reverted — a5ae5ca
