<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Independent Second-Judge Scoring

- **Plan**: `context/changes/independent-second-judge-scoring/plan.md`
- **Mode**: Deep, by an independent reviewer who tried to refute "judges are already separate"
- **Date**: 2026-12-27
- **Verdict**: REVISE → SOUND after the fixes below
- **Findings**: 0 critical, 3 warnings, 3 observations

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Warning | With the page open in two tabs, a half-typed time passes to the judge who signs in next | Fixed in the plan and the code; unit test |
| F2 | Warning | The one-device e2e reloaded the page between judges, so it couldn't catch a leak in memory | Fixed: signs in on the page already open, and checks the seconds |
| F3 | Warning | A first score after the other one is approved wasn't tested | Fixed: rules test |
| F4 | Observation | A waiting score isn't sent while another judge uses the device | Accepted: stated in the plan, covered by the e2e; signing out warns |
| F5 | Observation | The line on the page becomes wrong if S-11 lets a task main judge read both scores | Added to S-11 in the roadmap |
| F6 | Observation | Entries of both judges are readable on a shared device with developer tools | Accepted: stated in the plan |

Attacks that failed: reading, listing, overwriting or forging the other's score; the second judge's mark on
a run already marked; both offline and then syncing; approval of one score; a replaced judge; email case;
the other's mark arriving while typing.
