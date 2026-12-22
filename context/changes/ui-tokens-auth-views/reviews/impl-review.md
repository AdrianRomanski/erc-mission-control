<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Design tokens and shared UI for the auth views

- **Plan**: context/changes/ui-tokens-auth-views/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-22
- **Verdict**: NEEDS ATTENTION (all 7 findings fixed in triage, 2026-12-22)
- **Findings**: 0 critical, 3 warnings, 4 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | WARNING |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

Success criteria evidence: the uncached `npx nx run-many -t lint test build e2e` passed across 8 projects (2026-12-22). Every Progress row is `[x]`, and each manual row was confirmed by the user in the conversation. Every planned change is in place (drift sweep: 0 MISSING), and every "What We're NOT Doing" item was respected.

## Findings

### F1 — Startup overlay stays up for good if a future guard returns `false`

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/app.ts:22-26 (spec: app.spec.ts "keeps the loader visible after a cancelled navigation")
- **Detail**: The loader hides only on `NavigationEnd` or `NavigationError`. It ignores every `NavigationCancel` so that a guard redirect (`UrlTree`) does not end boot too early. But if a first navigation is cancelled with no follow-up, the fixed, opaque `.app-loader--boot` (z-index 1) covers the app permanently. That happens when a guard or resolver returns `false`, or when a navigation is aborted. This can't happen today: all three guards in `auth.guards.ts` return `true` or a `UrlTree`. It is a latent trap for the next guard, and the spec currently locks the behaviour in.
- **Fix**: Ignore only `NavigationCancel` events whose `code` is `NavigationCancellationCode.Redirect` or `SupersededByNewNavigation`. Hide the loader on any other cancel and on `NavigationSkipped`. Change the spec so a `canActivate: false` route hides the loader, and add a test that a redirect keeps it until `NavigationEnd`.
  - Strength: keeps the redirect behaviour the plan wanted, and closes the hang for any future guard.
  - Tradeoff: a few lines plus two spec cases. A rejected first navigation then shows an empty outlet, the same as before this change.
  - Confidence: HIGH. `NavigationCancel.code` is public Angular API; the reliability reviewer traced every current route.
  - Blind spot: whether `NavigationSkipped` can occur on the first navigation in some edge case. The reviewer says no, because `navigated` is false.
- **Decision**: FIXED: `endsBoot` in app.ts; the spec covers a guard rejection and a guard redirect; break-checked in both directions

### F2 — Colour guard misses inline `template:` and `host` styles in `.ts` files

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tools/ui-literals/check-ui-literals.ts:102-142
- **Detail**: For `.ts` files the checker scans only `styles:`. The reviewer ran a probe file containing `template: '<p style="color:#f00">'`, `host: { style: 'color: #0f0' }` and `styles: ['.x{color:#00f}']`; only `#00f` was reported. The repo already uses inline templates (`ui/loader.ts`, `button.ts`, `page.ts`), and AGENTS.md promises that `style` bindings are covered.
- **Fix**: Run the HTML scan over the string after `template:`, check `style` / `[style…]` keys inside `host:`, and add one spec case for each.
- **Decision**: FIXED: `scanTs` also scans inline `template:` (HTML rules) and `host:` style keys; 2 spec cases; break-checked

### F3 — AGENTS.md links tokens.md inside a change folder that archiving will move

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Architecture
- **Location**: AGENTS.md:48 (`@context/changes/ui-tokens-auth-views/tokens.md`)
- **Detail**: CLAUDE.md now imports AGENTS.md, and AGENTS.md imports `tokens.md` from the change folder. Two problems follow:
  - Every session loads that file into memory.
  - `/10x-archive` moves the folder to `context/archive/`, which breaks the reference. After that, nobody may write in that folder to fix it, so new token rationale would have nowhere to go.

  The path was prescribed by the plan, so this is a plan flaw rather than drift.
- **Fix A ⭐ Recommended**: Move `tokens.md` to `context/foundation/ui-tokens.md`. Point the `styles.scss` comment and AGENTS.md at the new path, and leave a one-line pointer in the change folder.
  - Strength: foundation docs are permanent and already loaded by planning skills, so the next token gets recorded in the same place.
  - Tradeoff: the change folder's record moves; it touches 3 files.
  - Confidence: HIGH. It matches how `prd.md` and `infrastructure.md` live in `context/foundation/`.
  - Blind spot: none significant.
- **Fix B**: Keep the file where it is, drop the `@` so it is a plain path, and update the path at archive time.
  - Strength: smallest diff; nothing is auto-loaded.
  - Tradeoff: still breaks on archive unless someone remembers to update it, and `context/archive/` is immutable afterwards.
  - Confidence: MEDIUM. It relies on a manual step.
  - Blind spot: whether `/10x-archive` rewrites references (it doesn't appear to).
- **Decision**: FIXED (Fix A): moved to `context/foundation/ui-tokens.md`; AGENTS.md and the styles.scss comment point there; the change folder keeps a pointer `tokens.md`

### F4 — Colour checker edge cases (false negatives and false positives)

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tools/ui-literals/check-ui-literals.ts:36-41
- **Detail**: All confirmed with probe files:
  - Missed: in `background: url(//cdn/x.png) #fff;` the `//` is treated as a comment and hides `#fff`.
  - Missed: `<style>` blocks inside `.html` files are not scanned.
  - Wrongly flagged: `@extend #abcdef;`.
  - Wrongly flagged: the HTML entity `&#123;` inside `style="…"`.

  None of these occur in the app today.
- **Fix**: Don't treat `//` as a comment inside `url(…)` or strings, scan `<style>` blocks, and skip `@extend` lines and `&#` entities. Add a spec case for each.
- **Decision**: FIXED: url(// is not a comment; `<style>` blocks are scanned; `@extend` and `&#` entities are skipped; 4 spec cases, break-checked against the pre-fix checker

### F5 — Loader parity spec reads index.html relative to cwd

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/ui/loader.spec.ts:30-31; apps/erc-mission-control/tsconfig.spec.json
- **Detail**: `resolve('apps/erc-mission-control/src/index.html')` works only when tests run from the workspace root. Nx and the Angular builder do that; plain vitest run from the app folder, or a browser test environment, would not. The `node` types it needs are added to every app spec.
- **Fix**: If the file is missing, fail with a message naming the expected cwd, instead of a raw ENOENT.
- **Decision**: FIXED: the parity spec fails with a clear "run from the workspace root" message when index.html is missing

### F6 — Kitchen sink copy and spec depth

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: apps/erc-mission-control/src/app/kitchen-sink/kitchen-sink.html:65; kitchen-sink.spec.ts
- **Detail**:
  - The form-error example says "Wrong email or password.", but login shows "Incorrect email or password."
  - The `renders %s` cases check only that a testid exists.
  - Two of the invalid-input cases overlap.
- **Fix**: Use login's real message in the example and merge the two overlapping invalid-input cases.
- **Decision**: FIXED: the kitchen-sink error uses login's real message; the invalid-input tests are merged; a new form-error test is break-checked. Kitchen-sink baselines refreshed (chromium + mobile-webkit): the only delta is the error text "Wrong" → "Incorrect" (212×16 px area, same colour and position)

### F7 — Benign unplanned additions not recorded in the plan

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: plan.md (no addendum)
- **Detail**: Beyond the deviations already reported, these were added without a plan entry:
  - the shared `ui/loader.ts` component
  - an `input:disabled` base style (`styles.scss:85-89`)
  - a transparent background for the disabled quiet button (`button.scss:61-63`)
  - a focus screenshot of the whole button row instead of the single element (`visual.spec.ts:52`)
  - the checker skipping SCSS selectors and comments, with exit code 2 on a usage error
  - a sixth AGENTS.md bullet on the screenshot gate

  Each one is justified, but the plan no longer describes them.
- **Fix**: Add a short "Implementation addenda" note listing them to `plan-brief.md`. Phase blocks in `plan.md` stay read-only.
- **Decision**: FIXED: "Implementation Addenda" section added to plan-brief.md
