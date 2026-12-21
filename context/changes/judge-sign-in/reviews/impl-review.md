<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Judge Sign-in Implementation Plan

- **Plan**: context/changes/judge-sign-in/plan.md
- **Scope**: Full plan (6 of 6 phases)
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-21
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 6 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Evidence

- Diff: `12e664b..dea3149` (8fd8c8b, 9d49e9d, c0ff217, fc1133d, 18d2fed, dea3149), plus `5aaaa2f` on the branch.
- `npx nx run-many -t lint test build`: passed (7 projects). Initial bundle 358.76 kB raw / 94.31 kB transfer, under the 400 kB warning budget. No budget warnings.
- `npx nx run-many -t e2e`: passed. Offline e2e 26 passed (chromium + mobile-webkit, sign-in + Google + offline sync); default e2e 3 passed.
- Plan drift: every contract item in Phases 1–6 matches. The extra files (`auth-gateway.ts`, `sign-out.ts`, `libs/data-access/project.json`, `tsconfig.spec.json`) are benign support changes, and Phase 6 named them later.
- Manual items 1.6–6.11 are all checked; production evidence for Phase 6 is in `spike-google-linking.md` and `deploy-plan.md`.

## Findings

### F1 — Stray tracked file ` tools/seed-judges/judges.prod.local.json`

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: ` tools/seed-judges/judges.prod.local.json` (path starts with a space; added in 5aaaa2f)
- **Detail**: Commit 5aaaa2f tracks an empty file under a root folder named `" tools/"`. It holds no data (0 bytes); the real `tools/seed-judges/judges.prod.local.json` stays untracked and gitignored. But a `*.local.json` seed path is now tracked, and the Phase 5 guard `git ls-files tools/seed-judges | grep -c local` doesn't catch it because of the leading space. The branch is already pushed.
- **Fix**: `git rm " tools/seed-judges/judges.prod.local.json"`, delete the `" tools/"` directory, commit.
- **Decision**: FIXED — file removed with `git rm` and directory deleted (staged, not yet committed)

### F2 — Role lookup in flight during sign-out writes the cached role back

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/auth/auth-session.ts:175
- **Detail**: `signOut()` removes `erc.role.<uid>` (line 133) before awaiting `gateway.signOut()`. A `lookupRole` already waiting on `getIdTokenResult` then calls `storeRole(uid, role)` at line 175, before `resolve` checks the generation (line 157). The generation check protects the signals, not localStorage. On a shared device, the role key can survive sign-out, which breaks the plan's Phase 3 §1 contract ("`signOut()` removes the key for that uid").
- **Fix**: Return the verified role from `lookupRole` without storing it, and call `storeRole` in `resolve` after the `generation !== this.generation` check. Add a unit test that resolves a token after sign-out.
- **Decision**: FIXED — `storeRole` moved into `resolve()` after the generation check (only for verified token lookups); regression test added and confirmed to fail on the old code; 72/72 app tests pass

### F3 — Cached offline role is client-editable

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/auth/auth-session.ts:170-184
- **Detail**: When `getIdTokenResult` fails on the network, the role comes from `localStorage['erc.role.<uid>']`. A user can edit that value to get any role's UI offline, and a demoted judge keeps their old role until they're back online. There's no real impact today: home only shows placeholders and `firestore.rules` is deny-all. Once data slices land, rules must check `request.auth.token.role`. Otherwise offline writes queued under a forged or stale role get rejected on sync with no message to the user.
- **Fix**: Record a project rule via `/10x-lesson`: "The cached role is a UI hint only; Firestore rules always authorize on the token claim, and write slices must show rejected offline writes to the user."
  - Strength: The design is intentional (plan Phase 3 §1); the risk only appears in future slices, so a rule is where it gets caught.
  - Tradeoff: No code protection now; it depends on later plans reading lessons.md.
  - Confidence: HIGH — rules are deny-all today (verified by the per-role rules tests).
  - Blind spot: How the UX for a rejected offline write should look is not designed yet.
- **Decision**: FIXED + ACCEPTED-AS-RULE: Cached role is a UI hint, never authorization (lesson added to context/foundation/lessons.md; pointer comment added at the fallback in auth-session.ts)

### F4 — Seed replaces all custom claims and resets passwords on every run

- **Severity**: 💡 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: tools/seed-judges/seed-judges.ts:160-164
- **Detail**: `setCustomUserClaims(uid, role ? { role } : {})` overwrites the whole claims object, so any claim added later (e.g. task scope in S-02/S-08) is wiped by a re-seed. `updateUser(..., { password })` resets the password whenever the file has one, so re-running an old local file undoes a later password change. The plan specified this behaviour ("Running it twice gives the same state"), so this is a plan-level gap, not drift.
- **Fix**: Merge claims (`{ ...existing?.customClaims, role }`, deleting `role` when it's null) and add a test. Defer the password policy to S-10, which replaces the seed with invites anyway.
  - Strength: Removes the claim-loss risk before S-02 adds new claims.
  - Tradeoff: The seed becomes less "declarative": a claim removed from the file stays on the user.
  - Confidence: MED — depends on whether S-02/S-08 put task scope in claims (the plan says "no task assignments in claims" for S-01 only).
  - Blind spot: Haven't checked the roadmap for which slices plan to add claims.
- **Decision**: FIXED — seed merges existing custom claims and owns only `role`; test added (19/19 seed tests pass). Password reset-on-reseed left for S-10.

### F5 — `needsConnection` retries only on the browser `online` event

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/auth/auth-session.ts:77-82
- **Detail**: There are two cases with no retry: the browser reports online but the network fails (captive portal or flaky venue Wi-Fi), and the single retry after `online` fails. Yet the no-access copy promises the page "continues by itself once you're online".
- **Fix**: While the status is `needsConnection`, also retry on `visibilitychange` (or add a "Try again" button on no-access).
- **Decision**: FIXED — role lookup also retries on `visibilitychange` (page not hidden) while `needsConnection`; test added (73/73 app tests pass)

### F6 — Non-network role lookup errors are swallowed silently

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/auth/auth-session.ts:177-179
- **Detail**: Any error other than `auth/network-request-failed` becomes `role: null` without logging. The judge sees "No role assigned — contact the head judge", which is misleading for a transient failure. `sync-probe.ts:37,50` logs boundary failures with `console.error`.
- **Fix**: `console.error` the error code before returning `role: null`.
- **Decision**: FIXED — `console.error('AuthSession role lookup failed', error)` in the non-network branch; existing test asserts the log

### F7 — Stale comment and an unreachable `firebase: null` path

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/erc-mission-control/src/app/auth/auth-session.ts:40-43
- **Detail**: The class doc still says the null path serves "the production build until Auth is configured", but all three environments now set `firebase`. The `gateway === null` branch is reachable only from specs.
- **Fix**: Update the comment to say the null path exists for specs / builds without Firebase config.
- **Decision**: FIXED — class doc comment updated

### F8 — Plan text is stale on the seed invocation and production case (c)

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/judge-sign-in/plan.md:168, 200, 361; spike-google-linking.md:50-53
- **Detail**: The `seed` target dropped `{args}`: flags go after `--`, because Nx takes `--project` itself. `AGENTS.md` and `deploy-plan.md` document this, but the plan's command lines don't. Separately, production case (c) records "no stray account" but not the message shown, so the `auth/admin-restricted-operation` → `notInvited` mapping is only unit-tested.
- **Fix**: Update the three plan command lines to `npx nx run seed-judges:seed -- --file=… [--project=…]`, and note in the spike that (c) verified only account non-creation.
- **Decision**: FIXED — plan seed commands (lines 25, 168, 200, 361) updated to the `--` form; the spike already states that (c)'s message was not recorded, so no change needed there
