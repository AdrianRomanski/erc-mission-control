<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Navigation and Remaining Tasks Scoring

- **Plan**: `context/changes/navigation-and-remaining-tasks-scoring/plan.md`
- **Scope**: Full plan, by independent reviewers: code, security with plan drift, and two for cleanup
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-27
- **Verdict**: NEEDS ATTENTION → APPROVED after the fixes below
- **Findings**: 1 critical, 6 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
| --- | --- |
| Plan Adherence | PASS after F6 |
| Scope Discipline | PASS |
| Safety & Quality | PASS after F1 to F5 |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS; manual checks 3.3, 5.2 and 5.3 are open |

Security: no findings. The rules are unchanged, formulas are read into data and never run, and Angular escapes the text.

## Findings

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Critical | Correcting a mass that costs points stored it as negative: 81 kg became -81 and gave 30 points instead of -12 | Fixed: only points have a sign; unit test |
| F2 | Warning | "Add" stayed chosen when "Change points" was opened before the mass: +8 instead of -8 | Fixed: it follows the calculated side until the judge chooses; unit test |
| F3 | Warning | A formula that never goes below its positive points couldn't be imported with any Lowest points | Fixed; unit test |
| F4 | Warning | `<=0: 30` was accepted but never used, so a perfect waypoint gave 0 | Fixed: refused, with what to write instead; unit test |
| F5 | Warning | `>0: 30 -6 per started 1` couldn't be imported with any Points | Fixed: the check goes by what a line gives; unit test |
| F6 | Warning | The mass e2e didn't cut the network or look at what the server stored | Fixed: both, with the negative points |
| F7 | Warning | Proportional steps lost precision: 27.000001 instead of 27 | Fixed: the points are worked out before rounding |
| F8 | Observation | Cleanups: one frame for reading bands and formulas, one test for "on this side of the limit", one rule for "nothing entered gives nothing", one helper for what 0 means | Fixed |
| F9 | Observation | Second cleanup round: `formulaPoints` itself knows what 0 means, so no caller can forget it; one pattern for numbers; browser-test steps shared between specs | Fixed |
| F10 | Observation | The research described last edition's results in aggregate | Fixed: rules only |

Private check, on the owner's machine only: every filled-in distance and mass of the score sheet gives the sheet's points.
