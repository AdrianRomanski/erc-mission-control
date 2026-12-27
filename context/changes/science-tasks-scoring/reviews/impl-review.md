<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Science Tasks Scoring

- **Plan**: `context/changes/science-tasks-scoring/plan.md`
- **Scope**: Full plan, by independent reviewers: code, security with plan drift, and cleanup
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-27
- **Verdict**: NEEDS ATTENTION → APPROVED after the fixes below
- **Findings**: 1 critical, 3 warnings, 3 observations

## Verdicts

| Dimension | Verdict |
| --- | --- |
| Plan Adherence | PASS |
| Scope Discipline | PASS |
| Safety & Quality | PASS after F1 to F4 |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS; manual checks 3.3 and 5.2 are open |

Security: no findings. The rules are unchanged, and the new text is escaped by Angular.

## Findings

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Critical | Tests held real results of the last edition, and the repository is public | Fixed before the first push: invented runs, points worked out by hand; the commits were rebuilt |
| F2 | Warning | A reading compared with a new weight, "recalculated", fell to 0: this judge never measured that weight | Fixed: it keeps its points; unit test |
| F3 | Warning | `>1,000: 25` was read as a limit of 1 | Fixed: refused like any other unclear number; unit test |
| F4 | Warning | A draft's reading without its weight was fixed at 0 when the unit changed | Fixed: the judge is asked again; unit test |
| F5 | Observation | A reading next to a weight of 0 gave no reason for its 0 points | Fixed: "No points: … is 0." |
| F6 | Observation | Six cleanups: one number input instead of two, one list of rules in the form, fewer lookups, shorter tests | Fixed |
| F7 | Observation | "The keyboard never goes behind the total" failed 5 times in 10 on `main` too, in WebKit | Fixed: the test waits for the scroll; 15 of 15 |

## Second cleanup pass (2026-12-27, PR #26)

Four reviewers, one each for reuse, simplification, efficiency and altitude. Nothing to change for efficiency.
Fixed: number and list parsing shared in the import, one table of "what is missing" messages for each item type,
flatter `entriesAfter` and comparison text, one display path for typed numbers. Skipped: one range check for
both points and percentages, because it was longer than the two it replaced.
