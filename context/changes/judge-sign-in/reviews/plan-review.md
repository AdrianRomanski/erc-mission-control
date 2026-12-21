<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Judge Sign-in — Phase 6 (Google sign-in)

- **Plan**: context/changes/judge-sign-in/plan.md
- **Mode**: Deep (scoped to Phase 6; Phases 1–5 already implemented)
- **Date**: 2026-12-14
- **Verdict**: REVISE → SOUND after fixes (all findings fixed)
- **Findings**: 1 critical, 4 warnings, 1 observation
- **Previous review** (same date, Phases 1–5): REVISE → SOUND, 6 findings all fixed (offline role fallback, secondary entry point path, route-abort offline reload, seed-judges project + ports, Node type-stripping imports, missed importers). Overwritten per the one-review-per-change rule; see git history of this file (`ade462c` and earlier).

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| End-State Alignment | PASS |
| Lean Execution | WARNING |
| Architectural Fitness | PASS |
| Blind Spots | FAIL |
| Plan Completeness | WARNING |

## Grounding
7/7 paths ✓, SignInResult / seed password rule ✓, brief↔plan ✓. Emulator behaviour verified by running firebase-tools 15.39 Auth emulator (throwaway, ports 9399/4499/4599).

## Findings

### F1 — Google sign-in wipes the password of unverified seeded accounts

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 6 §2 (and the live Phase 5 seed)
- **Detail**: Emulator `operations.js:2019-2023`: Google sign-in onto an existing password account with an unverified email keeps the uid but deletes the password and other providers. The seed creates accounts with `emailVerified` false, including the production head judge. When the email is verified, the password is kept.
- **Fix**: the seed sets `emailVerified: true` on every entry, with tests; re-seed the production head judge.
- **Decision**: FIXED

### F2 — Spike is half-answered and can't run in the order written

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Lean Execution
- **Location**: Phase 6 §1
- **Detail**: The emulator cases (a, b, d) were settled during this review. The production check needs a password-less seeded account, which the seed can only create after §2, and a Google account's email can't be a throwaway.
- **Fix ⭐ Recommended**: record the emulator findings now. After §2 and the redeploy, run the production check: seed the owner's Google email as a temporary judge and test cases a and c. This is a hard gate.
  - Strength: no throwaway scripts; a single production round-trip.
  - Tradeoff: the Google UI ships before production linking is proven (email/password is unaffected).
  - Confidence: HIGH — the emulator path was verified by running it.
  - Blind spot: divergence between production and the emulator.
- **Decision**: FIXED

### F3 — Emulator ignores disabledUserSignup

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 6 §6
- **Detail**: `state.js:462-473` fixes `allowPasswordSignup` to true, and the stored config is never read, so unknown Google emails create users in the emulator.
- **Fix**: an e2e checks that an unseeded Google user lands on /no-access; `notInvited` is unit-tested and checked on production.
- **Decision**: FIXED

### F4 — Sign-out confirm text mentions a password

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 6 §5 (`auth/sign-out.ts:6`)
- **Fix**: "Sign out of this device? You'll need to sign in again."
- **Decision**: FIXED

### F5 — Popup steps and redirect-URI ordering underspecified

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 6 §3, §6
- **Detail**: Admin-created users are not listed in the emulator popup (`handlers.js:198-200`). Redeploying before the redirect URI is added causes `redirect_uri_mismatch`.
- **Fix**: pin `#add-account-button` → `#email-input` → `#sign-in`; the redeploy requires 6.7 first.
- **Decision**: FIXED

### F6 — Top-level sections describe an email-only slice

- **Severity**: 🔍 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Desired End State, Testing Strategy
- **Fix**: add a Google bullet to each.
- **Decision**: FIXED
