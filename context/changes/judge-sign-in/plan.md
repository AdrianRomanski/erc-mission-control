# Judge Sign-in Implementation Plan

## Overview

Roadmap item **S-01** (`judge-sign-in`, PRD FR-004 + Access Control). A judge signs in with email and password once on their device, stays signed in for the whole event (including a reload while offline), and lands on a role-aware home screen. An unauthenticated visitor sees only the login screen. Roles are Firebase Auth custom claims, written by a seed script until S-10 ships invites. The slice ends with the first real sign-in on `erc-mission-control.web.app`.

It also closes the roadmap unknown carried over from F-01: the Firebase SDK in the production initial bundle and a warning budget equal to the error budget.

## Current State Analysis

- **No Auth anywhere.** No `firebase/auth` import, no Auth emulator in any `firebase*.json`, and Auth is "Not set up" in the console (`context/deployment/deploy-plan.md:31`).
- **One Firebase app is created inside the Firestore factory.** `libs/data-access/src/lib/firestore.ts:40` calls `initializeApp` inside `createFirestore`. Auth needs the same app instance, so app creation must move out.
- **Production has no Firebase web config.** `apps/erc-mission-control/src/environments/environment.ts` sets `firestore: null`. Only the emulator build (`environment.emulator.ts`, Firestore emulator 8180) provides Firebase.
- **Empty app shell.** `app.routes.ts` registers only the emulator-only `/__sync-probe` route (swapped in through `fileReplacements`). There is no layout, home, guard or login yet. `apps/erc-mission-control-e2e/src/example.spec.ts` asserts only the title and `router-outlet`.
- **Bundle budget.** `apps/erc-mission-control/project.json` sets `initial` to `maximumWarning: 1mb` and `maximumError: 1mb`. The production bundle (~751 kB) includes `firebase/firestore` because `app.config.ts` imports `provideFirestoreClient` from the `@erc-mission-control/data-access` barrel.
- **Rules and tests.** `firestore.rules` denies everything. `apps/firestore-rules-tests` runs Vitest under `firebase emulators:exec --only firestore`. `apps/erc-mission-control-offline-e2e` runs the emulator build (port 4300) against `firebase.e2e.json` (Firestore 8180, hub 4410, logging 4510) on chromium and mobile-webkit.
- **Locked decisions.** `context/foundation/tech-stack.md:37`: Firebase Auth, roles as custom claims, invites and resets through the Admin SDK. `AGENTS.md`: use the modular `firebase` SDK, not AngularFire, and run everything through `npx nx`.

## Desired End State

- Visiting any route while signed out redirects to `/login`. The login form takes an email and password and shows one generic error for a wrong email or password.
- After sign-in, `/` shows the home shell: the judge's display name, their role label, a placeholder section for that role, and a **Sign out** action behind a confirm dialog.
- A signed-in user with no valid `role` claim is routed to `/no-access` ("No role assigned — contact the head judge") with sign-out, and sees no other app content.
- The session survives a reload, a browser restart, and a reload while the network is offline, because Auth persists in IndexedDB.
- `npx nx run seed-judges:seed -- --file=<json> [--emulator]` creates or updates Auth users and sets their `role` claim. It is idempotent.
- A judge who has signed in online once keeps their role offline: a reload with no network after the ID token expires still lands on their role's home.
- The production initial bundle contains no `firebase/firestore`, and the `initial` warning budget sits below the error budget.
- Production: Email/Password provider enabled, web config committed, one head-judge account seeded, and Hosting deployed. Signing in on `https://erc-mission-control.web.app` reaches the head-judge home.
- Google (Phase 6): a seeded judge can also sign in with Google, onto the same account and role; an uninvited Google account is refused in production and, if ever created, has no role, so it sees only `/no-access`.

### Key Discoveries:

- `libs/data-access/src/lib/firestore.ts:30-33`: `FIRESTORE` is a root `InjectionToken` with a lazy factory. Follow the same pattern for `FIREBASE_APP` and `AUTH`.
- `apps/erc-mission-control/src/app/sync-probe/sync-probe.routes.ts:4-9`: esbuild discovers dynamic imports before dead-code elimination. Keep emulator-only and Firestore-only code out of the production module graph with separate files or entry points, not `if` checks.
- `apps/erc-mission-control-offline-e2e/playwright.config.mts`: the emulator e2e owns its own ports and stops the emulator with SIGINT. Add the Auth emulator to the same `firebase.e2e.json` instead of creating a third config.
- `context/foundation/infrastructure.md:92`: the Firebase web config is public by design and is committed in the Angular environment file.
- `context/foundation/infrastructure.md:83`: offline Firestore promises never resolve. That doesn't apply to Auth, but `signInWithEmailAndPassword` fails while offline, so the login form needs an offline error message.

## What We're NOT Doing

- No invites, password reset email, on-site access reset, or admin UI (S-10). The seed script is the only way to create accounts.
- No task assignments in claims or Firestore. The role is the only claim. Task scoping arrives with S-02 and S-08.
- No change to `firestore.rules` semantics. It stays deny-all; S-01 only adds tests showing a role claim opens nothing.
- No service worker or PWA install, so a cold start with no network is still out of scope (same as F-01).
- No forced token refresh when a claim changes. The seed script prints that the user must sign out and back in.
- No staging project, preview channels, or CI auto-deploy.
- No email-link or other sign-in providers besides email/password and Google. Google was added as Phase 6 on 2026-12-14, after the Phase 5 deploy, at the owner's request.
- No self-service sign-up through Google: a Google sign-in only works for an email that was seeded first, because production sign-up stays disabled.

## Implementation Approach

Build bottom-up so each layer can be verified before the next one depends on it:

1. Split the Firebase client into a shared app provider, Auth and Firestore. Firestore gets its own entry point so production can drop it from the initial bundle.
2. Fix the claim contract and the seeding tool, which both the UI and e2e depend on.
3. Build the UI on a single signal-based `AuthSession` service with functional guards.
4. Prove FR-004 end to end on the Auth emulator.
5. Roll out to production with a manual console gate.

## Critical Implementation Details

- **Timing & lifecycle:** guards must `await auth.authStateReady()` before reading `currentUser`. Otherwise a reload briefly sees `null` and bounces a signed-in judge to `/login`. Read the role with `getIdTokenResult()` (no forced refresh). It does **not** work offline once the token is within 5 minutes of expiry: `@firebase/auth` then calls securetoken and throws `auth/network-request-failed`, even though the user itself is restored from IndexedDB. Hence the cached-role fallback in Phase 3 §1.
- **Debug & observability:** check the bundle split with `npx nx build erc-mission-control --stats-json` and search `dist/apps/erc-mission-control/stats.json` for `firebase/firestore` in the initial chunks. Record the measured initial size in the plan's Phase 1 notes when implementing.

## Phase 1: Firebase client + Auth foundation

### Overview

Introduce a shared Firebase app provider and an `AUTH` token with persistent local storage and emulator hookup. Move Firestore to a secondary entry point, add Auth emulator ports, and restore a meaningful bundle budget. No UI yet.

### Changes Required:

#### 1. Shared Firebase app + Auth

**File**: `libs/data-access/src/lib/firebase-app.ts`, `libs/data-access/src/lib/auth.ts`, `libs/data-access/src/index.ts`

**Intent**: create the Firebase app once, from config provided at bootstrap, so Auth and Firestore share it. Expose Auth with IndexedDB persistence so sessions survive reloads and restarts.

**Contract**:
- `FirebaseClientConfig { firebase: FirebaseOptions; emulators?: { auth?: { host: string; port: number }; firestore?: { host: string; port: number } } }`. This replaces `FirestoreClientConfig`.
- `provideFirebaseClient(config): EnvironmentProviders` provides `FIREBASE_CLIENT_CONFIG`.
- `FIREBASE_APP: InjectionToken<FirebaseApp>` (root, lazy `initializeApp`).
- `AUTH: InjectionToken<Auth>` (root, lazy). It uses `initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })` and calls `connectAuthEmulator(auth, 'http://host:port', { disableWarnings: true })` when the `auth` emulator is configured.
- The barrel `@erc-mission-control/data-access` exports only app + Auth symbols and must not import `firebase/firestore`.

#### 2. Firestore secondary entry point

**File**: `libs/data-access/firestore/ng-package.json`, `libs/data-access/firestore/src/index.ts` (moved from `libs/data-access/src/lib/firestore.ts`), `libs/data-access/firestore/src/firestore.spec.ts` (moved from `src/lib/firestore.spec.ts`), `tsconfig.base.json`, `apps/erc-mission-control/src/app/sync-probe/sync-probe.ts`, `apps/erc-mission-control/src/app/sync-probe/sync-probe.spec.ts`

**Intent**: keep `firebase/firestore` out of the production initial bundle. Its only consumer today is the lazy sync-probe route.

**Contract**: a conventional ng-packagr secondary entry point at the library root, **not** under `src/`. ng-packagr derives the module id from the folder path, so `src/firestore/` would build as `…/data-access/src/firestore`. The new path alias is `@erc-mission-control/data-access/firestore` → `./libs/data-access/firestore/src/index.ts`. The secondary imports the primary only by package name (`@erc-mission-control/data-access`), and the primary never imports `./firestore`, so nothing is compiled twice. `FIRESTORE` keeps its name and behaviour but injects `FIREBASE_APP` and reads `emulators.firestore`. `firestore.spec.ts` switches from `provideFirestoreClient` to `provideFirebaseClient`. Both `sync-probe.ts` and `sync-probe.spec.ts` import `FIRESTORE` from the new alias. `nx build data-access` must keep passing. If the moved spec isn't picked up by `nx test data-access`, extend the test target's include.

#### 3. App wiring and environments

**File**: `apps/erc-mission-control/src/app/app.config.ts`, `src/environments/environment.model.ts`, `environment.ts`, `environment.emulator.ts`

**Intent**: provide Firebase in every build that has a config.

**Contract**: rename `Environment.firestore` to `Environment.firebase: FirebaseClientConfig | null`. `environment.emulator.ts` sets `emulators: { auth: { host: '127.0.0.1', port: 9190 }, firestore: { host: '127.0.0.1', port: 8180 } }`. `environment.ts` stays `null` until Phase 5. Development (`nx serve`) uses `environment.ts`, so an `environment.development.ts` pointing at the default local emulators (auth 9099, firestore 8080) is added and wired through `fileReplacements` in the `development` configuration.

#### 4. Emulator ports

**File**: `firebase.json`, `firebase.e2e.json`

**Intent**: run the Auth emulator locally and in the e2e suite without port clashes.

**Contract**: `firebase.json` emulators gain `"auth": { "port": 9099 }`. `firebase.e2e.json` gains `"auth": { "port": 9190 }`. The offline-e2e `webServer` command switches to `--only firestore,auth` (done in Phase 4, but the port is reserved now).

#### 5. Bundle budget

**File**: `apps/erc-mission-control/project.json`

**Intent**: make the budget warning meaningful again.

**Contract**: after the split, measure the production initial size. Set `initial.maximumWarning` to the measured size rounded up to the next 50 kB plus 50 kB headroom, and keep `maximumError: 1mb`. The warning must be strictly below the error.

### Success Criteria:

#### Automated Verification:

- Library unit tests pass, covering `AUTH` emulator wiring and the `FIRESTORE` factory on the shared app: `npx nx test data-access`
- App unit tests pass: `npx nx test erc-mission-control`
- Offline sync e2e still passes on the moved Firestore entry point: `npx nx e2e erc-mission-control-offline-e2e`
- Production build passes with no budget warning, and the initial chunks contain no `firebase/firestore` module: `npx nx build erc-mission-control --stats-json`
- Lint passes: `npx nx run-many -t lint`

#### Manual Verification:

- Measured initial bundle size and the new warning budget look sensible to you (recorded in the phase notes)

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human before proceeding to the next phase.

---

## Phase 2: Role claims + seed script + rules tests

### Overview

Fix the role contract shared by the client, rules and seeding. Add an idempotent seed script and rules tests showing that claims don't open data yet.

### Changes Required:

#### 1. Role contract

**File**: `libs/data-access/src/lib/roles.ts` (exported from the barrel)

**Intent**: one source of truth for role values and labels, usable from both browser and Node.

**Contract**: `type JudgeRole = 'judge' | 'taskMainJudge' | 'headJudge'`, `JUDGE_ROLES`, `isJudgeRole(value: unknown): value is JudgeRole`, `ROLE_LABELS: Record<JudgeRole, string>` (`Judge`, `Task main judge`, `Head judge`). The claim key is `role`. No Angular or Firebase imports in this file. It uses **erasable TypeScript syntax only** (no `enum`, `namespace` or parameter properties), because the Node seed script loads it through Node 24's type stripping.

#### 2. Seed script

**File**: `tools/seed-judges/seed-judges.ts`, `tools/seed-judges/judges.emulator.json`, `tools/seed-judges/project.json` (Nx project `seed-judges`), `tools/seed-judges/tsconfig.json`, `firebase.seed-test.json`, `.gitignore`

**Intent**: create judge accounts and roles before S-10 exists, against either the emulator or production.

**Contract**:
- Input JSON: `[{ "email": string, "displayName": string, "role": JudgeRole | null, "password": string }]`.
- For each entry, get the user by email or create one, update `displayName` and `password`, then `setCustomUserClaims(uid, role ? { role } : {})`. Running it twice gives the same state.
- Invalid roles are rejected before any write.
- Flags: `--file`, `--project` (default `demo-erc-mission-control`), and `--emulator` (sets `FIREBASE_AUTH_EMULATOR_HOST`, default `127.0.0.1:9099`, overridable).
- Without `--emulator`, it requires `--project erc-mission-control` explicitly and uses Application Default Credentials.
- It prints one line per user (`created|updated <email> role=<role>`) and a reminder that claim changes apply after the user signs in again.
- `judges.emulator.json` is committed with fake `@example.test` accounts: one per role plus one with `role: null`. `tools/seed-judges/*.local.json` is gitignored, because real names and emails are personal data under GDPR.
- It runs with Node 24's built-in type stripping (`node tools/seed-judges/seed-judges.ts`). Node ignores tsconfig path aliases and needs explicit extensions, so it imports roles as `../../libs/data-access/src/lib/roles.ts` (with `.ts`), never `@erc-mission-control/data-access`. `tools/seed-judges/tsconfig.json` extends the base with `allowImportingTsExtensions: true` and `noEmit: true`, so it can be type-checked.
- Nx project `seed-judges` (`tools/seed-judges/project.json`, tag `type:tool`) has two targets:
  - `seed`: `nx:run-commands`, `node tools/seed-judges/seed-judges.ts`; flags are passed after `--` (`npx nx run seed-judges:seed -- --file=…`), because Nx takes a bare `--project` itself (as implemented).
  - `test`: `nx:run-commands`, `npx firebase emulators:exec --only auth --project demo-erc-mission-control --config firebase.seed-test.json "npx vitest run --config tools/seed-judges/vitest.config.mts"`. It is cacheable, with inputs from the project folder, `roles.ts` and `firebase.seed-test.json`.
- `firebase.seed-test.json` pins its own emulator ports (auth 9299, hub 4430, logging 4530, UI off, `singleProjectMode`). This follows the per-config pinning from `ac832a3`, so the parallel `run-many -t test` never collides with `firestore-rules-tests` or `functions` on hub/logging.

#### 3. Seed unit tests

**File**: `tools/seed-judges/seed-judges.spec.ts`, `tools/seed-judges/vitest.config.mts`

**Intent**: prove idempotency and claim writing against the real Auth emulator.

**Contract**: run the seed twice against the Auth emulator (`FIREBASE_AUTH_EMULATOR_HOST` set by `emulators:exec`), then assert the user count is unchanged and each user's `customClaims.role` matches the input (`null` → no `role` key). An input with an invalid role exits non-zero and creates no users.

#### 4. Rules tests

**File**: `apps/firestore-rules-tests/src/deny-all.spec.ts`

**Intent**: show that the login-only surface grants no data access to any role (roadmap F-01 → S-01 hand-off).

**Contract**: add cases using `authenticatedContext('uid', { role: <each JudgeRole> })` that assert reads and writes on an arbitrary collection still fail. `firestore.rules` is unchanged apart from its header comment ("Deny-all until data slices add role-scoped rules").

### Success Criteria:

#### Automated Verification:

- Rules suite passes with the per-role cases: `npx nx test firestore-rules-tests`
- Seed tests pass against the Auth emulator (idempotent, claims match input): `npx nx test seed-judges`
- Seed rejects an invalid role without writing: covered by the seed tests
- Unit tests for `isJudgeRole`: `npx nx test data-access`
- Lint passes: `npx nx run-many -t lint`

#### Manual Verification:

- `npx firebase emulators:start --only auth` plus `npx nx run seed-judges:seed -- --file=tools/seed-judges/judges.emulator.json --emulator` shows the four users with the expected claims in the Emulator UI

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human before proceeding to the next phase.

---

## Phase 3: Sign-in UI

### Overview

A signal-based session service, functional guards, and three lazy routes: login, home shell and no-access.

### Changes Required:

#### 1. Session service

**File**: `apps/erc-mission-control/src/app/auth/auth-session.ts`

**Intent**: the single place the UI reads auth state from.

**Contract**: `@Injectable({ providedIn: 'root' }) AuthSession` with:
- `status: Signal<'loading' | 'signedOut' | 'signedIn'>`
- `user: Signal<{ uid: string; email: string; displayName: string | null; role: JudgeRole | null } | null>`
- `ready(): Promise<void>` (wraps `authStateReady`)
- `signIn(email, password): Promise<SignInResult>`, where `SignInResult` = `'ok' | 'invalidCredentials' | 'offline' | 'tooManyAttempts' | 'unknown'`, mapped from Firebase error codes (`auth/invalid-credential`, `auth/network-request-failed`, `auth/too-many-requests`)
- `signOut(): Promise<void>`

The role comes from `getIdTokenResult()` and is validated with `isJudgeRole`. It subscribes to `onIdTokenChanged`.

**Offline role fallback** (see Critical Implementation Details):
- Each successful `getIdTokenResult()` stores the verified role under `localStorage['erc.role.<uid>']`, or removes the key when the role is `null`.
- If the call fails with `auth/network-request-failed`, use the stored role for that uid. Any other error → role `null`.
- If there's no stored role and the call failed on the network, `status` becomes `'needsConnection'`, so the `status` union gains that value. Retry on the next `online` event.
- `signOut()` removes the key for that uid.
- Every `localStorage` access is wrapped in try/catch; if storage is unavailable, behave as "no stored role".

#### 2. Guards

**File**: `apps/erc-mission-control/src/app/auth/auth.guards.ts`

**Intent**: enforce "signed-out visitors see only login" and "no role → no-access".

**Contract**: functional `CanMatchFn`s, each awaiting `AuthSession.ready()`:
- `signedInWithRole`: signed out → `/login`; `needsConnection` → `/no-access` (shown in its "Connect once to finish signing in" variant); no role → `/no-access`
- `signedInWithoutRole`: signed out → `/login`; has role → `/`
- `signedOut`: signed in → `/`

#### 3. Routes and screens

**File**: `apps/erc-mission-control/src/app/app.routes.ts`; `src/app/login/login.{ts,html,scss}`, `src/app/home/home.{ts,html,scss}`, `src/app/no-access/no-access.{ts,html,scss}`

**Intent**: phone-first screens that follow the repo's file convention (no `.component` suffix).

**Contract**:
- Routes: `login` (canMatch `signedOut`), `no-access` (canMatch `signedInWithoutRole`), `''` → home (canMatch `signedInWithRole`), and `**` → redirect `''`. Each uses `loadComponent`. The sync-probe routes stay first.
- Login: reactive form with required email and password, a submit button that is disabled while pending, and an error line per `SignInResult` (one generic message for `invalidCredentials`). On success, navigate to `/`.
- Home: shows the display name (falls back to email), `ROLE_LABELS[role]`, one placeholder `<section>` per role (copy names the slices that will fill it), and Sign out → native `confirm()`-style dialog ("Sign out of this device? You will need your password to sign back in.") → `signOut()` → `/login`.
- No-access: the message plus sign-out (same confirm). When `status` is `needsConnection`, it shows "Connect to the internet once to finish signing in" instead, and returns to `/` automatically once the role resolves.
- Elements the e2e uses get stable `data-testid`s: `login-email`, `login-password`, `login-submit`, `login-error`, `home-name`, `home-role`, `sign-out`, `no-access`.

#### 4. Default e2e smoke

**File**: `apps/erc-mission-control-e2e/src/example.spec.ts`

**Intent**: keep the default e2e meaningful. Signed out, `/` lands on the login screen.

**Contract**: assert that the URL ends with `/login` and the `login-email` field is visible. This works with `firebase: null` only if guards handle a missing Firebase config: when `firebase` is `null`, `AuthSession` reports `signedOut` and `signIn` returns `'unknown'`.

### Success Criteria:

#### Automated Verification:

- Unit tests pass for `AuthSession` error mapping, all three guards (signed out, no role, role), and the home role label: `npx nx test erc-mission-control`
- Unit tests pass for the offline role fallback: a stubbed `auth/network-request-failed` with a stored role keeps that role; with no stored role it yields `needsConnection`; sign-out clears the stored role
- Default e2e passes (signed-out redirect to login): `npx nx e2e erc-mission-control-e2e`
- Production build passes within the Phase 1 budget: `npx nx build erc-mission-control`
- Lint passes: `npx nx run-many -t lint`

#### Manual Verification:

- With local emulators and the Phase 2 seed, `npx nx serve erc-mission-control` shows login → home for each role, no-access for the role-less user, and the sign-out confirm, on a phone-sized viewport

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human before proceeding to the next phase.

---

## Phase 4: Auth-emulator e2e

### Overview

Prove FR-004 end to end on the emulator build, including a reload while offline.

### Changes Required:

#### 1. Emulator startup + seeding

**File**: `apps/erc-mission-control-offline-e2e/playwright.config.mts`, `apps/erc-mission-control-offline-e2e/src/global-setup.ts`

**Intent**: run Auth next to Firestore in the existing emulator e2e and seed known accounts before tests.

**Contract**: the `webServer` command becomes `--only firestore,auth`. `globalSetup` waits for Auth on 9190, clears it (`DELETE http://127.0.0.1:9190/emulator/v1/projects/demo-erc-mission-control/accounts`), and runs `node tools/seed-judges/seed-judges.ts --emulator --file tools/seed-judges/judges.emulator.json` with `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9190`. Keep the SIGINT graceful shutdown.

#### 2. Sign-in specs

**File**: `apps/erc-mission-control-offline-e2e/src/sign-in.spec.ts`

**Intent**: cover the S-01 outcome on chromium and mobile-webkit.

**Contract**: the scenarios are independent, each using a fresh browser context:
1. Signed-out visit to `/` → `/login`.
2. Wrong password → `login-error` visible, still on `/login`.
3. Head judge signs in → home shows name and `Head judge`; repeat for `judge` and `taskMainJudge` labels (parameterised).
4. Role-less user → `/no-access`, and visiting `/` stays on `/no-access`.
5. Signed in → `page.reload()` → still on home with no login flash (assert the URL never contains `/login`, using `page.on('framenavigated')`).
6. Signed in → block only the emulator origins, then reload. Reuse the pattern in `apps/erc-mission-control-offline-e2e/src/offline-sync.spec.ts:32-33`: `page.route('http://127.0.0.1:9190/**', r => r.abort())` plus the Firestore emulator origin (8180). The static server keeps serving the app shell. Assert home shows the name and role and no `/login` navigation happened. Don't use `context.setOffline(true)`: without a service worker the reload itself fails with `ERR_INTERNET_DISCONNECTED`. `navigator.onLine` stays `true`, so this scenario tests restoring Auth without its backend, not the offline UI. The expired-token path is covered by the Phase 3 unit tests.
7. Sign out → confirm → `/login`; reload stays on `/login`.

### Success Criteria:

#### Automated Verification:

- Sign-in specs pass on chromium and mobile-webkit: `npx nx e2e erc-mission-control-offline-e2e`
- The existing offline sync spec still passes in the same run
- Full CI gate passes locally: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- Trace of the offline-reload scenario reviewed once, confirming no `/login` navigation happened

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human before proceeding to the next phase.

---

## Phase 5: Production rollout

### Overview

Turn on Auth in production, commit the public web config, seed the first real account, deploy, and record it.

### Changes Required:

#### 1. Console and web app (manual, owner)

**Intent**: Auth and a registered web app exist in project `erc-mission-control`.

**Contract**: in the Firebase console, enable **Authentication → Email/Password** (not email link) and register a Web app if none exists (`npx firebase apps:list WEB --project erc-mission-control`). Get the config with `npx firebase apps:sdkconfig WEB <appId> --project erc-mission-control`.

#### 2. Production environment

**File**: `apps/erc-mission-control/src/environments/environment.ts`

**Intent**: production builds talk to the real project.

**Contract**: `firebase: { firebase: { apiKey, authDomain, projectId: 'erc-mission-control', appId, ... } }` with no emulators. Re-check the bundle budget from Phase 1.

#### 3. Seed head judge

**File**: `tools/seed-judges/judges.prod.local.json` (gitignored, not committed)

**Intent**: one real head-judge account so the owner can sign in.

**Contract**: `gcloud auth application-default login`, then `npx nx run seed-judges:seed -- --file=tools/seed-judges/judges.prod.local.json --project=erc-mission-control`. The password is set by the owner locally and never committed or logged.

#### 4. Deploy + record

**File**: `context/deployment/deploy-plan.md`, `AGENTS.md`

**Intent**: ship Hosting (rules unchanged, deployed for parity) and keep the audit trail.

**Contract**: `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive` with explicit owner approval. Then update `deploy-plan.md`: the Auth row ("Email/Password enabled, N seeded accounts"), the new Hosting release, and the date. Add the `seed-judges` command and the Auth emulator ports to `AGENTS.md` §Build, Test, and Development Commands.

### Success Criteria:

#### Automated Verification:

- Production build passes within budget with the real config: `npx nx build erc-mission-control`
- No `*.local.json` seed file is tracked: `git ls-files tools/seed-judges | grep -c local` prints `0`
- Unauthenticated Firestore REST read still returns 403 (`deploy-plan.md` check)

#### Manual Verification:

- Email/Password provider enabled in the console
- On `https://erc-mission-control.web.app`, signed out → login; head judge signs in → home shows name and `Head judge`
- Close and reopen the phone browser → still signed in
- `deploy-plan.md` and `AGENTS.md` updated

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful.

---

## Phase 6: Google sign-in

### Overview

Added after the Phase 5 deploy (2026-12-14). The owner enabled the Google provider in production and chose to make it part of S-01. A judge whose email was seeded can sign in with Google instead of a password. Uninvited Google accounts are refused, because production sign-up stays disabled (`client.permissions.disabledUserSignup: true`, `deploy-plan.md`). The emulator behaviour was settled in the plan review (`reviews/plan-review.md`, F1–F3). The remaining unknown is production linking while sign-up is disabled, and that check is the phase's hard gate.

### Changes Required:

#### 1. Linking findings (emulator settled, production gate)

**File**: `context/changes/judge-sign-in/spike-google-linking.md` (new; findings only)

**Intent**: keep the evidence for the account model in one place, and record the production check once it has run.

**Contract**: record the emulator findings from the plan review (firebase-tools 15.39 `emulator/auth/operations.js`):
- (a) Admin-created account with no password and `emailVerified: true`, then Google sign-in with the same email → same uid; `google.com` linked; no new user.
- (b) Password account with an unverified email → Google sign-in keeps the uid but **deletes the password and other providers** (`:2019-2023`). With `emailVerified: true`, the password is kept (`['password','google.com']`).
- (d) The emulator ignores `disabledUserSignup` (`state.js:462-473`), so an unknown Google email creates a user there.

The production section is filled in after §6's redeploy:
- (a) on the live site with the owner's own Google email, seeded as a temporary password-less judge;
- (c) a never-seeded Google account gets `auth/admin-restricted-operation` (`ADMIN_ONLY_OPERATION`) and no account is created.

**Decision rule (hard gate):**
- If production (a) doesn't sign in onto the seeded uid with its role claim intact, stop and re-plan before relying on Google sign-in. The likely alternative is a blocking function, which needs an Identity Platform upgrade.
- Until then the Google button may ship. Email/password is unaffected.

#### 2. Seed contract: verified emails and Google judges

**File**: `tools/seed-judges/seed-judges.ts`, `tools/seed-judges/seed-judges.spec.ts`, `tools/seed-judges/judges.emulator.json`

**Intent**: make seeded accounts safe for Google sign-in, and allow judges who use only Google.

**Contract**:
- Every entry is created or updated with `emailVerified: true`. The head judge vouches for the address. This prevents finding (b), where a Google sign-in would silently delete the judge's password.
- An entry may set `"password": null` for a Google-only judge: it is created with no password. Re-seeding never adds a password, and never removes one either: no `providersToUnlink`.
- Validation still requires a password of at least 6 characters when the password isn't null.
- The emulator fixture gains `gina.google@example.test` (role `judge`, password `null`).
- Tests:
  - every seeded user has `emailVerified: true`;
  - the password-less entry has no `password` provider;
  - seeding stays idempotent;
  - an existing password user re-seeded with `null` keeps their password.
- Re-seed the production head judge so the account gets `emailVerified: true`. The owner runs it, because the password is local.

#### 3. Auth domain for the popup

**File**: `apps/erc-mission-control/src/environments/environment.ts`; Google Cloud OAuth client (manual, owner)

**Intent**: make the Google popup reliable on mobile Safari. With the app on `web.app` and the default handler on `firebaseapp.com`, browsers that block third-party storage break the handoff.

**Contract**:
- Set `authDomain: 'erc-mission-control.web.app'`. Hosting serves `/__/auth/handler` on every site.
- **Before** the §6 redeploy, the owner adds `https://erc-mission-control.web.app/__/auth/handler` to the authorized redirect URIs of the OAuth web client Firebase created ("Web client (auto created by Google Service)"). Otherwise production Google sign-in fails with `redirect_uri_mismatch`.
- Both domains are already in Auth's authorized domains.

#### 4. Session + gateway

**File**: `apps/erc-mission-control/src/app/auth/auth-gateway.ts`, `auth-session.ts` and their specs

**Intent**: Google sign-in goes through the same session state and role resolution as email sign-in.

**Contract**:
- `AuthGateway.signInWithGoogle()` uses `signInWithPopup(auth, provider)`, where the provider is `new GoogleAuthProvider()` with `setCustomParameters({ prompt: 'select_account' })`.
- `AuthSession.signInWithGoogle(): Promise<SignInResult>` resolves the role before returning `'ok'`, the same as `signIn`.
- `SignInResult` gains:
  - `'notInvited'` (`auth/admin-restricted-operation`);
  - `'cancelled'` (`auth/popup-closed-by-user`, `auth/cancelled-popup-request`);
  - `'popupBlocked'` (`auth/popup-blocked`).
- Everything else maps as today (`auth/network-request-failed` → `'offline'`). No new state.

#### 5. Login UI and sign-out copy

**File**: `apps/erc-mission-control/src/app/login/login.{ts,html,scss,spec.ts}`, `apps/erc-mission-control/src/app/auth/sign-out.ts`, `sign-out.spec.ts`

**Intent**: one extra button under the email form, and a sign-out prompt that's true for both kinds of judge.

**Contract**:
- A **Sign in with Google** button (`data-testid="login-google"`), disabled while any sign-in is pending.
- Messages:
  - `notInvited` → "This Google account isn't invited. Ask the head judge to add your email."
  - `popupBlocked` → "Allow pop-ups for this site and try again."
  - `cancelled` → no message.
- `SIGN_OUT_CONFIRMATION` becomes "Sign out of this device? You'll need to sign in again."
- Unit tests cover each result.

#### 6. E2E + redeploy

**File**: `apps/erc-mission-control-offline-e2e/src/sign-in.spec.ts`; `context/deployment/deploy-plan.md`

**Intent**: prove the flow on the emulator, then ship it.

**Contract**:
- Emulator popup steps: `page.waitForEvent('popup')`, then `#add-account-button`, fill `#email-input`, then `#sign-in`. Admin-created users are never listed for a first Google sign-in (`handlers.js:198-200`).
- Scenario: Gina signs in with Google → home shows "Judge".
- Scenario: an **unseeded** Google email → `/no-access`. The emulator creates the user because it ignores disabled sign-up, so this checks the fail-closed path: no role, no app.
- `notInvited` is covered by unit tests and the production check in §1.
- After 6.7 (redirect URI) is done, redeploy with `npx firebase deploy --only hosting --project erc-mission-control --non-interactive`, with owner approval. Then run the production checks from §1 and record them in `spike-google-linking.md` and `deploy-plan.md`.

### Success Criteria:

#### Automated Verification:

- Emulator linking findings recorded in `context/changes/judge-sign-in/spike-google-linking.md`
- Seed tests pass including verified emails and password-less Google entries: `npx nx test seed-judges`
- Unit tests pass for Google sign-in result mapping, the login button and the sign-out copy: `npx nx test erc-mission-control`
- Google sign-in e2e passes on chromium and mobile-webkit (seeded Google judge → home, unseeded → no-access): `npx nx e2e erc-mission-control-offline-e2e`
- Production build passes within the 400 kB initial warning budget: `npx nx build erc-mission-control`
- Full CI gate passes locally: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- OAuth redirect URI for `erc-mission-control.web.app/__/auth/handler` added in Google Cloud before the redeploy
- On production, a seeded Google judge signs in with Google on a phone and sees their role home (gate case a)
- On production, an uninvited Google account sees the not-invited message and no account is created (case c)
- `deploy-plan.md` records the Google rollout and new Hosting release
- Production head judge re-seeded with a verified email; password sign-in still works

**Implementation Note**: The production linking check (§1, case a) is the hard gate. If it fails, stop and re-plan; don't advertise Google sign-in until it passes. After all automated verification passes, pause for manual confirmation.

---

## Testing Strategy

### Unit Tests:

- `AUTH` and `FIRESTORE` factories: shared app, emulator hookup only when configured.
- `isJudgeRole` with valid, invalid and missing values.
- `AuthSession` error-code mapping and the role read from token claims (including an invalid claim → `null`).
- Guards for every state combination: loading → resolved, signed out, no role, role.

### Integration Tests:

- Seed script against the Auth emulator: idempotent, claims match input, invalid role rejected.
- Rules: every role claim is still denied on arbitrary data.
- Playwright (emulator build, chromium + mobile-webkit): the seven scenarios in Phase 4, plus Google sign-in for a seeded judge and an unseeded Google account landing on `/no-access` (Phase 6).
- Production-only: Google linking onto a seeded account and `ADMIN_ONLY_OPERATION` for an uninvited one (the emulator ignores disabled sign-up).

### Manual Testing Steps:

1. Seed the emulator, then serve locally and sign in as each role on a phone viewport.
2. Sign in, turn off the network in DevTools, reload, and confirm home still renders.
3. In production, sign in as the head judge, close and reopen the browser, and confirm you're still signed in.

## Performance Considerations

Auth (~50–60 kB gzip) joins the initial bundle because guards need it before the first route. Firestore leaves the initial bundle. The new warning budget is set from a measurement, not a guess.

## Migration Notes

`Environment.firestore` → `Environment.firebase` and `FirestoreClientConfig` → `FirebaseClientConfig` are renamed in one phase. The only consumers are `app.config.ts`, the environment files, `sync-probe.ts`, `sync-probe.spec.ts` (imports `FIRESTORE`) and `libs/data-access/src/lib/firestore.spec.ts` (tests `provideFirestoreClient`, moves with Firestore). No data migration.

## References

- Roadmap: `context/foundation/roadmap.md` §S-01 (including the bundle-budget unknown from F-01 review, PR #2)
- PRD: `context/foundation/prd.md` FR-004, §Access Control (lines 147–157)
- Stack decision: `context/foundation/tech-stack.md:37`
- Firestore client pattern: `libs/data-access/src/lib/firestore.ts`
- Emulator e2e pattern: `apps/erc-mission-control-offline-e2e/playwright.config.mts`
- Rules tests: `apps/firestore-rules-tests/src/deny-all.spec.ts`
- Prior plans: `context/changes/offline-sync-test-harness/plan.md`, `context/changes/cloud-functions-runtime/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Firebase client + Auth foundation

#### Automated

- [x] 1.1 Library unit tests pass, covering AUTH emulator wiring and the FIRESTORE factory on the shared app — 8fd8c8b
- [x] 1.2 App unit tests pass — 8fd8c8b
- [x] 1.3 Offline sync e2e still passes on the moved Firestore entry point — 8fd8c8b
- [x] 1.4 Production build passes with no budget warning and no firebase/firestore in initial chunks — 8fd8c8b
- [x] 1.5 Lint passes — 8fd8c8b

#### Manual

- [x] 1.6 Measured initial bundle size and new warning budget reviewed — 8fd8c8b

### Phase 2: Role claims + seed script + rules tests

#### Automated

- [x] 2.1 Rules suite passes with per-role cases — 9d49e9d
- [x] 2.2 Seed tests pass against the Auth emulator (idempotent, claims match input) — 9d49e9d
- [x] 2.3 Seed rejects an invalid role without writing — 9d49e9d
- [x] 2.4 Unit tests for isJudgeRole pass — 9d49e9d
- [x] 2.5 Lint passes — 9d49e9d

#### Manual

- [x] 2.6 Seeded emulator users and claims visible in the Emulator UI — 9d49e9d

### Phase 3: Sign-in UI

#### Automated

- [x] 3.1 Unit tests pass for AuthSession error mapping, guards, and home role label — c0ff217
- [x] 3.2 Default e2e passes (signed-out redirect to login) — c0ff217
- [x] 3.3 Production build passes within the Phase 1 budget — c0ff217
- [x] 3.4 Lint passes — c0ff217
- [x] 3.6 Unit tests pass for the offline role fallback — c0ff217

#### Manual

- [x] 3.5 Login, home per role, no-access and sign-out confirm checked on a phone viewport — c0ff217

### Phase 4: Auth-emulator e2e

#### Automated

- [x] 4.1 Sign-in specs pass on chromium and mobile-webkit — fc1133d
- [x] 4.2 Existing offline sync spec still passes in the same run — fc1133d
- [x] 4.3 Full CI gate passes locally — fc1133d

#### Manual

- [x] 4.4 Offline-reload trace reviewed with no /login navigation — fc1133d

### Phase 5: Production rollout

#### Automated

- [x] 5.1 Production build passes within budget with the real config — 18d2fed
- [x] 5.2 No local seed file is tracked — 18d2fed
- [x] 5.3 Unauthenticated Firestore REST read still returns 403 — 18d2fed

#### Manual

- [x] 5.4 Email/Password provider enabled in the console — 18d2fed
- [x] 5.5 Head judge signs in on production and sees the head-judge home — 18d2fed
- [x] 5.6 Session survives closing and reopening the phone browser — 18d2fed
- [x] 5.7 deploy-plan.md and AGENTS.md updated — 18d2fed

### Phase 6: Google sign-in

#### Automated

- [x] 6.1 Emulator linking findings recorded — dea3149
- [x] 6.2 Seed tests pass including verified emails and password-less Google entries — dea3149
- [x] 6.3 Unit tests pass for Google sign-in result mapping, login button and sign-out copy — dea3149
- [x] 6.4 Google sign-in e2e passes on chromium and mobile-webkit — dea3149
- [x] 6.5 Production build passes within the 400 kB initial warning budget — dea3149
- [x] 6.6 Full CI gate passes locally — dea3149

#### Manual

- [x] 6.7 OAuth redirect URI for the web.app auth handler added before the redeploy — dea3149
- [x] 6.8 Seeded Google judge signs in with Google on production — dea3149
- [x] 6.9 Uninvited Google account sees the not-invited message on production — dea3149
- [x] 6.10 deploy-plan.md records the Google rollout — dea3149
- [x] 6.11 Production head judge re-seeded with a verified email — dea3149
