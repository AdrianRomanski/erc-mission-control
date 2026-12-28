# Qualification Checker Scoring — Plan Brief

> Full plan: `context/changes/qualification-checker-scoring/plan.md`
> Research: `context/changes/qualification-checker-scoring/research.md`

## What & Why

ERC qualification stages (Preliminary Report, Video, Final Report) are scored independently by two checkers whose points are averaged per item, with a third checker reviewing any large disagreement (PRD FR-011, issue #14). Building this on top of the offline-safe scoring stack eliminates hand-averaged spreadsheets and ensures >50% disagreements are caught before scores become final.

## Starting Point

The app already supports offline-safe independent two-judge scoring (`S-02`–`S-05`) and all item types used by qualification tasks (`manual`, `penalty`), but has no qualification task flag, no multi-checker averaging or >50% gap detection, no 3rd-checker assignment, and `firestore.rules` allows only the authoring judge to read their own score.

## Desired End State

Head judges mark qualification tasks in the template or editor; assigned checkers see their qualification items on Home and score them blindly; `taskMainJudge` and `headJudge` view per-item averages and >50% gap flags on `/qualification` and assign a blind 3rd checker on demand; once the 3rd checker submits, the final 3-way average is shown.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) | Source |
| --- | --- | --- | --- |
| Gap denominator | Item point span (`\|c1 - c2\| / span > 0.5`) | Stable at low scores and handles negative penalties cleanly without divide-by-zero edge cases. | Plan |
| Gap granularity | Per scored item | Catches offsetting disagreements across sections and matches the workbook's per-item `AVERAGE` columns. | Plan |
| 3rd-checker resolution | Average of all 3 checkers per item | Matches the ERC Video sheet formula (`AVERAGE(c1,c2,c3)`) with no midpoint tiebreak ambiguity. | Plan |
| Data model | `Qualification: yes` on `Tasks` (`ADDED_LATER`) + reuse `Schedule` runs | Reuses `LocalScores`, `ScoreGateway`, `ScorePage`, and `CompetitionEdit` without duplicating subcollections. | Plan |
| 3rd-checker workflow | `taskMainJudge`/`headJudge` assigns on demand; 3rd checker scores blind | Preserves S-03 unbiased scoring and avoids pre-assigning unused 3rd checkers. | Plan |
| Aggregation & review UI | Dedicated `/qualification` view for reviewers with direct Firestore rules | Works in production and offline-e2e without requiring a Functions emulator while keeping checkers blind. | Plan |

## Scope

**In scope:** `qualification` task flag in template/editor, `scoreQualification` averaging & >50% gap engine, Firestore rules & emulator tests for reviewer reads and 3rd-checker assignment, Home qualification list, 3-checker blind `ScorePage`, `/qualification` review UI + kitchen sink, offline E2E.

**Out of scope:** Full approval/locking (S-11), head-judge audit/overrides (S-12), rankings/export (S-13/S-14), Cloud Function triggers, raising `MAX_DOCUMENTS = 490`.

## Architecture / Approach

Mark qualification tasks with `qualification: true` and stamp `qualification: true` onto `StoredScore` (verified by `firestore.rules` against the task doc). `taskMainJudge` and `headJudge` query qualification scores via `where('qualification', '==', true)` in `/qualification`, compute averages and >50% item gaps via `scoreQualification()` in `libs/data-access`, and append a 3rd checker to `schedule/{runId}` when flagged. Checkers remain strictly isolated to their own score doc and score blindly via `ScorePage`.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Data model, averaging & template | `qualification` task flag + `scoreQualification` pure engine | Breaking older Excel templates (mitigated via `ADDED_LATER`) |
| 2. Firestore rules & tests | Reviewer read of qualification scores + 3rd-checker update rule | Exposing finals scores or breaking `firestore.e2e.rules` parity |
| 3. Checker flow & Home list | Home qualification assignments + 3-checker blind copy + task edit | Date filtering hiding remote qualification runs |
| 4. Qualification review UI | `/qualification` page + 3rd-checker form + kitchen sink | Blind-scoring leak if a `taskMainJudge` is also a checker |
| 5. Offline E2E & visual gate | `qualification.spec.ts` + visual baselines + full CI gate | Snapshot drift on unrelated kitchen-sink rows |

**Prerequisites:** S-02–S-05 on current branch; Java 21+ for Firestore emulator tests.
**Estimated effort:** 5 incremental phases with automated gates per phase.

## Open Risks & Assumptions

- Importing >490 total documents in one transaction remains capped until multi-batch import is built; qualification datasets within the cap work cleanly.
- `taskMainJudge` who is also assigned as a checker on a run has other checkers' scores hidden in `/qualification` until they submit their own score.

## Success Criteria (Summary)

- Two checkers score a qualification run blindly; `/qualification` shows exact per-item averages when all gaps are <=50%.
- Any item with `|c1 - c2| / span > 0.5` flags the run as `Needs 3rd checker`, allows a reviewer to assign Checker 3, and averages all 3 scores once Checker 3 submits blindly.
- Full CI gate (`lint`, `test`, `build`, `e2e`), `firestore-rules-tests`, and `erc-mission-control-offline-e2e` pass with zero private competition data leaked.
