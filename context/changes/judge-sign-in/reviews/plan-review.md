<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Judge Sign-in Implementation Plan

- **Plan**: context/changes/judge-sign-in/plan.md
- **Mode**: Deep
- **Date**: 2026-12-14
- **Verdict**: REVISE → SOUND after triage (all findings fixed)
- **Findings**: 2 critical, 3 warnings, 1 observation

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | WARNING |
| Blind Spots | FAIL |
| Plan Completeness | WARNING |

## Grounding
7/7 paths ✓, 6/6 symbols ✓, brief↔plan ✓ (extra importer `sync-probe.spec.ts` not listed → F6)

## Findings

### F1 — Role read fails offline once the ID token is >1h old

- **Severity**: ❌ CRITICAL
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Critical Implementation Details; Phase 3 §1 AuthSession
- **Detail**: The plan claimed `getIdTokenResult()` reads a cached token offline. In @firebase/auth 1.13, the cache is used only while now < exp − 5 min; after that it calls securetoken and throws `auth/network-request-failed` offline. The user is restored, but the role isn't, so the judge is routed to /no-access at the Mars Yard.
- **Fix**: cache the last verified role per uid in localStorage and fall back to it only on network failure. With no cached role, show a `needsConnection` "Connect once to finish signing in" state. Clear the cached role on sign-out. Unit-test both paths.
- **Decision**: FIXED

### F2 — Secondary entry point inside src/ gets the wrong module id

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architectural Fitness
- **Location**: Phase 1 §2
- **Detail**: ng-packagr derives the module id from the folder path (discover-packages.js:158-163), so `src/firestore` would build as `…/data-access/src/firestore`, which doesn't match the alias.
- **Fix**: use `libs/data-access/firestore/{ng-package.json,src/index.ts}`; the primary never imports it, and the secondary imports the primary by package name.
- **Decision**: FIXED

### F3 — Offline-reload e2e scenario not feasible as written

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 4 §2 scenario 6
- **Detail**: `setOffline(true)` plus reload fails without a service worker, and the plan left the variant open.
- **Fix**: abort only the emulator origins (offline-sync.spec.ts:32-33 pattern), reload, and assert home.
- **Decision**: FIXED

### F4 — Seed tests' home and emulator ports undecided

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §2–3
- **Detail**: Parallel `emulators:exec` runs on firebase.json collide on the hub/logging ports (the `ac832a3` bug). The seed target also sat on the data-access lib.
- **Fix A ⭐ Recommended**: a `seed-judges` Nx project with `seed` and `test` targets; `firebase.seed-test.json` (auth 9299, hub 4430, logging 4530).
- **Fix B**: fold into firestore-rules-tests with `--only firestore,auth`.
- **Decision**: FIXED (Fix A)

### F5 — Seed script can't import roles via the path alias

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 2 §1–2
- **Detail**: Verified on Node 24.22: aliases are ignored, imports need the `.ts` extension, and enum/namespace are rejected.
- **Fix**: relative `.ts` import, erasable-only `roles.ts`, and a tools tsconfig with `allowImportingTsExtensions` + `noEmit`.
- **Decision**: FIXED

### F6 — Migration notes miss sync-probe.spec.ts

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Migration Notes; Phase 1 §2
- **Detail**: `sync-probe.spec.ts:2` imports FIRESTORE, and `firestore.spec.ts` tests `provideFirestoreClient`.
- **Fix**: list both in Phase 1 §2 and the Migration Notes.
- **Decision**: FIXED
