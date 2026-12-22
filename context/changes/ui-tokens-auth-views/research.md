---
date: 2026-12-22T12:17:39+01:00
researcher: Claude (claude-opus-5-5) for adrian-romanski
git_commit: dc23c99
branch: main
repository: erc-mission-control
topic: "Design-system contract audit of the login, home and no-access views"
tags: [research, ui, design-tokens, login, home, no-access, accessibility, angular]
status: complete
last_updated: 2026-12-22
last_updated_by: Claude (claude-opus-5-5)
---

# Research: Design-system contract audit of the login, home and no-access views

**Date**: 2026-12-22T12:17:39+01:00
**Researcher**: Claude (claude-opus-5-5) for adrian-romanski
**Git Commit**: dc23c99 (working tree has uncommitted `.claude/` skill files; app sources unchanged)
**Branch**: main
**Repository**: erc-mission-control

## Research Question

Two-way `/10x-ui` audit of the three auth views (`login`, `home`, `no-access`):

- Where do style values and shared components live, and which views read them?
- For each literal in the views, which role token or shared component should cover it?
- Which tests constrain a restyle?
- Where can a "no literal colours in views" guard hook into lint/CI?

The output is the `## Charges` list for `/10x-plan`. The scope and contract variant are in `change.md`.

## Summary

There is no design system. `apps/erc-mission-control/src/styles.scss:1` holds only the generator comment. No inspected file under `apps/erc-mission-control/src/` contains `var(--`, `:root`, `@use` or `@import`, and there is no shared component directory. Each of the three views has its own SCSS file with literal colours and its own copy of the page shell.

The hardcoded-value scan (the `/10x-ui` regex) finds **12 hits**, all `#hex`:

| View | Hits | Anchors |
| --- | --- | --- |
| `login/login.scss` | 9 | `:19,37,43,56,57,66,71,72,73` |
| `home/home.scss` | 2 | `:28,33` |
| `no-access/no-access.scss` | 1 | `:19` |
| `.html` templates | 0 | |

The audit produced **5 charges**:

1. missing tokens
2. missing shared button and page shell
3. states: focus, hover, and field error semantics
4. a blank page at boot (accidental architecture)
5. no guard rule or check

In the 4 unit specs and 2 e2e specs inspected, interactions and assertions use `data-testid`; the exceptions are two tag queries (`router-outlet` in `app.spec.ts:17` and `section` in `home.spec.ts:40`). A restyle is safe if three conditions hold:

- the testid, `disabled` and `type` stay on the **native `<button>`/`<input>`**
- home keeps exactly one `<section>`
- the Google button text stays exactly "Sign in with Google"

oxlint cannot read `.scss`. A guard therefore needs its own `nx:run-commands` target that the `lint` target depends on.

## Charges

Each charge has a file:line anchor and the effect on the user. The fix direction is input for `/10x-plan`, not a decision.

### C1 — Missing tokens: the same roles are written as different literals in each file

- **Evidence.** The literals and the role token each one should become:

  | Literal | Where | Role token |
  | --- | --- | --- |
  | `#555` muted text | `login.scss:19`, `login.scss:66`, `home.scss:28`, `no-access.scss:19` (4 places) | `--color-text-muted` |
  | `#999` | `login.scss:37` (input border), `home.scss:33` (dashed section border) | `--color-border` |
  | `#b00020` | `login.scss:43` (error) | `--color-danger` |
  | `#1a237e` primary | `login.scss:56,71,73` | `--color-primary` |
  | `#fff` | `login.scss:57` (on-primary), `login.scss:72` (surface) | `--color-on-primary`, `--color-surface` |

  Non-colour literals also repeat with no scale behind them:
  - radius `0.375rem` (`login.scss:38,55`) and `0.5rem` (`home.scss:34`)
  - `font-family: system-ui, sans-serif` (`login.scss:9`, `home.scss:9`, `no-access.scss:9`)
  - three different `h1` sizes: `1.5rem` (`login.scss:14`), `1.25rem` (`home.scss:22`, `no-access.scss:14`)
- **User effect.** The primary colour exists only on login (`login.scss:56`). A judge who signs in moves from an indigo, styled screen to a browser-default screen on home and no-access. The app has no consistent visual identity between the first and second screen.
- **Global side effect.** `styles.scss` is empty, so `body` keeps the browser's 8px margin and serif font outside each view's container. The views set `font-family` only on their own root element (`login.scss:9`, `home.scss:9`, `no-access.scss:9`).

### C2 — Missing shared component: three button styles and three copies of the page shell

- **Evidence.**
  - Login styles all its buttons through a bare `button {}` element selector. The submit button is full-width indigo (`login.scss:50-62`). `.login__google` overrides it as an outline variant (`login.scss:70-74`).
  - The "Sign out" button on home (`home.html:7`, `home.scss:46-50`) and on no-access (`no-access.html:9`, `no-access.scss:22-25`) has padding only: the browser's default grey button.
  - The page shell (`max-width`, `margin: 0 auto`, `padding`, `font-family`) is written three times: `login.scss:5-10`, `home.scss:5-10`, `no-access.scss:5-10`.
- **User effect.** The same kind of action looks different on each screen. "Sign out" is the one destructive action a judge can take on home, and it is styled as an unstyled browser control beside nothing else.
- **Fix direction.** A shared button (primary / secondary-outline / quiet) and a page-shell component or class under `src/app/ui/`, fed by C1's tokens.
  - Constraint T1 below: the button must be an attribute directive or class on a native `<button>` (e.g. `button[appButton]`), not a wrapper element.

### C3 — States: browser-default focus, no hover, and error hints inside the label

- **Evidence.**
  - None of the three SCSS files contains a `:hover`, `:focus` or `:focus-visible` rule (grep over `login.scss`, `home.scss`, `no-access.scss`). Focus therefore falls back to the browser's default outline. That outline is not token-driven, and against the indigo button (`login.scss:56`) its contrast depends on the browser.
  - Disabled is shown only as `opacity: 0.6` (`login.scss:59-61`).
  - The inputs stay editable while sign-in is pending: only the buttons bind `[disabled]="pending()"` (`login.html:37,47`).
  - The field hints `<small class="login__hint">` sit **inside** the `<label>` (`login.html:15-17`, `login.html:28-30`). The label's accessible name is its text content, so when the hint shows the input's name becomes "Email Enter a valid email." instead of "Email".
  - The inputs carry no `aria-invalid` or `aria-describedby` (`login.html:8-14,22-27`).
  - The error colour is the only visual difference between a hint and normal text (`login.scss:41-44`).
  - The form-level error has `role="alert"` (`login.html:34`). That part is correct.
- **User effect.**
  - A keyboard or switch user gets an inconsistent focus ring.
  - A screen-reader user hears the error merged into the field name, and is not told that the field is invalid.
  - On a phone in sunlight, an error shown by colour alone is easy to miss.
- **7-state coverage today:**

  | State | Login | Home / no-access |
  | --- | --- | --- |
  | default | ✓ | ✓ |
  | hover | ✗ | ✗ |
  | focus-visible | browser default | browser default |
  | disabled | opacity only | N/A: no disabled control |
  | error | partial (see above) | N/A |
  | empty | N/A: the form is its own empty state | not applicable: home always has a role here, see C4 |
  | loading | button label "Signing in…" (`login.html:38`) | see C4 |

### C4 — Accidental architecture: blank page while the session resolves

- **Evidence.**
  - Every route uses `canMatch` guards that first `await session.ready()` (`auth.guards.ts:9,24,39`).
  - `ready()` waits for three things in order (`auth-session.ts:100-111`):
    1. `authStateReady()`
    2. the first `onIdTokenChanged` emission
    3. the role lookup `getIdTokenResult` (`auth-session.ts:182-184`), which can call the network
  - Meanwhile `app.html:1` renders only `<router-outlet>`, and nothing else is on screen.
  - `AuthStatus` has a `'loading'` member (`auth-session.ts:6`), and `status` starts as `'loading'` when Firebase is configured (`auth-session.ts:53`). No component reads it: a grep for `loading` in non-spec files under `src/app` finds only those two lines.
- **User effect.** A judge opening the app on slow venue Wi-Fi sees a white page until the token round-trip ends. The same happens on any direct link or reload. That looks like a crash at the moment they need to start scoring.
- **Other entry points checked:**
  - Logged out: any URL ends at `/login` (`app.routes.ts:25`, `auth.guards.ts:15-16`).
  - Signed in with no role: `/no-access` with copy for that case (`no-access.html:5-8`).
  - Signed in but the role can't be resolved offline: `/no-access` with the `needsConnection` copy (`no-access.html:2-4`).
  - None of these show raw JSON or an empty frame once the guard settles.
- **Smaller related item.** The tab title is the slug `erc-mission-control` (`index.html:5`), not the product name "ERC Mission Control" that login shows (`login.html:2`).

### C5 — No guard: nothing stops the next slice from adding literals again

- **Evidence.**
  - `AGENTS.md` has no UI or styling section. Its only style rule is "styles in SCSS" (`AGENTS.md:40`).
  - `CLAUDE.md` holds only the 10x block and the git rules.
  - Neither file invites one-off values, so there is no rule to remove.
  - The `lint` target is the inferred `@nx/oxlint:lint`, which reads only JS/TS-family files, so `.scss` and external `.html` templates are not linted.
  - There is no stylelint, husky, lint-staged or pre-commit hook.
  - CI runs `npx nx run-many -t lint test build e2e` (`.github/workflows/ci.yml:47`).
- **User effect.** This is indirect. S-02 (probing scoring) is the next view on the roadmap, and with no rule and no check it will copy literals from these files again. That puts back the inconsistency C1 removes.
- **Hook options found:**
  - (a) A `nx:run-commands` target in `apps/erc-mission-control/project.json`, wired through `"lint": { "dependsOn": [...] }`.
  - (b) The same `dependsOn` in `nx.json` `targetDefaults`.
  - The pattern already exists: `apps/functions/project.json:31-38` (a `run-commands` target) and `:59-64` (a `nx:noop` `test` that depends on it).
  - Unverified: that a `dependsOn` in project.json merges into the inferred oxlint target. Nx documents the merge, but it was not run here.

## Detailed Findings

### Test constraints on the restyle

Inspected: `login.spec.ts`, `home.spec.ts`, `no-access.spec.ts`, `app.spec.ts`, `apps/erc-mission-control-e2e/src/example.spec.ts`, `apps/erc-mission-control-offline-e2e/src/sign-in.spec.ts`. Apart from the two tag queries in T2 and T4, they select by `data-testid`. None of them uses getByRole, getByLabel, label text, CSS classes or hint text, and no screenshot test exists anywhere in the repo.

| ID | Constraint | Anchors |
| --- | --- | --- |
| T1 | Unit specs `.click()` the native button and read `.disabled` on the element that has the testid. Only a native submit button fires `ngSubmit`. The testid, `type` and `[disabled]` must stay on the native `<button>`. | `login.spec.ts:39,50,63,67,72,98,102-110,119,169`; e2e `sign-in.spec.ts:22-24,61,203` |
| T2 | `expect(el.querySelectorAll('section')).toHaveLength(1)`: a page shell or header must not use `<section>`. | `home.spec.ts:40` |
| T3 | Google button text must stay exactly "Sign in with Google", so no icon text and no visually-hidden extras inside it. | `login.spec.ts:85` |
| T4 | `app.spec.ts` renders `App` with only `provideRouter([])` and expects a `router-outlet`. A boot loader in `App` must keep the outlet in the DOM. `AuthSession` falls back to `signedOut` without a Firebase config, so a loader keyed on `'loading'` is not shown there. | `app.spec.ts:17`, `auth-session.ts:49-53` |
| T5 | The offline e2e reload tests assert that no navigation to `/login*` happens after a reload. A loader that does not change the guards keeps them passing. | `sign-in.spec.ts:166-194` |
| T6 | Moving hints out of `<label>` and adding `aria-*` breaks nothing. Those behaviours are untested, so new specs are needed to keep them. | — |

- `no-access.spec.ts:36,46` uses `toContain` on the `no-access` testid's text, so wrapping that content in a shell is safe.
- The offline e2e runs on chromium **and mobile-webkit (iPhone 13)** against the `emulator` build on port 4300 (`apps/erc-mission-control-offline-e2e/playwright.config.mts`). That suite is the natural place for a screenshot gate. The default e2e (`example.spec.ts`) has no emulator and only reaches `/login`.

### Budgets and SCSS plumbing

- `anyComponentStyle` warns at 4 kB and fails at 8 kB (`apps/erc-mission-control/project.json:34-38`). The current files are far below that.
- Global styles come from `apps/erc-mission-control/src/styles.scss` only (`project.json:24`). `inlineStyleLanguage` is `scss` (`:17`).
- There is no `stylePreprocessorOptions`. Shared SCSS partials would need relative `@use` paths. Plain CSS custom properties need no import, because they cascade from `:root`.

## Code References

- `apps/erc-mission-control/src/styles.scss:1` — empty global stylesheet (token source to create)
- `apps/erc-mission-control/src/app/login/login.scss:5-74` — 9 literal colours; button and outline variant via bare `button {}`
- `apps/erc-mission-control/src/app/login/login.html:6-31` — hints inside `<label>`, no `aria-invalid`/`aria-describedby`
- `apps/erc-mission-control/src/app/home/home.scss:28,33,46-50` — muted/border literals, browser-default Sign out
- `apps/erc-mission-control/src/app/no-access/no-access.scss:19,22-25` — muted literal, browser-default Sign out
- `apps/erc-mission-control/src/app/app.html:1` — outlet only; no boot state
- `apps/erc-mission-control/src/app/auth/auth.guards.ts:9,24,39` — guards await `ready()`
- `apps/erc-mission-control/src/app/auth/auth-session.ts:6,53,100-111` — `'loading'` status exists, unread by UI
- `apps/erc-mission-control/src/index.html:5` — tab title is the slug
- `apps/erc-mission-control/project.json:17,24,34-38` — scss, global styles entry, component budget
- `.github/workflows/ci.yml:47` — CI target set
- `apps/functions/project.json:31-38,59-64` — run-commands + dependsOn pattern for a guard target

## Architecture Insights

- **Contract variant: "no design system".** Adding the contract is the change, so tokens come first.
  - CSS custom properties in `styles.scss` work with zero imports, because they cascade into Angular's emulated-encapsulation component styles.
  - Shared UI then lives in `src/app/ui/` as standalone pieces with the `app-` prefix (`AGENTS.md:40`).
- **The sign-out action is already shared logic.** `injectSignOut()` (`auth/sign-out.ts:20-31`) is used by home and no-access. Only its button markup and styles are duplicated.
- **Native `confirm()` for sign-out.** `sign-out.ts:8-14` uses it behind the `CONFIRM` token. Its look cannot be styled, and a styled dialog is out of scope here.

## Historical Context (from prior changes)

- `context/changes/judge-sign-in/plan.md:251` — "phone-first screens"; `:253-258` fixes the views' content and the stable testids. **Supported**: the current templates match.
- `context/changes/judge-sign-in/plan.md:221,244` — status is `'loading' | 'signedOut' | 'signedIn'` and the guards await `ready()`. No loading view was specified. **Partial**: the type now also has `'needsConnection'` (`auth-session.ts:6`).
- `context/changes/judge-sign-in/reviews/impl-review.md:80-88` (F5) — the "continues by itself once you're online" copy was fixed with a `visibilitychange` retry. The proposed "Try again" button on no-access was not built. That stays a candidate, outside this change.
- `context/foundation/prd.md:129-130` — sync state must be visible, and the full scoring flow must work on a phone screen. No PRD or foundation document records a decision on accessibility, contrast, fonts, brand colours or dark mode.

## Related Research

Not applicable: no other `research.md` exists under `context/changes/` or `context/archive/`.

## Open Questions

Decisions for `/10x-plan` or the user:

1. **Primary colour.** Keep `#1a237e` (deep indigo, from login) as `--color-primary`, or pick an ERC-aligned value? No brand source exists in the repo.
2. **Boot state form.** A loader in `App` keyed on `AuthSession.status() === 'loading'`, or one keyed on the router's first navigation? Both must keep `<router-outlet>` in the DOM (T4).
3. **Screenshot gate form.** A kitchen-sink route in the emulator build (same file-replacement trick as `sync-probe.routes.emulator.ts`), or `toHaveScreenshot` in the offline e2e? No visual tooling exists today.
4. **Guard check.** Add the scan as a `lint` dependency (C5), or keep it as an `AGENTS.md` rule only? It adds no new dependency either way.

Not verified in this research:

- The views were not rendered or screenshotted. The first screenshot belongs to the plan's first visual phase.
- No tests were run.
