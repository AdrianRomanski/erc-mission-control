---
change_id: ui-tokens-auth-views
title: Design tokens and shared UI for the login, home and no-access views
status: impl_reviewed
created: 2026-12-22
updated: 2026-12-22
archived_at: null
---

## Notes

Opened from `/10x-ui` (pre-audit 2026-12-22).

- **Views:** login, home, no-access (`apps/erc-mission-control/src/app/{login,home,no-access}/`).
  Deliberate deviation from the one-view rule: the three views are tiny and share the page
  shell and the Sign out button; separate changes would repeat the same token block three times.
- **Out of scope:** `sync-probe` (test-only, emulator build).
- **Contract variant:** no design system — introducing the contract is the change.
  - Values: CSS custom properties in `apps/erc-mission-control/src/styles.scss` (`:root`), role-named.
  - Components: shared SCSS/standalone components under `apps/erc-mission-control/src/app/ui/`.
  - No new dependency (no Tailwind, no Angular Material). Light theme only; the app has no dark mode.
- **Pre-audit scan:** 12 hardcoded-value hits (login 9, home 2, no-access 1). Target: 0.
