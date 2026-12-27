<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Probing Run Scoring

- **Plan**: `context/changes/probing-run-scoring/plan.md`
- **Scope**: Phases 1 to 5, by an independent reviewer (plan drift, security, lost scores), and `/code-review high`
- **Date**: 2026-12-27
- **Verdict**: NEEDS ATTENTION → APPROVED after the fixes below
- **Findings**: 0 critical, 9 warnings, 3 observations (both reviews, merged)

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| F1 | Warning | An emptied time counted as a run of 0:00, without a time cut | Fixed |
| F2 | Warning | 495 typed as seconds became 59, without a word | Fixed: taken as 8:15 |
| F3 | Warning | "Recalculate" for one change undid an earlier "keep" for another | Fixed: only what a change changed is applied |
| F4 | Warning | "Waiting to sync" although the device had failed to queue the score | Fixed: says so, and offers Submit |
| F5 | Warning | A refusal stayed "Waiting to sync" when the judge could no longer read the score | Fixed |
| F6 | Warning | With full storage, another tab's change wiped entries that only this page had | Fixed |
| F7 | Warning | The storage warning went away while a score was still not stored | Fixed, and home shows it too |
| F8 | Warning | An accidental change to a sent score couldn't be undone | Fixed: "Discard what I entered" |
| F9 | Warning | In a draft, an item not measured yet became 0 when its type changed | Fixed |
| F10 | Observation | The sign-out question promised that drafts would be sent | Fixed |
| F11 | Observation | Nothing told a judge about a newer app version | Fixed: a notice on home |
| F12 | Observation | A judge with developer tools can forge the rules and total stored in a score; the head judge can forge an answer | Accepted for now: only the jury signs in. S-11 must recalculate (roadmap) |

Tests added for two devices and for a cold start with an expired token. Google sign-in with the service
worker stays a manual step in the rollout.
