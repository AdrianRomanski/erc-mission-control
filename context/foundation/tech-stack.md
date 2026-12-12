---
starter_id: angular
package_manager: npm
project_name: erc-mission-control
hints:
  language_family: js
  team_size: solo
  deployment_target: firebase
  ci_provider: github-actions
  ci_default_flow: auto-deploy-on-merge
  bootstrapper_confidence: verified
  path_taken: custom
  quality_override: false
  self_check_answers:
    typed: true
    from_official_starter: true
    conventions: true
    docs_current: true
    can_judge_agent: true
  has_auth: true
  has_payments: false
  has_realtime: true
  has_ai: false
  has_background_jobs: true
---

## Why this stack

A solo developer building an invite-only judging app for about 20 judges over a 10-week after-hours budget needs a battle-tested, strongly conventional, typed framework, and the user explicitly chose Angular, which already lives in the repo as a client-side (no SSR) app inside an Nx monorepo they want to keep. Angular passes all four agent-friendly gates (typed, convention-based, popular in JS training data, current versioned docs) and its scaffolding confidence is verified, so no quality override was needed and the five-point self-check came back clean. Self-host was chosen as the deployment target, with GitHub Actions and auto-deploy on merge matching the CI already in the repo. Auth, realtime updates and background jobs (invite and notification emails) are in scope, and offline-first scoring with automatic sync is a hard requirement; Angular covers only the client, so the backend and data layer (for example a NestJS app in the same Nx workspace, or a hosted Postgres with auth, matching the user's PostgreSQL-leaning, mainstream preferences) remain an open decision to settle during bootstrapping.

## Backend & data layer decision (2026-12-08)

Settled by @context/foundation/infrastructure.md: **Firebase only — no NestJS, no PostgreSQL.** This supersedes the "self-host" target and the NestJS / hosted Postgres options above.

- **Hosting**: classic Firebase Hosting serves the Angular SPA (not App Hosting, which targets SSR).
- **Data**: Cloud Firestore in `europe-central2` (Warsaw), with web offline persistence (`persistentLocalCache`) as the offline-first scoring mechanism and realtime listeners for live updates.
- **Auth**: Firebase Auth; roles (judge / task main judge / head judge) as custom claims; invites and on-site access reset via Admin SDK in Cloud Functions.
- **Backend logic**: Cloud Functions 2nd gen on `nodejs24` as a TypeScript Nx project — privileged operations (account creation, approvals, overrides of approved scores, result aggregation, export, email via an external SMTP/API provider).
- **SDK**: modular `firebase` JS SDK directly; AngularFire has no stable Angular 22 release.

Why not NestJS + Postgres: placing a custom API in front of the data would forfeit Firestore's built-in offline sync, the PRD's hardest requirement, and force a hand-built outbox, conflict handling and realtime channel within a 10-week after-hours budget. Running Postgres alongside Firestore would create two sources of truth.

Guardrails against lock-in and rule sprawl: scoring formulas live in a shared Nx library used by both the app and Functions; all Firestore access goes through one data-access library; security rules stay limited to role and ownership checks. Revisit only if needs shift to public results, external integrations, or cross-edition reporting — and then prefer the Firestore → BigQuery export extension over adding Postgres.
