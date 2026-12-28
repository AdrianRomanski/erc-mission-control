<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Navigation and Remaining Tasks Scoring

- **Plan**: `context/changes/navigation-and-remaining-tasks-scoring/plan.md`
- **Mode**: Deep, by an independent reviewer who tried to get a wrong score out of it
- **Date**: 2026-12-27
- **Verdict**: REVISE → SOUND after the fixes below
- **Findings**: 1 critical, 6 warnings, 4 observations

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Critical | Overlapping lines were undefined: `<=80` typed for `<=75` gives 78 kg 17 points instead of -6 | Fixed: exactly one line must fit each measurement; unit test |
| F2 | Warning | A forgotten `full` or `started` silently means "in proportion": 19.5 instead of 19 | Fixed: a word is required, `exact` for proportion |
| F3 | Warning | `>0: 30 -6 …` makes a perfect waypoint worth 0 | Accepted, but shown: the item says that 0 means "not measured" |
| F4 | Warning | 0 typed for a waypoint that wasn't reached gives 30 | Fixed: the item says that 0 is a real measurement, and what to do |
| F5 | Warning | The side of the judge's own points was undecided; -4 could be stored as 4 | Fixed: starts on the calculated side, follows a stored value; unit test |
| F6 | Warning | A rule that requires a waypoint would need a nearly perfect one | Fixed: the import and the form refuse it; unit test |
| F7 | Warning | Binary tails in step counts, and rounding of negative halves | Fixed: cleaned before counting, rounded by magnitude |
| F8 | Observation | Lowest points above 0 would block "not reached" | Fixed: refused |
| F9 | Observation | A start outside the range passes | Fixed: refused |
| F10 | Observation | Contract details: flat lines, malformed stored items, the range message | Fixed |
| F11 | Observation | A time cut of a negative total helps the team | Kept, as in the score sheet since S-02 |

Attacks that failed: the three formulas against the sheet's own for every gram to 200 kg, a forgotten -50, rule changes,
scores stored before this change, comparing with a formula rule.
