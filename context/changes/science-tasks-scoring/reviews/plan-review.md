<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Science Tasks Scoring

- **Plan**: `context/changes/science-tasks-scoring/plan.md`
- **Mode**: Deep, by an independent reviewer who tried to get a wrong score out of it
- **Date**: 2026-12-27
- **Verdict**: REVISE → SOUND after the fixes below
- **Findings**: 3 critical, 3 warnings, 2 observations

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Critical | After "keep" and then "recalculate", a reading can lose the weight it is compared with, and falls to 0 | Fixed: it keeps its points; unit test |
| F2 | Critical | Binary subtraction puts 1.4 g against 0.4 g under 1 g: 10 points instead of 6 | Fixed: the difference is cleaned first; unit test |
| F3 | Critical | A weight with the judge's own points and no measurement silently makes the reading worth 0 | Fixed: the weight is asked for; unit test |
| F4 | Warning | Replacing a percentage rule by another, with "keep" and then "recalculate", leaves an old score with both | Accepted: "keep" says so, and the new one is empty until a judge fills it in |
| F5 | Warning | The limits of a percentage were undecided | Fixed: 0 to the rule's most, and it may stay empty |
| F6 | Warning | A weight could be compared with a length, or with itself | Fixed: the import refuses both |
| F7 | Observation | Whether negative marks count towards the percentage's base was undecided | Decided: they don't; unit test |
| F8 | Observation | A changed unit would reread stored numbers | Fixed: such an item keeps its points; unit test |

Attacks that failed: scores stored without the new fields, circular percentages, deleting or retyping a compared
rule directly, limits of a single measurement, older import files.
