# Cloud Functions Runtime with Spend Alerts — Plan Brief

> Full plan: `context/changes/cloud-functions-runtime/plan.md`

## What & Why

Roadmap item F-02. Later slices need server-side privileged operations: invites and access reset (S-10), approval locking (S-11), overrides with notification (S-12) and export (S-14). Those must run in Cloud Functions, and Functions need the Blaze plan. This change builds the smallest working Functions setup, puts budget alerts in place before any spend is possible, and proves the deploy path with one harmless function.

## Starting Point

No backend code, no Node or esbuild Nx plugin, no `functions` block in `firebase.json`. Billing on `erc-mission-control` is off (`billingEnabled: false`). Two emulator-backed suites from F-01 already run in CI with Java 21.

## Desired End State

`apps/functions` builds into a self-contained, deployable `dist/apps/functions` (bundled `main.js` plus a generated `package.json`, Node 24). A `health` HTTP function in `europe-central2` passes unit tests and an emulator smoke test in CI. In production the project is on Blaze with EUR 5 and EUR 20 budget alerts, and `health` answers 200 at its production URL. The deploy is recorded in `deploy-plan.md`.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Build tooling | `@nx/esbuild` bundle + generated `package.json` | Inlines workspace libraries (the planned shared scoring library) so deploys never fail to resolve them. |
| First function | HTTP `health` (GET → 200, else 405), `maxInstances: 1` | Verifiable with plain `curl`; no data access, so a public URL is harmless. |
| Region / runtime | `europe-central2` / `nodejs24` | Same region as Firestore; runtime pinned in `infrastructure.md`. |
| Budget alerts | `gcloud billing budgets create` commands, run by you | Reproducible and recorded in `deploy-plan.md`; budgets only alert, they don't cap. |
| Deploy path | Manual `firebase deploy --only functions`, with your approval, logged | Matches the rule that production deploys need a human; CI auto-deploy stays parked. |
| Testing | Vitest unit test + emulator smoke test of the built bundle in CI | Catches packaging and bundling errors before deploy. |
| Emulator isolation | Separate `firebase.functions-test.json` (port 5101), `parallelism: false`, `demo-` project | No collisions with the Firestore emulators F-01 runs in CI. |

## Scope

**In scope:** `apps/functions` project, `health` function, unit and emulator smoke tests in CI, `firebase.json` functions block, Blaze upgrade, two budget alerts, first production deploy, `deploy-plan.md` and AGENTS.md updates.

**Out of scope:** callable functions, Auth, Firestore triggers, email provider, CI auto-deploy and deploy credentials, staging project and preview channels, monitoring beyond defaults.

## Architecture / Approach

`apps/functions/src/main.ts` sets global options (region, `maxInstances`) and exports `health`. `@nx/esbuild` builds `dist/apps/functions/{main.js, package.json}`. `firebase.json` `functions.source` points at that folder, and its predeploy step runs `nx build functions`. CI runs `nx test functions` (unit tests, then emulator smoke on port 5101 against the same built folder).

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Functions project and health function (emulator only) | Deployable bundle + tests in CI; mergeable before billing | The generated `package.json` missing `main`/`engines` or a dependency |
| 2. Blaze, budget alerts and first production deploy | Blaze on, 2 budgets, `health` live, audit trail | Human-only steps; first deploy needs several Google APIs enabled |

**Prerequisites:** Java 21 (already installed); for Phase 2, a billing account with a card and billing-admin rights for the budgets.
**Estimated effort:** ~2 sessions. Phase 2 is mostly waiting on the console and deploy steps.

## Open Risks & Assumptions

- The billing account may not be billed in EUR. In that case the budgets use the equivalent amounts in its currency, noted in `deploy-plan.md`.
- The first deploy may prompt to enable Cloud Build, Artifact Registry, Cloud Run and Eventarc. This is expected, and the deploy runs only after your approval.
- `parallelism: false` on `functions:test` serializes it in `run-many`, which makes CI slightly longer.

## Success Criteria (Summary)

- A broken bundle or missing runtime dependency turns CI red before any deploy.
- `curl` to the production `health` URL returns 200 from `europe-central2` on `nodejs24`.
- Both budget alerts exist, and the deploy is fully recorded in `deploy-plan.md`.
