# Design tokens and shared UI for the auth views — Implementation Plan

## Overview

Introduce the design-system contract the app does not have yet, and move the three auth views (login, home, no-access) onto it:

- role-named CSS custom properties in `styles.scss`
- two shared components in `src/app/ui/`
- the 7-state matrix, plus a startup loader that replaces today's blank page
- a screenshot gate in CI
- a guard that stops the next slice (S-02 scoring) from bringing literal colours back

This is the `/10x-ui` contract variant "no design system": introducing the contract is the change. The audit and charges C1–C5 are in `research.md`.

## Current State Analysis

- **No token source.** `apps/erc-mission-control/src/styles.scss:1` holds only the generator comment. No `var(--`, `:root`, `@use` or `@import` exists under `src/`.
- **12 literal colours** in the scan: `login.scss` ×9, `home.scss` ×2, `no-access.scss` ×1 (research C1).
  - The only "primary" (`#1a237e`) and "danger" (`#b00020`) colours live in `login.scss:43,56,71,73`.
- **No shared components.**
  - Login styles all its buttons through a bare `button {}` selector (`login.scss:50-74`).
  - "Sign out" is the browser-default button on home (`home.scss:46-50`) and no-access (`no-access.scss:22-25`).
  - The page shell is copied three times (`login.scss:5-10`, `home.scss:5-10`, `no-access.scss:5-10`).
- **States.**
  - There are no `:hover` or `:focus-visible` rules.
  - Disabled is shown as `opacity: 0.6` only.
  - Login's field hints sit inside `<label>`, which pollutes the inputs' accessible names (`login.html:15-17,28-30`), and no `aria-invalid`/`aria-describedby` is set.
- **Blank page at startup.**
  - `app.html:1` is only `<router-outlet>`, and every route guard awaits `session.ready()` (`auth.guards.ts:9,24,39`).
  - The tab title is the slug (`index.html:5`).
- **No guard.**
  - oxlint does not read `.scss` or external templates.
  - `AGENTS.md` has no UI section.
  - `CLAUDE.md` does not import `AGENTS.md`.

## Desired End State

- `styles.scss` holds the only colour values in the app, under role names. Every view and shared component reads them through `var(--…)`.
- `src/app/ui/` holds `button[appButton]` and `main[appPage]`, and all three views use them.
- The hardcoded-value scan over `apps/erc-mission-control/src/app/` returns **0** hits.
- Each control has a visible, token-driven hover state and focus-visible ring.
- Disabled controls look and behave disabled and stay readable.
- Login errors are announced with their field and don't rely on colour alone.
- While the first navigation is pending, users see a branded loader instead of a white page.
- An emulator-only `/__kitchen-sink` page shows every component in every applicable state.
- `toHaveScreenshot` specs on the kitchen sink and the login view run in CI on chromium and mobile-webkit.
- `npx nx lint erc-mission-control` fails if a literal colour is added under `src/app/`.
- `AGENTS.md` tells the next agent where tokens and components live, and `CLAUDE.md` imports `AGENTS.md`.

Verify with the CI gate `npx nx run-many -t lint test build e2e` plus the screenshots listed under each phase.

### Key Discoveries:

- Tests pin `data-testid`, `disabled` and `type="submit"` to the native `<button>`:
  - `login.spec.ts:39,50,63,67,72,98,102-110,119,169`
  - e2e `sign-in.spec.ts:22-24,61,203`
  - A wrapper component would break them. An attribute-selector component (`button[appButton]`) keeps the native element.
- `home.spec.ts:40` expects exactly one `<section>`. The page shell must not render a `<section>`.
- `login.spec.ts:85` expects the Google button's text to be exactly "Sign in with Google".
- `app.spec.ts:17` renders `App` with `provideRouter([])` and expects a `router-outlet`. TestBed starts no initial navigation, so a first-navigation loader stays visible in that spec. The outlet must stay in the DOM next to the loader.
- Test-only routes enter only the emulator build, through `fileReplacements` (`apps/erc-mission-control/project.json:53-63`, `sync-probe.routes.emulator.ts`). esbuild would emit the chunk even behind an `environment` flag (`sync-probe.routes.ts:3-9`).
- The offline e2e already serves the emulator build on `:4300`, with chromium and mobile-webkit (iPhone 13) projects (`apps/erc-mission-control-offline-e2e/playwright.config.mts`). CI runs it through `ci.yml:47`.
- Tool pattern: `tools/seed-judges/project.json`. It runs `.ts` directly with `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON`, and its `test` target is a `nx:run-commands` vitest run with `vitest.config.mts` (`environment: 'node'`).

## What We're NOT Doing

- **Dark mode.** The app has none. Tokens are light-only, and `color-scheme: light` is declared.
- **A component library or Tailwind.** No new runtime or dev dependency: no Angular Material, CDK, Tailwind or stylelint.
- **A shared form-field component.** Login is the only form today. Input base styles go into the global base layer. S-02 (scoring form) extracts a field component when a second form exists.
- **Disabling the login inputs while sign-in is pending.** Only the buttons are disabled today (`login.html:37,47`). Disabling reactive-form controls changes `getRawValue`/validity semantics, so this is deferred.
- **Replacing the native `confirm()` for sign-out** (`auth/sign-out.ts:8-14`), or adding a "Try again" button on no-access (impl-review F5). Both are behaviour changes outside this restyle.
- **Restyling `sync-probe`.** It is test-only. It must still pass the guard, and it has no styles, so it already does.
- **Brand work.** `#1a237e` stays the primary colour (user decision). Swapping it later is a one-token change.
- **A responsive matrix.** Checks cover desktop and one mobile width (iPhone 13, 390 px) only.

## Implementation Approach

The phases follow the `/10x-ui` order: **values → components → views → states → gate → guard**.

- Tokens go first, so every later edit has something to reference.
- Components come before views, so each view migrates in one pass.
- States come after the views read tokens, so hover, focus and disabled are written once in the shared components and the global base layer, not per view.
- The kitchen sink is created in Phase 2, so every later visual phase can screenshot all states in one place.
- The gate and the guard close the change, so they lock in a finished state.

Every visual phase (1–4) ends with a desktop and an iPhone-13-width screenshot of the touched views and the kitchen sink. Each phase also re-runs the scan:

```bash
grep -rnE '#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(' apps/erc-mission-control/src/app --include='*.scss' --include='*.html' | grep -vE '\s#[a-zA-Z][a-zA-Z0-9]*[ >]' | wc -l
```

The count must not go up from one phase to the next. It reaches 0 at the end of Phase 3.

## Critical Implementation Details

- **Attribute-selector components.** `button[appButton]` and `main[appPage]` are standalone components whose template is just `<ng-content />`, styled through `:host` with emulated encapsulation. They must never bind `type`, `disabled` or `data-testid` on the host. The consuming template keeps those, so the unit specs and e2e keep working against the native element.
- **Hover and focus can't be shown statically.** The kitchen sink shows default, disabled, error, empty and loading as static examples. The gate captures hover with `locator.hover()` and focus-visible with keyboard `Tab`, each as a separate element screenshot. Don't add test-only "forced state" classes to production CSS.
- **Loader timing.** "First navigation ended" means the first `NavigationEnd`, `NavigationCancel` or `NavigationError` from `Router.events`. A guard redirect (`/` → `/login`) produces a cancel followed by a new navigation. Hide the loader on the first `NavigationEnd` or `NavigationError` only, otherwise the white gap comes back between the cancel and the redirected route. The spinner respects `prefers-reduced-motion`, and the screenshot gate relies on Playwright's default `animations: 'disabled'`.

## Phase 1: Tokens and global base

### Overview

Create the token source and a global base layer. Don't edit the views yet, so this phase changes how the views look only through `body` and base input defaults.

### Changes Required:

#### 1. Token block and base layer

**File**: `apps/erc-mission-control/src/styles.scss`

**Intent**: Become the single source of colour, spacing, radius, type and focus values, under role names. Add a minimal base: reset the body margin, set font, text colour and background from tokens, make controls inherit the font, and give inputs a token-driven base with an `[aria-invalid='true']` look.

**Contract**:

- `:root` custom properties. Each colour value carries its source:

  | Token | Value | Source / note |
  | --- | --- | --- |
  | `--color-bg` | `#ffffff` | |
  | `--color-surface` | `#ffffff` | |
  | `--color-text` | `#1b1b1f` | |
  | `--color-text-muted` | `#555555` | from `login.scss:19` |
  | `--color-border` | `#767676` | replaces `#999`, which is 2.8:1 on white and fails the 3:1 non-text minimum |
  | `--color-primary` | `#1a237e` | from `login.scss:56` |
  | `--color-primary-hover` | `#283593` | |
  | `--color-on-primary` | `#ffffff` | |
  | `--color-danger` | `#b00020` | from `login.scss:43` |
  | `--color-disabled-bg` | | text on it must stay at least 4.5:1 |
  | `--color-disabled-fg` | | text on it must stay at least 4.5:1 |
  | `--color-focus-ring` | | |

  Other tokens:
  - `--focus-ring-width`, `--focus-ring-offset`
  - `--space-1` … `--space-6` (0.25 / 0.5 / 0.75 / 1 / 1.5 / 2 rem)
  - `--radius-sm` (0.375rem), `--radius-md` (0.5rem)
  - `--font-sans` (`system-ui, sans-serif`)
  - `--text-sm` / `--text-md` / `--text-lg` / `--text-xl` (0.875 / 1 / 1.25 / 1.5 rem)
  - `--control-min-height` (2.75rem, a 44 px tap target)
- Base rules:
  - `color-scheme: light`
  - `body { margin: 0; … }`
  - `button, input { font: inherit }`
  - text-like `input`s: border, radius, padding, min-height
  - `input:focus-visible`: ring from the focus tokens
  - `input[aria-invalid='true']`: `--color-danger` border
- A comment above the block names `context/changes/ui-tokens-auth-views/tokens.md` as the record of where the values came from.

#### 2. Value record

**File**: `context/changes/ui-tokens-auth-views/tokens.md`

**Intent**: Keep the raw values and their sources in the repo, so the next session doesn't invent them again.

**Contract**: a table with token, value, source (the literal and file:line it replaced, or "new"), and contrast against its usual background.

#### 3. Tab title

**File**: `apps/erc-mission-control/src/index.html`

**Intent**: The tab should show the product name, not the slug (research C4).

**Contract**: `<title>ERC Mission Control</title>`.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx test erc-mission-control`
- Production build passes within budgets: `npx nx build erc-mission-control`
- No `#hex`, `rgb(` or `hsl(` outside the `:root` block in `styles.scss`: a `grep -nE` check over the lines after the block returns nothing

#### Manual Verification:

- Login, home and no-access at desktop and 390 px: the body has no 8 px white frame, and the text is sans-serif everywhere, including outside each view's container
- Every colour token's contrast is recorded in `tokens.md`: text tokens at least 4.5:1 on `--color-bg`, `--color-border` at least 3:1

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before proceeding.

---

## Phase 2: Shared components and kitchen sink

### Overview

Add the two shared components and an emulator-only page that renders them. The views don't use them yet.

### Changes Required:

#### 1. Button

**File**: `apps/erc-mission-control/src/app/ui/button.ts` (+ `button.scss`, `button.spec.ts`)

**Intent**: One button for the whole app, keeping the native `<button>` element so forms, `disabled`, `type` and the test selectors keep working.

**Contract**:
- Standalone component, `selector: 'button[appButton]'`, template `<ng-content />`.
- Input `variant: 'primary' | 'secondary' | 'quiet'` (default `primary`) and boolean input `block` (full width).
- `:host` styles read only tokens: min-height `--control-min-height`, radius, padding, font. The variants:
  - primary: `--color-primary` / `--color-on-primary`
  - secondary: `--color-surface` background, with a `--color-primary` border and text
  - quiet: no border, `--color-primary` text
- It never binds `type`, `disabled` or `data-testid`.
- Spec:
  - each variant sets its host class
  - a native `disabled` attribute set by the consumer is still on the element
  - `type="submit"` inside a `<form>` still fires `ngSubmit`

#### 2. Page shell

**File**: `apps/erc-mission-control/src/app/ui/page.ts` (+ `page.scss`, `page.spec.ts`)

**Intent**: Replace the three copied page containers with one.

**Contract**:
- Standalone component, `selector: 'main[appPage]'`, template `<ng-content />`.
- Input `width: 'narrow' | 'wide'`: narrow is `24rem` (login, no-access), wide is `40rem` (home). Content is centred and padded with space tokens.
- Must not render a `<section>`. The spec asserts the max-width class for each width.

#### 3. Kitchen sink (emulator and development builds only)

**Files**:
- `apps/erc-mission-control/src/app/kitchen-sink/kitchen-sink.ts` (+ `.html`, `.scss`, `.spec.ts`)
- `kitchen-sink.routes.ts` (exports `[]`)
- `kitchen-sink.routes.emulator.ts`
- `apps/erc-mission-control/project.json`
- `apps/erc-mission-control/src/app/app.routes.ts`

**Intent**: One page that shows every shared component and input state at once. It serves as review evidence and as the screenshot gate's target.

**Contract**:
- Route `__kitchen-sink`, no guard, spread into `appRoutes` before `'**'` the same way as `syncProbeRoutes`.
- The `.emulator.ts` replacement is added to the `emulator` **and** `development` configurations' `fileReplacements`, so `nx serve` can show the page. Production keeps the empty file.
- The page shows, in labelled rows:
  - button: each variant, default and disabled; a "loading" example with the `Signing in…` label
  - text input: default, disabled, and invalid with its hint
  - the form-level error message
  - the startup loader (added in Phase 4)
- Each row has a `data-testid` the gate can target, e.g. `ks-buttons`, `ks-inputs`.
- Its SCSS uses tokens only, so the guard checks it too.
- The spec renders the page and asserts each row exists.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including the new specs: `npx nx test erc-mission-control`
- Production build passes, and its output has no kitchen-sink chunk: `npx nx build erc-mission-control && ! grep -rl 'kitchen' dist/apps/erc-mission-control/browser`
- Emulator build passes: `npx nx build erc-mission-control --configuration=emulator`
- Lint passes: `npx nx lint erc-mission-control`

#### Manual Verification:

- `/__kitchen-sink` on `nx serve` at desktop and 390 px: every row renders, and the button variants are distinguishable
- `/__kitchen-sink` is not reachable in the production build: it redirects to `/` and then `/login`

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before proceeding.

---

## Phase 3: Migrate the three views

### Overview

Login, home and no-access use the tokens and the shared components. The scan drops from 12 to 0, and all existing tests stay green without edits to their selectors.

### Changes Required:

#### 1. Login

**Files**: `apps/erc-mission-control/src/app/login/login.html`, `login.scss`, `login.ts`

**Intent**: Use `main[appPage] width="narrow"` and `button[appButton]`:
- the submit button: `variant="primary"`, `block`
- the Google button: `variant="secondary"`, `block`, text unchanged

Remove the bare `button {}` styles. Every remaining colour, spacing and radius becomes a token.

**Contract**:
- Testids, `type="submit"`, `[disabled]="pending()"` and the button texts stay unchanged.
- `login.scss` has 0 scan hits and no element-level `button` or `input` rules (inputs come from the global base).

#### 2. Home

**Files**: `apps/erc-mission-control/src/app/home/home.html`, `home.scss`, `home.ts`

**Intent**: Use `main[appPage] width="wide"`. Sign out becomes `button[appButton] variant="secondary"`. The muted role line and the placeholder section border read tokens.

**Contract**:
- Exactly one `<section>` is still rendered.
- The `sign-out`, `home-name`, `home-role` and `home-section-*` testids are unchanged.
- `home.scss` has 0 scan hits.

#### 3. No-access

**Files**: `apps/erc-mission-control/src/app/no-access/no-access.html`, `no-access.scss`, `no-access.ts`

**Intent**: Use `main[appPage] width="narrow"` with the `no-access` testid on the `<main>`. Sign out uses the same button variant as on home.

**Contract**:
- The testids and both copy variants are unchanged.
- `no-access.scss` has 0 scan hits.

### Success Criteria:

#### Automated Verification:

- Hardcoded-value scan over `apps/erc-mission-control/src/app` returns 0
- Unit tests pass with no selector edits in the existing specs: `npx nx test erc-mission-control`
- Production build within the `anyComponentStyle` budget: `npx nx build erc-mission-control`
- Offline e2e (sign-in flows) passes: `npx nx e2e erc-mission-control-offline-e2e`
- Lint passes: `npx nx lint erc-mission-control`

#### Manual Verification:

- Login, home (each of the 3 roles) and no-access (both variants) at desktop and 390 px: one visual language, the same Sign out button on home and no-access, and the primary colour unchanged on login
- A long display name on home still wraps without pushing Sign out off-screen at 390 px

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before proceeding.

---

## Phase 4: States

### Overview

Add hover, focus-visible and disabled once, in the shared button and the global input base. Fix the semantics of login's error messages, and replace the blank startup page with a loader. Each cell of the 7-state matrix ends up shown in the kitchen sink or marked N/A with a reason.

### Changes Required:

#### 1. Button states

**File**: `apps/erc-mission-control/src/app/ui/button.scss`

**Intent**: Visible, token-driven interaction states.

**Contract**:
- `:host(:hover:not(:disabled))`:
  - primary moves to `--color-primary-hover`
  - secondary and quiet get a tinted background
- `:host(:focus-visible)`: an outline built from `--focus-ring-width`, `--focus-ring-offset` and `--color-focus-ring`
- `:host(:disabled)`: `--color-disabled-bg` and `--color-disabled-fg`, `cursor: not-allowed`, no opacity trick, and no hover change

#### 2. Login error semantics

**Files**: `apps/erc-mission-control/src/app/login/login.html`, `login.scss`, `login.spec.ts`

**Intent**: Each field's accessible name stays "Email" / "Password". Its error is announced as its description, and the field is marked invalid.

**Contract**:
- Each field becomes a wrapper `div` holding `<label for>`, the `<input id>` and the hint `<small id>`. The hint is no longer inside `<label>`.
- `[attr.aria-invalid]` is `true` while the control is touched and invalid, and absent otherwise. `[attr.aria-describedby]` points at the hint id only while the hint is shown.
- The hint and form error use `--color-danger` and keep their text. The invalid input gets the danger border from the global base, so the error is shown by a message and a border, not by colour alone.
- New spec cases:
  - the email input's accessible label text is exactly "Email" when invalid
  - `aria-invalid="true"` and a matching `aria-describedby` after an invalid submit
  - both attributes are cleared once the field is valid

#### 3. Startup loader

**Files**: `apps/erc-mission-control/src/app/app.ts`, `app.html`, `app.scss`, `app.spec.ts`

**Intent**: Instead of a white page while the guards wait on the session, show "ERC Mission Control" with a spinner and a polite live status. The loader stays until the first navigation ends.

**Contract**:
- A `booting` signal starts `true` and becomes `false` on the first `NavigationEnd` or `NavigationError` from `Router.events`. It ignores `NavigationCancel` (see Critical Implementation Details).
- `app.html` renders the loader while `booting()` is true, and `<router-outlet>` always.
- The loader has `role="status"` and an accessible text ("Loading…"). The spinner is paused under `prefers-reduced-motion`. Styles use tokens only.
- Spec cases:
  - the outlet exists while booting
  - the loader shows before navigation
  - the loader hides after `router.navigateByUrl` resolves to a route
  - the loader stays visible after a `NavigationCancel`

#### 4. Kitchen-sink rows for the states

**Files**: `apps/erc-mission-control/src/app/kitchen-sink/kitchen-sink.html`, `kitchen-sink.ts`

**Intent**: Show the states that can be rendered statically.

**Contract**:
- Add a row with the startup loader's markup.
- Add an invalid input wired exactly like login's, with `aria-invalid` and a described-by hint.
- Add a short legend listing the hover and focus-visible targets the gate drives, e.g. `ks-button-primary`.

#### 5. The 7-state matrix

**File**: `context/changes/ui-tokens-auth-views/states.md`

**Intent**: Record, for the button, text input, page and startup loader, where each state is shown or why it is N/A.

**Contract**:
- One table: the rows are the components, the columns are default, hover, focus-visible, disabled, error, empty and loading.
- The expected N/A entries, each with its reason:
  - the page has no empty state: every view has fixed content, and home always has a role (guards)
  - the input has no loading state
  - the loader has no hover or disabled state

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including the new login and app cases: `npx nx test erc-mission-control`
- Hardcoded-value scan over `apps/erc-mission-control/src/app` still returns 0
- Production build passes: `npx nx build erc-mission-control`
- Offline e2e passes, including the reload-without-`/login` tests: `npx nx e2e erc-mission-control-offline-e2e`

#### Manual Verification:

- Keyboard only on login: Tab reaches email, password, submit and Google in that order, and each shows the token focus ring (not the browser default) on desktop Chrome and iOS-width WebKit
- Screen reader or the accessibility tree on login after an invalid submit: the email field is named "Email", reported invalid, and described by "Enter a valid email."
- Throttled network (DevTools "Slow 3G") reload of `/`: the loader appears at once, with no white flash before the routed view
- `states.md` has every cell filled: shown in the kitchen sink, or N/A with a reason

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before proceeding.

---

## Phase 5: Visual gate

### Overview

Wire the screenshot gate into the existing offline e2e, so visual regressions fail CI on desktop and mobile.

### Changes Required:

#### 1. Screenshot spec

**File**: `apps/erc-mission-control-offline-e2e/src/visual.spec.ts`

**Intent**: Lock the kitchen sink and the real login view, including hover and focus, which can't be shown statically.

**Contract**:
- On `/__kitchen-sink`:
  - a full-page `toHaveScreenshot`
  - `ks-button-primary` after `hover()`
  - the first button after a keyboard `Tab`
- On `/login` (signed out):
  - a full-page screenshot
  - a screenshot after submitting the empty form, which shows the field errors
- Options: `{ maxDiffPixels: 100 }`. No masks are needed, because these pages have no dates, avatars or counters.
- Runs in both existing projects (chromium, mobile-webkit).

#### 2. Baselines

**File**: `apps/erc-mission-control-offline-e2e/src/visual.spec.ts-snapshots/` (generated, committed)

**Intent**: Commit the Linux baselines CI compares against.

**Contract**:
- Generated once with `npx nx e2e erc-mission-control-offline-e2e -- --update-snapshots` after Phase 4 is approved.
- The PR description explains every baseline image.
- A baseline is updated later only with an explanation of the visual delta.

### Success Criteria:

#### Automated Verification:

- Offline e2e passes against the committed baselines: `npx nx e2e erc-mission-control-offline-e2e`
- Baseline files exist for both projects: `ls apps/erc-mission-control-offline-e2e/src/visual.spec.ts-snapshots/ | grep -c png` is at least 10

#### Manual Verification:

- Each baseline image was looked at: it shows the intended state (hover tint, focus ring, field errors) and not a half-rendered page
- A deliberate one-token change (e.g. `--color-primary`) makes the spec fail locally; revert it afterwards

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before proceeding.

---

## Phase 6: Guard

### Overview

Make the contract stick: a check that fails lint on a literal colour, and a rule the next agent reads.

### Changes Required:

#### 1. Literal-colour check tool

**Files**:
- `tools/ui-literals/check-ui-literals.ts`
- `check-ui-literals.spec.ts`
- `vitest.config.mts`
- `project.json`

**Intent**: Fail fast when a literal colour lands in an app component.

**Contract**:
- Usage: `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tools/ui-literals/check-ui-literals.ts <dir>`.
- What it scans:
  - every `.scss` file for `#hex`, `rgb[a](`, `hsl[a](` and `oklch(`
  - `.html` files only inside `style="…"` / `[style…]` bindings, so template reference variables such as `#probeId` are not flagged
  - `.ts` files only inside `styles:` arrays
- Output: `file:line: literal` for each hit, exit code 1 if any hit, 0 otherwise.
- Nx project `ui-literals` (tag `type:tool`), with two targets:
  - `check`: cached, inputs `{workspaceRoot}/apps/erc-mission-control/src/app/**/*`, scans `apps/erc-mission-control/src/app`
  - `test`: vitest, following `tools/seed-judges/vitest.config.mts` without emulators
- Spec fixtures cover:
  - a hex in SCSS (flagged)
  - a `var(--…)` (not flagged)
  - `#probeId` in a template (not flagged)
  - `style="color:#fff"` (flagged)

#### 2. Wire into lint

**File**: `apps/erc-mission-control/project.json`

**Intent**: CI's `lint` run executes the check, without a new CI step.

**Contract**:
- Add `"lint": { "dependsOn": ["ui-literals:check"] }`.
- `npx nx show project erc-mission-control --json` must still show the inferred `@nx/oxlint` executor on `lint`, together with the new `dependsOn`.
- If the merge drops the inferred executor, move the `dependsOn` into `nx.json` `targetDefaults.lint` instead, and record that in the phase notes.

#### 3. Agent rules

**Files**: `AGENTS.md`, `CLAUDE.md`

**Intent**: Point the next agent at the contract before it creates a component or a colour.

**Contract**:
- `AGENTS.md`: a new `## UI` section (≤ 10 lines) with these rules:
  - tokens live in `apps/erc-mission-control/src/styles.scss` (`:root`, role names), values recorded in `context/changes/ui-tokens-auth-views/tokens.md`
  - shared components live in `apps/erc-mission-control/src/app/ui/`; check there before creating a component, and add new shared pieces there as attribute-selector components on native elements
  - no literal colours in views or components, because `ui-literals:check` fails lint
  - the kitchen sink is `/__kitchen-sink` (development and emulator builds); add a row for every new shared component
  - focus-visible, disabled and error states come from tokens
- `CLAUDE.md`: add `@AGENTS.md` **outside** the `<!-- BEGIN/END @przeprogramowani/10x-cli -->` block, so Claude Code loads the rules.

### Success Criteria:

#### Automated Verification:

- Tool tests pass: `npx nx test ui-literals`
- Check passes on the cleaned app: `npx nx run ui-literals:check`
- Lint runs the check: `npx nx lint erc-mission-control --verbose` output shows `ui-literals:check` executed first
- A temporary `color: #f00;` in `home.scss` makes `npx nx lint erc-mission-control` fail with `home.scss:<line>`; revert it afterwards
- Full CI gate: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- The `AGENTS.md` UI section reads correctly, and a fresh Claude Code session in this repo shows the rule in its loaded memory (`/memory`)

**Implementation Note**: After completing this phase and all automated verification passes, run `/10x-impl-review ui-tokens-auth-views` before opening the PR.

---

## Testing Strategy

### Unit Tests:

- `ui/button.spec.ts`: variant classes; the native `disabled` and `type` are preserved; submit still fires `ngSubmit`
- `ui/page.spec.ts`: width classes; no `<section>`
- `kitchen-sink.spec.ts`: every row renders
- `login.spec.ts` (extended): accessible name stays "Email"; `aria-invalid` and `aria-describedby` toggle with validity
- `app.spec.ts` (extended): the outlet is always present; the loader shows while booting, survives a cancel, and hides on `NavigationEnd`
- `tools/ui-literals/check-ui-literals.spec.ts`: hits and non-hits per file type

### Integration Tests:

- The existing offline e2e sign-in flows (`sign-in.spec.ts`) run unchanged after Phase 3 and Phase 4
- New `visual.spec.ts` on chromium and mobile-webkit

### Manual Testing Steps:

1. `nx serve`, then open `/__kitchen-sink` at desktop and 390 px and compare against `states.md`
2. Use login with the keyboard only; check the focus ring on every control
3. Submit login empty; check the accessibility tree for the names and descriptions
4. Reload `/` on Slow 3G; the loader shows, with no white flash
5. Sign in as each role and as a judge without a role; home and no-access match login's visual language

## Performance Considerations

- Each component stylesheet stays well under the 4 kB warning (`project.json:34-38`), and the tokens are global.
- The loader adds no network work. It reads existing `Router.events`.

## Migration Notes

Not applicable: no data or API changes. Rolling back means reverting the branch.

## References

- Research and charges C1–C5: `context/changes/ui-tokens-auth-views/research.md`
- Test-only route pattern: `apps/erc-mission-control/src/app/sync-probe/sync-probe.routes.ts:1-10`, `apps/erc-mission-control/project.json:53-63`
- Tool project pattern: `tools/seed-judges/project.json`, `tools/seed-judges/vitest.config.mts`
- UI checklist: `.claude/skills/10x-ui/references/ui-quality-checklist.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Tokens and global base

#### Automated

- [x] 1.1 Unit tests pass: `npx nx test erc-mission-control` — b7b2236
- [x] 1.2 Production build passes within budgets: `npx nx build erc-mission-control` — b7b2236
- [x] 1.3 No `#hex`, `rgb(` or `hsl(` outside the `:root` block in `styles.scss` — b7b2236

#### Manual

- [x] 1.4 Login, home and no-access at desktop and 390 px: no 8 px body frame, sans-serif everywhere — b7b2236
- [x] 1.5 Every colour token's contrast is recorded in `tokens.md` — b7b2236

### Phase 2: Shared components and kitchen sink

#### Automated

- [x] 2.1 Unit tests pass, including the new specs — 6e19cff
- [x] 2.2 Production build passes and has no kitchen-sink chunk — 6e19cff
- [x] 2.3 Emulator build passes — 6e19cff
- [x] 2.4 Lint passes — 6e19cff

#### Manual

- [x] 2.5 `/__kitchen-sink` renders every row at desktop and 390 px — 6e19cff
- [x] 2.6 `/__kitchen-sink` is not reachable in the production build — 6e19cff

### Phase 3: Migrate the three views

#### Automated

- [x] 3.1 Hardcoded-value scan over `src/app` returns 0 — d71d9e2
- [x] 3.2 Unit tests pass with no selector edits in the existing specs — d71d9e2
- [x] 3.3 Production build within the `anyComponentStyle` budget — d71d9e2
- [x] 3.4 Offline e2e (sign-in flows) passes — d71d9e2
- [x] 3.5 Lint passes — d71d9e2

#### Manual

- [x] 3.6 Login, home (3 roles) and no-access (2 variants) share one visual language at desktop and 390 px — d71d9e2
- [x] 3.7 A long display name on home wraps without pushing Sign out off-screen at 390 px — d71d9e2

### Phase 4: States

#### Automated

- [x] 4.1 Unit tests pass, including the new login and app cases — 81d4fa2
- [x] 4.2 Hardcoded-value scan over `src/app` still returns 0 — 81d4fa2
- [x] 4.3 Production build passes — 81d4fa2
- [x] 4.4 Offline e2e passes, including the reload-without-`/login` tests — 81d4fa2

#### Manual

- [x] 4.5 Keyboard-only login: tab order and the token focus ring on every control — 81d4fa2
- [x] 4.6 After an invalid submit, the email field is named "Email", reported invalid, and described by its hint — 81d4fa2
- [x] 4.7 Slow 3G reload of `/` shows the loader with no white flash — 81d4fa2
- [x] 4.8 `states.md` has every cell filled — 81d4fa2

### Phase 5: Visual gate

#### Automated

- [x] 5.1 Offline e2e passes against the committed baselines — cc66873
- [x] 5.2 Baseline files exist for both projects (at least 10 PNGs) — cc66873

#### Manual

- [x] 5.3 Each baseline image shows the intended state — cc66873
- [x] 5.4 A deliberate one-token change makes the visual spec fail — cc66873

### Phase 6: Guard

#### Automated

- [x] 6.1 Tool tests pass: `npx nx test ui-literals` — eed5362
- [x] 6.2 Check passes on the cleaned app: `npx nx run ui-literals:check` — eed5362
- [x] 6.3 Lint runs `ui-literals:check` first — eed5362
- [x] 6.4 A temporary literal colour in `home.scss` fails lint with its file and line — eed5362
- [x] 6.5 Full CI gate passes: `npx nx run-many -t lint test build e2e` — eed5362

#### Manual

- [x] 6.6 The `AGENTS.md` UI section shows in a fresh Claude Code session's loaded memory — eed5362
