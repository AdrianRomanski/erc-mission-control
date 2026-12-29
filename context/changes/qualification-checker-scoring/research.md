---
date: 2026-12-28T16:45:00+01:00
researcher: adrian-romanski
git_commit: 623fb48e0893d6881d860a9ff18b9390abf8a71d
branch: feat/qualification-checker-scoring
repository: erc-mission-control
topic: "Qualification checker scoring, averaging, and >50% gap routing to a third checker (S-06)"
tags: [research, codebase, scoring, qualification, firestore-rules, import, ui]
status: complete
last_updated: 2026-12-28
last_updated_by: adrian-romanski
---

# Research: Qualification checker scoring (S-06)

**Date**: 2026-12-28T16:45:00+01:00
**Researcher**: adrian-romanski
**Git Commit**: 623fb48e0893d6881d860a9ff18b9390abf8a71d
**Branch**: feat/qualification-checker-scoring
**Repository**: erc-mission-control

## Research Question

How do qualification tasks (Preliminary Report, Video, Final Report) work in the official ERC scoring workbook, and what do the data model, scoring engine, Firestore rules, import/edit template, and Angular UI need to support two-checker averaging and >50% gap routing to a third checker (issue #14, FR-011)?

## Summary

- The three qualification stages (`preliminary-report`, `video`, `final-report`) are already present in the private import workbook's `Tasks` and `Items` sheets as `manual` and `penalty` items, so individual checker scoring already works with the existing item types.
- In the official scoring workbook, Preliminary Report (`03_O_Preliminary_Report`), Video (`04_O_Video`), and Final Report (`05_O_Final_Report`) compute each sub-item as `AVERAGE(checker1, checker2)` (and `AVERAGE(checker1, checker2, checker3)` on Video) and sum the averaged items.
- The codebase currently models only **scheduled runs** (`editions/{id}/schedule/{runId}`) with required `date`, `startsAt`, `endsAt` and 1–2 judges (`libs/data-access/src/lib/competition.ts:120-133, 1060-1089`). It has no qualification task kind, no third-checker assignment, no multi-checker averaging/gap calculation, and no way for any role (including `taskMainJudge` / `headJudge`) to read multiple checkers' scores (`firestore.rules:178`).
- `MAX_DOCUMENTS = 490` (`libs/data-access/src/lib/competition.ts:359`) caps a single import transaction (`teams + tasks + runs`); scheduling 124 teams × 3 qualification stages (372 runs) alongside finals runs would risk exceeding 490 documents (`context/changes/testing-large-edits-and-access/research.md:142-143`).

## Detailed Findings

### Qualification structure in the private workbook

Structure and formulas only; no team or checker names or real measurements copied.

- **Preliminary Report** (`03_O_Preliminary_Report`): 5 scored sections (`O/PRR-010`..`O/PRR-050`, totaling 150 max pts, split into 12 sub-items) plus document penalties (`O/PRR-070`, including page-limit penalty formula `-reportSum * extraPages / (extraPages + 25)`). Each scored sub-item has 2 checker columns and an `AVERAGE` column (`=IF(COUNT(c1,c2)=0,"",AVERAGE(c1,c2))`). Checkers are assigned per section or per document, with separate feedback fields.
- **Video** (`04_O_Video`): 7 scored items (`O/VID-010`..`O/VID-070`, totaling 100 max pts) plus 4 penalty items (`O/VID-080`..`O/VID-110`, up to -50 pts). Each item has **3 checker columns** and an `AVERAGE` column (`=IF(COUNT(c1,c2,c3)=0,"",AVERAGE(c1,c2,c3))`), plus Feedback #1, #2, #3.
- **Final Report** (`05_O_Final_Report`): 8 scored sections (`O/FIR-010`..`O/FIR-080`, totaling 150 max pts) plus document penalties (`O/FIR-090`, including page-limit multiplier `*(1 - extraPages / (extraPages + 35))`). Same 2-checker `AVERAGE` pattern per sub-item.
- **Import workbook (`ERC2026 import (S-05).xlsx`)**: Already lists `preliminary-report`, `video`, and `final-report` in `Tasks` and all their items in `Items` using `manual` and `penalty` types. `Schedule` has no qualification rows.

### Data model, template, and editing

- `CompetitionTask` (`libs/data-access/src/lib/competition.ts:107-112`) has `{ id, name, timeDeductions, items }` — no field distinguishing qualification tasks from on-site finals tasks.
- `TEMPLATE` (`libs/data-access/src/lib/competition.ts:217-347`) defines `Teams`, `Tasks`, `Items`, `Schedule`. New columns must be listed in `ADDED_LATER` (`L350-356`) so older templates remain importable (`readSheet`, `L538-543`).
- `readJudges` (`libs/data-access/src/lib/competition.ts:1060-1089`) only parses `Judge 1` and `Judge 2` on `Schedule`.
- `applyEdit` (`libs/data-access/src/lib/competition-edit.ts:181-225`) round-trips through `toSheets` and `parseCompetition`; `CompetitionEditGateway` increments `editions/{id}.revision`.

### Scoring engine and offline persistence

- `scoreTask` and `scoreProblems` (`libs/data-access/src/lib/scoring.ts:230-336`) compute a single judge's `TaskResult` and validate mandatory feedback on any item where `points < max`. No averaging or gap-detection logic exists yet.
- `LocalScores` (`apps/erc-mission-control/src/app/scoring/local-scores.ts:66-170`) persists scores to `localStorage` under `erc.score.<uid>.<editionId>.<runId>` before writing to Firestore.
- `ScoreGateway` (`apps/erc-mission-control/src/app/scoring/score-gateway.ts:62-215`) writes `editions/{id}/scores/{uid}~{runId}` and sets `schedule/{runId}.hasScores = true` in a `writeBatch`. `injectScore` (`score-watch.ts:20-106`) watches only the signed-in judge's own score doc.
- `ScorePage` (`apps/erc-mission-control/src/app/scoring/score-page.ts:74-487`) enforces S-03 independence: scopes state by `key()`, shows only the other judge's name, never their score.

### Firestore security rules and Cloud Functions

- `firestore.rules:146-187`: `scores/{scoreId}` allows `get` ONLY when `hasJudgeRole() && scoreId.split('~')[0] == request.auth.uid`. Neither `list` nor cross-judge reads by `taskMainJudge`/`headJudge` are currently allowed.
- `firestore.e2e.rules` must stay in exact parity with `firestore.rules` (enforced by `apps/firestore-rules-tests/src/schedule.spec.ts:127-141`).
- `apps/functions/src/` contains only the `health` HTTP probe (`health.ts:26-36`). Note: `apps/erc-mission-control-offline-e2e/playwright.config.mts` runs only Auth (9190) and Firestore (8180) emulators — not the Functions emulator.

### UI, Kitchen Sink, and Visual Gate

- `Home` (`apps/erc-mission-control/src/app/home/home.html:24-32`) already has a placeholder `home-section-taskMainJudge` ("Task review") and `home-section-headJudge` ("Competition").
- Shared UI primitives live in `apps/erc-mission-control/src/app/ui/` (`appButton`, `appPage`, `appField`, `appNumberInput`, `appStepper`, `appSectionLink`, `app-loader`, `CONFIRM`).
- Every new UI state/component gets a row appended to `/__kitchen-sink` (`apps/erc-mission-control/src/app/kitchen-sink/score-state.ts:326`) and covered by `visual.spec.ts`.

## Code References

- `libs/data-access/src/lib/competition.ts:107-133, 217-359, 1060-1089` — `CompetitionTask`, `CompetitionRun`, `TEMPLATE`, `ADDED_LATER`, `MAX_DOCUMENTS`, `readJudges`.
- `libs/data-access/src/lib/scoring.ts:230-336, 454-488` — `scoreTask`, `scoreProblems`, `StoredScore`, `scoreId`, `effectiveScore`.
- `libs/data-access/src/lib/competition-edit.ts:181-225, 429-450` — `applyEdit`, `competitionChanges`.
- `firestore.rules:127-187` — `schedule` and `scores` rules.
- `apps/erc-mission-control/src/app/scoring/score-gateway.ts:62-215` — `watchScore`, `watchSheet`, `keepOnDevice`, `submit`.
- `apps/erc-mission-control/src/app/scoring/score-page.ts:74-487` — `ScorePage`.
- `apps/erc-mission-control/src/app/home/home.html:24-45` — role sections on Home.

## Architecture Insights

- Lessons learned (`context/foundation/lessons.md`): (1) cached role is UI hint only — authorize in `firestore.rules` on `request.auth.token.role`; (2) store offline writes in `LocalScores` before Firestore, settle only on confirmed server snapshot matching `submissionId`, name `replaces`, and allow idempotent resends.
- S-03 independence rule: while scoring, a checker must never see another checker's score (not even that it exists).

## Historical Context (from prior changes)

- `context/changes/independent-second-judge-scoring/` (S-03): established per-judge score docs `scores/{uid}~{runId}`, `ScorePage` key-scoped state, and blind scoring.
- `context/changes/testing-large-edits-and-access/research.md:142-143`: flagged that 124 teams × 3 qualification stages = 372 runs could hit the 490-doc single-transaction import limit if stored as schedule runs.

## Open Questions (for `/10x-plan` interview)

1. **50% gap denominator & granularity** (PRD Open Question #2 / Issue #14): Is >50% measured against the item's max points (`|a - b| / max > 0.5`) or against the higher of the two scores (`|a - b| / max(a, b) > 0.5`), and is it checked per scored item or on the task total?
2. **Third-checker assignment & resolution**: How is the 3rd checker assigned when a gap is flagged (head/task-main judge assigns on demand vs pre-assigned), does the 3rd checker score blind, and how is the final score computed once 3 scores exist (average of all 3, average of 2 closest, or 3rd checker decides)?
3. **Qualification task & assignment model**: Should qualification tasks be marked on the `Tasks` sheet (e.g. a `Qualification` / `Mode` column) and reuse `Schedule` (or a separate `Qualification` assignment model without Mars Yard time slots)?
4. **Who sees averaged results & gap flags in S-06**: Where do `taskMainJudge` / `headJudge` view qualification averages, gap flags, and assign the 3rd checker?
