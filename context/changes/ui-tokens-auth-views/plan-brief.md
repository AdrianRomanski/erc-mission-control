# Design tokens and shared UI for the auth views — Plan Brief

> Full plan: `context/changes/ui-tokens-auth-views/plan.md`
> Research: `context/changes/ui-tokens-auth-views/research.md`

## What & Why

The three screens every judge sees first (login, home, no-access) were built feature by feature:

- 12 literal colours, with primary and danger existing only on login
- a browser-default "Sign out" button on two screens
- no hover or custom focus states
- error hints that pollute the inputs' accessible names
- a white page while the session check runs

This change introduces the design-system contract (tokens plus shared components) and moves these views onto it before S-02 scoring copies the drift.

## Starting Point

- `styles.scss` is empty, and no component reads a CSS variable.
- Each view has its own SCSS with literals and its own copy of the page container.
- Tests select elements by `data-testid` on native elements. No visual tests exist.
- oxlint can't read `.scss`.

## Desired End State

- One token source (`:root` in `styles.scss`, role names) and two shared components in `src/app/ui/`.
- The three views read only those. The scan of `src/app` finds 0 literals.
- Controls have visible, token-driven hover, focus and disabled states, and login errors are announced correctly.
- A branded loader replaces the startup blank page.
- An emulator-only kitchen sink shows every state, and CI screenshots it on desktop and iPhone.
- Lint fails on a new literal colour, and `AGENTS.md` (now imported by `CLAUDE.md`) tells the next agent where to look.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Scope | Login, home and no-access in one change | Tiny views sharing a shell and Sign out; a deliberate deviation from the one-view rule | Research / user |
| Contract variant | Plain CSS custom properties plus repo components; no new dependency | The repo has no design system, so the smallest contract wins | Research |
| Primary colour | Keep `#1a237e` | No visual change on login, 13.2:1 against white, swappable later as one token | Plan (user) |
| Border token | `#767676` instead of `#999` | `#999` is 2.8:1 on white and fails the 3:1 non-text minimum | Plan |
| Button shape | `button[appButton]` attribute component | Keeps the native button, so `disabled`, `type="submit"` and the testids keep working (T1) | Plan |
| Startup loader | Shown until the first `NavigationEnd`/`NavigationError` | Covers auth, role lookup and the lazy chunk; ignores cancels from guard redirects | Plan (user) |
| Screenshot gate | Kitchen sink + login, `toHaveScreenshot`, chromium + mobile-webkit | Runs in CI's existing offline e2e; hover and focus captured by driving them | Plan (user) |
| Kitchen-sink exposure | Development and emulator builds only, through `fileReplacements` | Same pattern as sync-probe; never in the production bundle | Plan |
| Guard | `tools/ui-literals` check as a `lint` dependency + `AGENTS.md` UI section | A failing check beats a forgotten rule; no new dependency | Plan (user) |
| Rule loading | `@AGENTS.md` import in `CLAUDE.md`, outside the CLI block | `CLAUDE.md` doesn't load `AGENTS.md` today, so the rule would be invisible to Claude Code | Plan |

## Scope

**In scope:**
- tokens and base styles
- the button and page components
- migrating the three views
- hover, focus-visible and disabled states
- login error semantics
- the startup loader and tab title
- the kitchen sink, visual specs and baselines
- the guard tool and the agent rules

**Out of scope:**
- dark mode
- component libraries, Tailwind, stylelint
- a shared form-field component (left to S-02)
- disabling inputs while pending
- replacing `confirm()` for sign-out
- a no-access "Try again" button
- sync-probe styling
- brand work

## Architecture / Approach

`styles.scss :root` holds the values. `src/app/ui/` holds standalone attribute-selector components (`button[appButton]`, `main[appPage]`) whose `:host` styles read only tokens. The views compose those, and `App` adds a loader next to the always-present outlet. The kitchen sink is the single place where every state is visible. The gate screenshots it, and the guard keeps literals out of `src/app`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Tokens and global base | `:root` tokens, body and input base, `tokens.md`, tab title | The base input styles shift login before migration |
| 2. Shared components + kitchen sink | Button, page shell, `/__kitchen-sink` (development and emulator) | The kitchen-sink chunk leaks into production; the build check covers it |
| 3. Migrate the three views | Scan 12 → 0, existing tests green with no selector edits | Breaking T1/T2/T3 test constraints |
| 4. States | Hover, focus, disabled; login aria; startup loader; `states.md` | Loader timing around guard redirects |
| 5. Visual gate | `visual.spec.ts` + Linux baselines in CI | Font rendering differs between local Linux and the CI runner |
| 6. Guard | `ui-literals` check in lint, `AGENTS.md` UI rule, `CLAUDE.md` import | Nx merge of `dependsOn` into the inferred oxlint target |

**Prerequisites:** branch `feat/ui-tokens-auth-views`; Java 21 and the Firebase emulators for the offline e2e.
**Estimated effort:** about 2–3 sessions across 6 phases. Phases 1–3 are small, Phase 4 carries most of the logic.

## Open Risks & Assumptions

- If the screenshot baselines differ between the local machine and the GitHub runner because of fonts, regenerate them from the CI artefacts (`test-results`). Explain the delta and never update a baseline blindly.
- The plan assumes Nx merges a project-level `lint.dependsOn` into the inferred `@nx/oxlint` target. The fallback is `nx.json` `targetDefaults`.
- The regex guard can't catch named colours (`red`) or literals assembled in TypeScript. The `AGENTS.md` rule covers those.

## Success Criteria (Summary)

- A judge moving from login to home to no-access sees one consistent, accessible visual language, with visible focus, and never a white page at startup.
- `npx nx run-many -t lint test build e2e` is green, including screenshots on desktop and iPhone.
- Adding a literal colour to any app component fails lint, and the next agent is told where tokens and components live.

## Implementation Addenda

Changes made during implementation that the plan's phase blocks don't describe. The phase blocks are left unchanged; details are in `reviews/impl-review.md`.

- **Startup loader:**
  - A static copy in `index.html` paints the loader before the JS bundle arrives. It is kept in sync with the component by a parity spec, which is why `tsconfig.spec.json` now includes `node` types.
  - The loader styles are global in `styles.scss`.
  - `ui/loader.ts` is a shared component.
  - The loader is a fixed full-screen overlay.
  - It ignores only redirect and superseded cancels; any other cancel or a skipped navigation ends boot (review F1).
- **Tokens:**
  - New token `--color-primary-tint`, the hover tint for secondary and quiet buttons.
  - A base style for `input:disabled`.
  - A disabled quiet button keeps a transparent background.
  - The token table moved to `context/foundation/ui-tokens.md` (review F3).
- **Visual gate:**
  - `threshold: 0.05`, because the default 0.2 missed a change to the primary token.
  - The focus screenshot captures the whole button row, so the focus ring isn't clipped.
- **Literal-colour check:**
  - Also scans `[ngStyle]` / `[attr.style]`, inline `template:`, `host:` style keys and `<style>` blocks.
  - Skips SCSS selectors, comments, `@extend` and `&#` entities.
  - Exits with code 2 on a usage error (reviews F2, F4).
- **AGENTS.md:** a sixth UI rule on the screenshot gate.
- **Font** (decided 2026-12-22, after the PR's first CI run):
  - Noto Sans is bundled in `src/fonts/` (SIL OFL 1.1) and is now the first entry in `--font-sans`.
  - **Why:** `system-ui` resolved to a different font on the GitHub runner, so all 10 screenshots differed by a few pixels in size.
  - **Effect:** judges' devices now share one typeface too.
  - **Gate:** the visual spec fails if text is not rendered in Noto Sans.
