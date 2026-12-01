---
starter_id: angular
package_manager: npm
project_name: erc-mission-control
hints:
  language_family: js
  team_size: solo
  deployment_target: self-host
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
