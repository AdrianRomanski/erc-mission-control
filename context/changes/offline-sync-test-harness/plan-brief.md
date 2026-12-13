# Offline Sync and Access-Rules Test Harness — Plan Brief

> Full plan: `context/changes/offline-sync-test-harness/plan.md`

## What & Why

Roadmap item F-01. Add an emulator-backed test path to CI that proves two things before any feature code depends on them. First, Firestore security rules deny what they should (today: everything). Second, a write made while Firestore is unreachable survives a page reload and syncs when the connection returns. That second point is the PRD's hardest guarantee ("No lost scores … even if the connection drops at the Mars Yard"). Without this harness, S-02 (Probing scoring, the north star) would have no way to verify it.

## Starting Point

An empty Angular 22 shell in Nx with no Firebase SDK, deny-all `firestore.rules`, and an emulator block in `firebase.json` (port 8080). Java is not installed locally, and CI runs `nx run-many -t lint test build e2e` with no emulator.

## Desired End State

Two new suites run in the existing CI gate:
- **Rules suite** (`npx nx test firestore-rules-tests`): locks the deny-all baseline.
- **Browser suite** (`npx nx e2e erc-mission-control-offline-e2e`): runs in Chromium and mobile WebKit. It writes a probe while Firestore is blocked, reloads, sees the write still pending, unblocks, and confirms the doc reached the emulator.

A `data-access` library gives S-02 a ready Firestore client with the persistent offline cache.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Where offline is proven | Playwright + probe page in an `emulator` build | Only a real browser has IndexedDB, so only it can prove "survives a reload". |
| How the probe write passes deny-all | Test-only `firestore.e2e.rules` in `firebase.e2e.json`, `demo-` project | Production rules never loosen; `demo-` projects can't be deployed. |
| Java | Install JDK 21 locally, documented in AGENTS.md | Same tests locally and in CI; fast loop for delicate code. |
| CI wiring | New Nx projects picked up by the existing `run-many`; `setup-java` step | One gate; a red rules or offline test blocks merge. |
| Browsers | Chromium + iPhone-profile WebKit | The two engines judges' phones actually use. |
| Outage simulation | Abort Firestore requests (not `setOffline`) | Keeps the app shell loadable on reload; there's no service worker yet. |
| Parallel safety | e2e emulator on 8180, emulator build in its own dist folder on port 4300 | `run-many` runs suites in parallel. |

## Scope

**In scope:** rules test project and deny-all tests; `firebase` + `@firebase/rules-unit-testing`; `data-access` lib with the persistent-cache Firestore provider; `emulator` build configuration; `/__sync-probe` page (emulator build only); offline e2e project; CI `setup-java`; AGENTS.md; removing the Nx welcome boilerplate.

**Out of scope:** cold-start offline (service worker), real role and ownership rules (S-01), Auth emulator, production Firebase web config, judge-facing sync indicator (S-02), Firefox and desktop Safari offline runs.

## Architecture / Approach

`firestore.rules` → rules suite (Vitest in Node via `@firebase/rules-unit-testing`, inside `firebase emulators:exec`, port 8080).
App `emulator` build → `provideFirestoreClient` (persistent local cache + emulator connect) → `/__sync-probe` page (pending/synced from snapshot metadata) ← Playwright, which routes and aborts emulator traffic and checks the server through emulator REST (port 8180, `firestore.e2e.rules`).

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Rules test suite on the emulator | Toolchain proven + deny-all tests in CI | Java/emulator setup in CI |
| 2. Offline-capable Firestore client and sync probe page | `data-access` lib, `emulator` build, probe page | Leaking probe or emulator wiring into the production build |
| 3. Offline sync e2e | Browser proof of "no lost scores" in Chromium + mobile WebKit | WebKit IndexedDB flakiness; SDK reconnect backoff timing |

**Prerequisites:** JDK 21 installed locally (`sudo apt install openjdk-21-jre-headless`).
**Estimated effort:** ~3 sessions, one per phase.

## Open Risks & Assumptions

- Assumes aborting emulator requests makes the SDK keep writes pending in the same way as a real network drop. The REST check guards against false positives.
- WebKit's IndexedDB in Playwright may need CI retries; `retries: 2` in CI is planned.
- Cold-start offline (opening the app with no network) remains unproven until a service worker exists. Flag this when planning S-02.

## Success Criteria (Summary)

- A rules loosening or a missing persistent cache turns CI red.
- The offline scenario passes in both phone engines on every CI run.
- The production build is unchanged in behaviour: no probe page, no Firebase initialization.
