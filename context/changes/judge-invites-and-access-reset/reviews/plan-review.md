<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Judge Invites and On-Site Access Reset

- **Date**: 2026-12-30, by a separate agent against the code; read-only, no tests run
- **Verdict**: REVISE, then SOUND after the fixes below
- **Findings**: 0 critical, 6 warnings, 2 observations

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | WARNING | A reset strands a judge with a page open: it stays there and stops saving | Fixed in plan (Phase 2, "Signed out from outside") |
| F2 | WARNING | Reset verified any email; a re-invite kept the linked Google account | Fixed in plan and in Phase 1 |
| F3 | WARNING | The emailed link had no way back to the app | Fixed in plan (continue URL) |
| F4 | WARNING | A lost answer loses a password that is shown once | Fixed in plan (unknown result, 30 s timeout) |
| F5 | WARNING | The e2e cache would not notice changed functions | Fixed in plan (Phase 3) |
| F6 | WARNING | E2E start-up, unique emails, Eventarc on the port of another suite | Fixed in plan (Phase 3) |
| F7 | OBSERVATION | Criterion 1.3 passed whatever `package.json` listed | Fixed: the smoke test checks the list |
| F8 | OBSERVATION | Login baselines, home text and the emulator command were not named | Fixed in plan and Phase 3 |

Not taken from F2: unlinking Google on a reset. The next Google sign-in would link it again; a lost phone is a matter for the
judge's Google account.
