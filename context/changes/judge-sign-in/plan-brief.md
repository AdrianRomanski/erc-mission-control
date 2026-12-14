# Judge Sign-in — Plan Brief

> Full plan: `context/changes/judge-sign-in/plan.md`

## What & Why

Roadmap S-01 (PRD FR-004): a judge signs in once on their device, stays signed in for the whole event, and lands on a role-aware home screen. An unauthenticated visitor sees only the login screen. Every judge-facing slice after this one needs an identity and a role, so this unblocks the north star (S-02).

## Starting Point

The app is an empty shell: one emulator-only `/__sync-probe` route, no Auth code, and Auth not enabled in the console. Production has no Firebase web config, yet the Firebase SDK sits in the initial bundle because of the `data-access` barrel, and the warning budget equals the error budget (1 MB). Firestore rules deny everything, and F-01 left a rules-test harness plus an emulator Playwright suite.

## Desired End State

On `erc-mission-control.web.app`, a seeded head judge signs in with email and password and sees their name, role and a role placeholder. They can sign out behind a confirm step, and they stay signed in across reloads, browser restarts and an offline reload. A user without a role sees a "No role assigned — contact the head judge" screen. Firestore is out of the initial bundle and the budget warning means something again.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Sign-in method | Email + password | Works without an inbox at the Mars Yard and maps directly to Admin SDK create/reset for S-10. |
| Role source | Auth custom claim `role` (`judge` / `taskMainJudge` / `headJudge`) | Locked in tech-stack.md; rules read it with no extra document reads. |
| Seeding until S-10 | Idempotent Node script (Admin SDK) in its own Nx project `seed-judges`, for emulator or prod; tested on a dedicated Auth emulator config with its own ports | No chicken-and-egg bootstrap identity; real seed files are gitignored (GDPR); no hub/logging port clash in parallel CI. |
| Home screen | One shell: name, role label, role placeholder, sign-out behind confirm | Proves role routing now; later slices fill the placeholders. |
| User without a role | Dedicated no-access screen | Fails closed and tells the head judge what to fix. |
| Persistence | IndexedDB (fallback localStorage); guards await `authStateReady()`; last verified role cached per uid in localStorage | FR-004 "stay signed in" including offline: `getIdTokenResult()` throws offline once the token expires, so the cached role carries the judge through. |
| Bundle | Firestore moved to the `libs/data-access/firestore/` secondary entry point; warning budget set from measurement, below 1 MB error | Closes the F-01 carry-over while the provider wiring is open anyway. |
| Testing | Auth emulator in the existing emulator e2e + rules tests + unit tests | Persistence across reload is the core of FR-004 and has to be tested automatically. |
| Rollout | Production in Phase 5, with a manual console gate; API key restricted and public sign-up disabled | First real login goes live, and S-02 builds on a live identity. |
| Google sign-in (added 2026-12-14) | Phase 6 after the deploy: invited judges only; the seed marks every email verified and allows password-less Google judges; popup on `authDomain` web.app; production linking check is the hard gate | In the emulator Google links onto a pre-created account but deletes the password of an unverified one; sign-up stays off in prod, so linking there still needs proof. |

## Scope

**In scope:** shared Firebase app + `AUTH` provider, Auth emulator ports, Firestore entry-point split, budget fix, role contract, seed script, per-role rules tests, `AuthSession` service, guards, login/home/no-access screens, Auth-emulator e2e (7 scenarios on chromium + mobile-webkit; the offline reload blocks the emulator origins, as in the existing offline-sync spec), and the production enable/config/seed/deploy.

**Out of scope:** invites, password-reset email and admin UI (S-10); task assignments; real role-scoped Firestore rules; service worker / cold-start offline; forced token refresh on claim change; sign-in providers other than email/password and Google; self-service Google sign-up; staging and CI deploy.

## Architecture / Approach

`provideFirebaseClient(config)` → `FIREBASE_APP` → `AUTH` (in the barrel) and `FIRESTORE` (secondary entry point, loaded only by lazy routes). `AuthSession` (signals) wraps `onIdTokenChanged`, reads the `role` claim from the ID token (falling back to the last verified role when offline), and maps sign-in errors. Functional `canMatch` guards route between `/login`, `/no-access` and the home `''`. Accounts and claims come from the `seed-judges` project (`tools/seed-judges`), run against the emulator in e2e and against production with ADC.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Firebase client + Auth foundation | Shared app, `AUTH`, Firestore split, emulator ports, restored budget | Secondary entry point vs ng-packagr-lite build |
| 2. Role claims + seed + rules tests | `JudgeRole` contract, idempotent seed script, per-role deny tests | Type stripping needs relative `.ts` imports and erasable syntax |
| 3. Sign-in UI | Session service, guards, login / home / no-access | Login flash on reload if guards don't await auth readiness |
| 4. Auth-emulator e2e | 7 FR-004 scenarios incl. offline reload | Offline-reload behaviour differs between chromium and webkit |
| 5. Production rollout | Email/Password on, web config, head judge seeded, deployed | Manual console step and local ADC credentials |
| 6. Google sign-in | Verified-email seed + Google judges, login button, sign-out copy, e2e, redeploy, production linking check | Production may refuse linking while sign-up is disabled (emulator can't show it) |

**Prerequisites:** F-01 and F-02 merged (done); Java 21 for emulators; owner access to the Firebase console and `gcloud` ADC for Phase 5.
**Estimated effort:** ~3–4 sessions across 6 phases.

## Open Risks & Assumptions

- Safari's storage eviction (7 days without interaction) could drop the session on iPads between event days; acceptable for v1, and noted for the venue drill.
- A claim change applies only after the user signs out and back in; acceptable until S-10 adds a forced refresh.
- Offline cold start (no cached app shell) remains unsupported until a service worker slice.
- Phase 6 depends on Firebase attaching a first Google sign-in to an admin-created account while sign-up is disabled; if the spike disproves it, Google needs a blocking function (Identity Platform) and a new decision.

## Success Criteria (Summary)

- A seeded judge signs in once on production and is still signed in after closing the browser and after an offline reload.
- Each role lands on its own home label; a role-less account sees only the no-access screen; signed-out visitors see only login.
- The production initial bundle has no Firestore, and the budget warning fires before the error.
