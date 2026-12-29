# Qualification Checker Scoring Implementation Plan

## Overview

Enable qualification checker scoring for Preliminary Report, Video, and Final Report (PRD FR-011, roadmap S-06, issue #14): two checkers score each qualification team independently, the app averages their scores per item, flags any item with a >50% gap relative to the item's point span, lets a `taskMainJudge` or `headJudge` assign a blind third checker on demand, and computes the final 3-way average once the third checker submits.

## Current State Analysis

- `CompetitionTask` (`libs/data-access/src/lib/competition.ts:107-112`) has no flag distinguishing qualification tasks from on-site finals tasks.
- `TEMPLATE` (`libs/data-access/src/lib/competition.ts:217-356`) defines `Teams`, `Tasks`, `Items`, `Schedule` with `ADDED_LATER` for backward-compatible columns. `readJudges` (`L1060-1089`) only reads 1–2 judges.
- `scoring.ts` (`libs/data-access/src/lib/scoring.ts`) computes single-judge `scoreTask` and `effectiveScore`, with no multi-checker averaging or gap detection.
- `firestore.rules:146-187` restricts `editions/{id}/scores/{scoreId}` to `allow get` for the authoring judge only (`scoreId.split('~')[0] == request.auth.uid`); `taskMainJudge` and `headJudge` cannot read or list qualification scores, and cannot add a 3rd checker to a qualification run.
- `Home` (`apps/erc-mission-control/src/app/home/home.html:24-45`) shows `TodaySchedule` (today's date only) and has a stub `home-section-taskMainJudge` ("Task review") and `home-section-headJudge` ("Competition").
- `ScorePage` (`apps/erc-mission-control/src/app/scoring/score-page.ts:180-183`) assumes at most 1 other judge in its blind-scoring notice.

## Desired End State

1. Head judges can mark tasks as qualification (`Qualification: yes`) in the Excel import template and in `/competition/edit/tasks`, and import/edit 2-checker qualification assignments in `Schedule`.
2. Assigned checkers (Checker 1, Checker 2, and any assigned Checker 3) see their assigned qualification tasks on `Home` regardless of date, and score them blindly offline-safe on `/score/:editionId/:runId` with 3-checker-aware wording.
3. `libs/data-access` computes per-item averages and >50% point-span gap flags (`|c1 - c2| / span > 0.5`), returning status `waiting` (<2 scores), `averaged` (2 scores, no item gap >50%), `needsThirdChecker` (2 scores, >=1 item gap >50%, <3 scores), or `final` (3 scores averaged `(c1 + c2 + c3) / 3`).
4. `taskMainJudge` and `headJudge` can open `/qualification` from `Home` to inspect qualification statuses, per-item averages, flagged items, and assign a 3rd checker (email + name, distinct from Checkers 1 & 2) on flagged runs. If a reviewer is also an assigned checker on a run and hasn't submitted yet, other checkers' scores are hidden until they submit.
5. `firestore.rules` (and `firestore.e2e.rules`) authorize qualification score reads and 3rd-checker assignment for `taskMainJudge`/`headJudge` while keeping checker-to-checker reads strictly forbidden.
6. Unit tests, Firestore rules tests, kitchen-sink visual gate, and Playwright offline-e2e (`qualification.spec.ts`) all pass.

### Key Discoveries:

- `libs/data-access/src/lib/competition.ts:350-356`: New template columns must be added to `ADDED_LATER` so older templates remain importable.
- `apps/firestore-rules-tests/src/schedule.spec.ts:127-141`: `firestore.e2e.rules` must remain in exact parity with `firestore.rules` (except the `syncProbe` block).
- `apps/erc-mission-control/src/app/kitchen-sink/score-state.ts:326`: New kitchen-sink rows must be appended at the end so existing baselines stay pixel-identical.
- `apps/erc-mission-control/src/styles.scss` & `AGENTS.md`: Zero literal colours in `src/app/**`, only bundled Noto Sans characters (no `≥`/`≤` Unicode glyphs that fail visual gate), sticky bars carry `.app-bottom-bar`.
- `context/foundation/lessons.md`: Always authorize on `request.auth.token.role` in `firestore.rules`, and persist offline writes to `LocalScores` before Firestore.

## What We're NOT Doing

- Not building full task-main-judge approval/locking (S-11), head-judge approval/audit (S-12), or rankings/export (S-13, S-14).
- Not introducing a separate `Qualification` Excel sheet or separate Firestore subcollection alongside `schedule`.
- Not adding a Cloud Function trigger for qualification aggregation (keeps offline-e2e runnable with Auth + Firestore emulators only).
- Not changing the 490-document single-transaction import cap (`MAX_DOCUMENTS`).
- Not adding automated page-limit penalty formulas beyond the existing `manual` items in the import template.

## Implementation Approach

Extend the existing competition, scoring, and rules architecture cleanly:
1. Add `qualification: boolean` on `CompetitionTask` (optional `Qualification` column on `Tasks` in `ADDED_LATER`) and propagate `qualification: true` onto `StoredScore` (validated in `firestore.rules` against the task doc) so Firestore rules can safely allow `taskMainJudge`/`headJudge` to `list` qualification scores with a `where('qualification', '==', true)` query without ever exposing finals scores.
2. Put all averaging and >50% gap math in pure functions in `libs/data-access/src/lib/scoring.ts`, using `effectiveScore` so mid-event rule changes stay consistent.
3. Allow `taskMainJudge` and `headJudge` in `firestore.rules` to append a 3rd checker (`judges` 2 -> 3, `judgeEmails` 2 -> 3, existing 2 checkers immutable) on a qualification run.
4. Keep checkers 100% blind (S-03) on `/score/:editionId/:runId`, surface their assigned qualification items on `Home`, and provide `/qualification` for `taskMainJudge`/`headJudge`.

## Phase 1: Qualification data model, averaging engine & template

### Overview

Add the `qualification` flag to tasks in the template, parser, editor, and Firestore mappers, add `qualification` to `StoredScore`, and implement pure qualification averaging + >50% per-item gap detection in `libs/data-access`.

### Changes Required:

#### 1. Task model, Excel template, parser & edit round-trip

**File**: `libs/data-access/src/lib/competition.ts`

**Intent**: Mark qualification tasks in the domain model and Excel template without breaking imports made from earlier templates.

**Contract**:
- Add `qualification: boolean` (defaulting to `false`) to `CompetitionTask`.
- Add `Qualification` column (`key: 'qualification'`, optional, accepts `yes` / empty, case-insensitive) to `TEMPLATE.tasks` and optional `Judge 3 email` / `Judge 3 name` columns (`judge3Email`, `judge3Name`) to `TEMPLATE.schedule`; append all three to the flat `ADDED_LATER` array (`readonly TemplateColumn[]`).
- Extend `readJudges` to loop `[1, 2, 3]` (still requiring Judge 1, rejecting duplicate emails and mismatched names) so 3-checker qualification runs round-trip cleanly through `parseCompetition` and `applyEdit`.
- Add unit tests in `libs/data-access/src/lib/competition.spec.ts` covering `Qualification: yes`, empty, invalid value, 3rd judge round-trip, and older templates lacking the new columns.

#### 2. Competition editing & Firestore storage mappers

**File**: `libs/data-access/src/lib/competition-edit.ts`

**Intent**: Preserve and allow editing the `qualification` flag on tasks, and preserve a 3rd checker on a qualification run when unrelated edits occur.

**Contract**:
- Include `qualification` in `toSheets` for `Tasks` (`'yes'` / `''`) and check `old.qualification !== task.qualification` in `competitionChanges`.
- Extend `runCells`, `replaceJudge`, `runRefusal`, and `judgeProblem` to handle `[1, 2, 3]` judges so editing teams, tasks, or judges never drops Judge 3 on a qualification run.
- Add unit tests in `libs/data-access/src/lib/competition-edit.spec.ts`.

**File**: `libs/data-access/src/lib/stored-competition.ts`, `libs/data-access/src/lib/schedule.ts`

**Intent**: Persist and hydrate `qualification` on task docs and `StoredSlot` docs (defaulting missing field to `false` for older editions).

**Contract**: Update `toTask`, `fromStored`, `StoredSlot`, and `toStoredSlot` to read/write `qualification: Boolean(raw.qualification)` (and propagate `task.qualification` onto each run's `StoredSlot` so `TodaySchedule` can exclude remote qualification runs).

#### 3. Qualification averaging & >50% gap engine

**File**: `libs/data-access/src/lib/scoring.ts`

**Intent**: Compute qualification averages across 2 or 3 checkers and detect per-item >50% gaps relative to each item's point span.

**Contract**:
- Add optional `qualification?: boolean` on `StoredScore` (written as `true` for qualification tasks, `false` otherwise).
- Export pure types and function `scoreQualification(rules: TaskRules, scores: readonly StoredScore[], changes?: readonly RuleChange[]): QualificationResult`:
  - Applies `effectiveScore(score, changes)` to each checker's score.
  - Deduplicates/orders by `judgeEmail` (or `judgeUid`), taking up to 3 checker scores.
  - For each item in `rules.items`: computes point span `span = Math.abs(range.max - range.min)` using `pointsRange(item)`.
  - With 2 scores: computes `gap = Math.abs(p1 - p2)`, `gapRatio = span > 0 ? gap / span : 0`, `flagged = gapRatio > 0.5` (strictly greater than 0.5; exact 0.5 is NOT flagged), `average = roundPoints((p1 + p2) / 2)`.
  - With 3 scores: computes `average = roundPoints((p1 + p2 + p3) / 3)` (retains `flagged` from the first two checkers if needed, or sets `resolved = true`).
  - Status: `'waiting'` (<2 scores), `'needsThirdChecker'` (2 scores and any item `flagged`), `'averaged'` (2 scores and no item `flagged`), `'final'` (3 scores).
  - Total: sum of item averages (rounded to 2 decimal places) when status is `'averaged'` or `'final'`; `null` when `'waiting'` or `'needsThirdChecker'`.
- Export helper `roundPoints(n: number): number` (2 decimal places, avoids floating-point noise like `13.333333333333334`).
- Add comprehensive unit tests in `libs/data-access/src/lib/scoring.spec.ts` covering: 0/1/2/3 checkers, exact 50% boundary (not flagged), 50.1% boundary (flagged), negative penalty item span, 0-span item, 3-checker average, and rule-change recalculation.

### Success Criteria:

#### Automated Verification:

- Data-access and app unit tests pass: `npx nx test erc-mission-control`
- Lint passes: `npx nx lint erc-mission-control`

#### Manual Verification:

- Confirm `scoreQualification` boundary cases (exact 50% vs >50%, negative penalties, 3-way average) match FR-011 decisions

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation before proceeding to Phase 2.

---

## Phase 2: Firestore security rules & rules tests

### Overview

Extend `firestore.rules` (via the mandatory `firestore-rules-author` specialist subagent) and `firestore.e2e.rules` so `taskMainJudge` and `headJudge` can list/read qualification scores and assign a 3rd checker on a qualification run, while keeping normal `judge`s strictly blind to other checkers' scores.

### Changes Required:

#### 1. Firestore Security Rules

**File**: `firestore.rules` (authored via `firestore-rules-author` subagent) and `firestore.e2e.rules` (exact parity mirror)

**Intent**: Authorize qualification score reads and 3rd-checker assignment for `taskMainJudge`/`headJudge` without weakening S-03 blind isolation or existing finals rules.

**Contract**:
- Helper `isReviewer()`: `request.auth != null && request.auth.token.role in ['taskMainJudge', 'headJudge']`.
- Helper `isQualificationTask(editionId, taskId)`: `get(taskPath(taskId)).data.get('qualification', false) == true`.
- `editions/{editionId}/scores/{scoreId}`:
  - Keep existing `allow get` for authoring judge (`hasJudgeRole() && scoreId.split('~')[0] == request.auth.uid`).
  - Add `allow get, list: if isReviewer() && resource.data.get('qualification', false) == true;` (supports `where('qualification', '==', true)` query cleanly without cross-document `get()` on list).
  - In `submits()`: allow optional `'qualification'` key in `hasOnly([...])` and enforce `score().get('qualification', false) == isQualificationTask(editionId, score().taskId)` so a client cannot spoof `qualification: true` on a finals score (or omit it on a qualification score).
- `editions/{editionId}/schedule/{runId}`:
  - Add `allow update` for `isReviewer()` on `isCurrent()` when:
    - `isQualificationTask(editionId, resource.data.taskId)`
    - `request.resource.data.diff(resource.data).affectedKeys().hasOnly(['judges', 'judgeEmails'])`
    - `resource.data.judges.size() == 2 && request.resource.data.judges.size() == 3`
    - `resource.data.judgeEmails.size() == 2 && request.resource.data.judgeEmails.size() == 3`
    - First 2 entries of `judges` and `judgeEmails` are identical to `resource.data`
    - The 3rd entry has non-empty `email` and `name`, `judgeEmails[2] == judges[2].email.lower()`, and `!(judgeEmails[2] in resource.data.judgeEmails)`.

#### 2. Security Rules Tests

**File**: `apps/firestore-rules-tests/src/qualification.spec.ts`

**Intent**: Prove every allow and deny path for qualification scores and 3rd-checker assignment against the real Firestore emulator.

**Contract**:
- Test: `taskMainJudge` and `headJudge` can `get` and `list` (`where('qualification', '==', true)`) qualification scores, and CANNOT `get` or `list` finals scores (`qualification: false`).
- Test: Normal `judge` CANNOT `get` another checker's qualification score and CANNOT `list` qualification scores.
- Test: Checker cannot spoof `qualification: true` on a finals task or `qualification: false` on a qualification task.
- Test: `taskMainJudge` and `headJudge` can append a 3rd checker to a qualification run (2 -> 3), and CANNOT do so on a finals run, CANNOT modify Checkers 1 or 2, CANNOT add a duplicate checker email, CANNOT add a 4th checker, and normal `judge` CANNOT assign a 3rd checker.
- Existing `schedule.spec.ts` parity test confirms `firestore.e2e.rules` matches `firestore.rules`.

### Success Criteria:

#### Automated Verification:

- Firestore rules tests pass: `npx nx test firestore-rules-tests`

#### Manual Verification:

- Review `firestore.rules` diff to confirm no privilege escalation or unintended finals-score exposure

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation before proceeding to Phase 3.

---

## Phase 3: Checker scoring flow, Home qualification list & task editing

### Overview

Wire `qualification` into `ScorePage` / `ScoreGateway`, display assigned qualification tasks on `Home` so any checker (including a newly assigned 3rd checker) can open them regardless of date, and expose `Qualification` in competition task editing.

### Changes Required:

#### 1. Score submission & 3-checker blind copy

**File**: `apps/erc-mission-control/src/app/scoring/score-page.ts`, `apps/erc-mission-control/src/app/scoring/score-page.html`

**Intent**: Include `qualification: Boolean(task.qualification)` on submitted `StoredScore` objects, and render natural S-03 blind-scoring text when 2 or 3 checkers are assigned.

**Contract**:
- `ScorePage` writes `qualification: task.qualification` when building `StoredScore`.
- `otherJudges` computed lists all assigned judges except the signed-in user; template renders `"<name> scores this run too. You don't see each other's scores."` for 1 other judge and `"<name1> and <name2> score this run too. You don't see each other's scores."` for 2 other judges.
- Update `apps/erc-mission-control/src/app/scoring/score-page.spec.ts` with 3-checker blind-copy and `qualification` flag assertions.

#### 2. Home assigned qualification list

**File**: `apps/erc-mission-control/src/app/scoring/qualification-assignments.ts` (and `.html`, `.scss`, `.spec.ts`), `apps/erc-mission-control/src/app/home/home.ts`, `apps/erc-mission-control/src/app/home/home.html`

**Intent**: Let any signed-in checker see all qualification runs assigned to them on `Home` (independent of today's Mars Yard date) and open them via `<app-score-link>`.

**Contract**:
- `<app-qualification-assignments [email]="...">` watches the current edition's qualification tasks and runs where `judgeEmails` contains the signed-in email, sorted by task name and team name, rendering `<app-score-link>` for each.
- Renders nothing (and adds zero layout gap/margin) when the judge has no assigned qualification runs (keeping `home.png` untouched for finals-only judges).
- Filter out `slot.qualification` in `TodaySchedule` (`schedule-gateway.ts` / `today-schedule.ts`) so qualification runs dated today do not duplicate in "Today's schedule" or hijack the "Your next team" countdown.
- Uses only repo design tokens and shared UI components; co-located spec verifies rendering for Checker 1, Checker 2, and Checker 3.

#### 3. Competition task editing

**File**: `apps/erc-mission-control/src/app/competition/edit-fields.ts` (and related edit form/spec)

**Intent**: Allow the head judge to view and toggle `Qualification` when editing a task in `/competition/edit/tasks`.

**Contract**: Add `qualification` field to task edit fields (`yes` / empty or checkbox/select matching existing edit form conventions) with unit test coverage.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx test erc-mission-control`
- Lint (including `ui-literals:check`) passes: `npx nx lint erc-mission-control`
- Production build passes: `npx nx build erc-mission-control`

#### Manual Verification:

- Assigned qualification runs appear on Home for Checkers 1, 2, and 3 and open `/score/:editionId/:runId` with blind-scoring copy

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation before proceeding to Phase 4.

---

## Phase 4: Qualification review & third-checker routing UI

### Overview

Build the `/qualification` view for `taskMainJudge` and `headJudge` to inspect qualification scoring progress, per-item averages, >50% gap flags, and assign a blind 3rd checker, plus wire Home navigation links and `/__kitchen-sink` states.

### Changes Required:

#### 1. Route, guard & Home links

**File**: `apps/erc-mission-control/src/app/auth/auth.guards.ts`, `apps/erc-mission-control/src/app/app.routes.ts`, `apps/erc-mission-control/src/app/home/home.html`

**Intent**: Protect `/qualification` for `taskMainJudge` and `headJudge` and link it from Home.

**Contract**:
- Add `signedInAsReviewer` guard (`role === 'taskMainJudge' || role === 'headJudge'`, else redirect `'/'`).
- Add route `path: 'qualification'`, `canMatch: [signedInAsReviewer]` -> lazy `QualificationPage`.
- In `home.html`, add link (`a[appButton]`, `data-testid="open-qualification"`) in `home-section-taskMainJudge` and `home-section-headJudge`.

#### 2. Qualification gateway

**File**: `apps/erc-mission-control/src/app/qualification/qualification-gateway.ts` (and `.spec.ts`)

**Intent**: Stream current edition qualification tasks, their schedule runs, rule changes, and qualification scores (`where('qualification', '==', true)`), and persist 3rd-checker assignment.

**Contract**:
- `watchQualification(next, error)` returns unsubscribe; combines `config/currentEdition`, `tasks` (filtered to `qualification === true`), `schedule` runs for those tasks, `ruleChanges`, and `scores` queried with `where('qualification', '==', true)`.
- `assignThirdChecker(editionId, runId, existingJudges, checker: CompetitionJudge): Promise<void>` updates `editions/{editionId}/schedule/{runId}` with `judges: [...existingJudges, checker]` and `judgeEmails: [...existingEmails, checker.email.toLowerCase()]`.

#### 3. Qualification review page

**File**: `apps/erc-mission-control/src/app/qualification/qualification-page.ts` (and `.html`, `.scss`, `.spec.ts`)

**Intent**: Give `taskMainJudge` and `headJudge` a clear overview of qualification runs, per-item averages, >50% gap highlights, and an inline form to assign a 3rd checker on flagged runs.

**Contract**:
- Uses `main[appPage width="wide"]`, `a[appButton]`, `button[appButton]`, `div[appField]`, and design tokens from `styles.scss` (zero literal colours, only bundled Noto Sans characters).
- Groups or filters by qualification task (`Preliminary Report`, `Video`, `Final Report`), showing each team's run with status badge: `Waiting for checkers`, `Averaged`, `Needs 3rd checker`, `Final (3 checkers)`.
- Expandable/detail panel per run shows per-item table: Rule ID, Title, Checker 1 pts, Checker 2 pts, (Checker 3 pts when present), Average, and a `Gap > 50%` warning badge on flagged items (not colour alone).
- **Self-assigned reviewer blind guard**: if the signed-in reviewer is in `run.judgeEmails` and has NOT submitted their own score yet, hides other checkers' scores/averages for that run and shows a link to score it first.
- **Assign 3rd checker form**: shown when status is `needsThirdChecker` and `run.judges.length === 2` (or shows assigned 3rd checker waiting status when `judges.length === 3` and <3 scores). Validates non-empty email + name, valid email format, and not equal to Checker 1 or Checker 2 email; surfaces Firestore errors cleanly via `errorCode`.
- Covers all 7 UI states (default, hover, focus-visible, disabled, error, empty, loading).

#### 4. Kitchen Sink states

**File**: `apps/erc-mission-control/src/app/kitchen-sink/qualification-state.ts`, `kitchen-sink.ts`, `kitchen-sink.html`

**Intent**: Render the qualification view's non-happy and key states in `/__kitchen-sink` for visual regression gating.

**Contract**: Append new `.ks__row` entries at the end of `kitchen-sink.html` (`ks-qualification-review`, `ks-qualification-empty`) using static fake `QualificationGateway` data so existing baselines are untouched.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx test erc-mission-control`
- Lint (including `ui-literals:check`) passes: `npx nx lint erc-mission-control`
- Production build passes (within 8 kB component style budget): `npx nx build erc-mission-control`

#### Manual Verification:

- Inspect `/qualification` and `/__kitchen-sink` at desktop and mobile widths for layout, contrast, focus-visible, and error states

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation before proceeding to Phase 5.

---

## Phase 5: Offline E2E, visual gate & final verification

### Overview

Prove the full qualification checker workflow end-to-end in Playwright against real Auth + Firestore emulators (desktop + mobile), update visual gate baselines with explained delta, and run the complete CI gate.

### Changes Required:

#### 1. E2E fixture helper & qualification spec

**File**: `apps/erc-mission-control-offline-e2e/src/schedule-fixture.ts`, `apps/erc-mission-control-offline-e2e/src/qualification.spec.ts`, `apps/erc-mission-control-offline-e2e/playwright.config.mts`

**Intent**: Verify two-checker blind scoring, averaging, >50% gap detection, 3rd-checker assignment, 3rd-checker blind scoring, and final 3-way average end-to-end.

**Contract**:
- Add fixture helper (e.g. `addQualification`) in `schedule-fixture.ts` seeding a qualification task (with synthetic items, no real team/checker names) and 2-checker runs.
- `qualification.spec.ts` (included in the sequential `score-chromium` / `score-mobile-webkit` projects):
  1. Scenario A (agreement): Checker 1 and Checker 2 score blindly (within 50% on every item); `taskMainJudge` opens `/qualification`, sees status `Averaged` and exact per-item average + total.
  2. Scenario B (>50% gap -> 3rd checker): Checker 1 and Checker 2 score blindly with a >50% gap on one item; `taskMainJudge` opens `/qualification`, sees `Needs 3rd checker` and the flagged item, assigns Checker 3; Checker 3 signs in, sees the qualification task on Home, scores blindly without seeing Checker 1/2 scores; `taskMainJudge` sees status `Final (3 checkers)` and exact 3-way average.
- Update visual baselines in `apps/erc-mission-control-offline-e2e/src/visual.spec.ts-snapshots/` for the newly appended kitchen-sink rows only.

### Success Criteria:

#### Automated Verification:

- Full CI gate passes: `npx nx run-many -t lint test build e2e`
- Firestore rules suite passes: `npx nx test firestore-rules-tests`
- Offline E2E (including `qualification.spec.ts` and `visual.spec.ts`) passes: `npx nx e2e erc-mission-control-offline-e2e`

#### Manual Verification:

- Review visual diff of newly added kitchen-sink snapshots (no unexpected changes to existing snapshots)
- Confirm zero real team/checker names or measurements from `context/private/` appear in the git diff

## Testing Strategy

### Unit Tests:
- `libs/data-access/src/lib/competition.spec.ts`: `Qualification` column parsing (`yes`, empty, invalid, missing column backward compatibility).
- `libs/data-access/src/lib/competition-edit.spec.ts`: editing `qualification` flag, preserving 3rd checker on unrelated edits.
- `libs/data-access/src/lib/scoring.spec.ts`: `scoreQualification` for 0/1/2/3 checkers, exact 50% vs >50% boundary, negative penalty span, 0-span, 3-way averaging, rule-change recalculation.
- `apps/erc-mission-control/src/app/scoring/score-page.spec.ts`: 3-checker blind copy, `qualification` field on submitted score.
- `apps/erc-mission-control/src/app/scoring/qualification-assignments.spec.ts`: Home qualification list rendering and hiding when empty.
- `apps/erc-mission-control/src/app/qualification/qualification-page.spec.ts`: statuses, gap badges, blind guard for self-assigned reviewer, 3rd-checker form validation & error handling.

### Integration Tests:
- `apps/firestore-rules-tests/src/qualification.spec.ts`: emulator security rules for qualification score reads, spoofing prevention, and 3rd-checker assignment.
- `apps/erc-mission-control-offline-e2e/src/qualification.spec.ts`: full browser flow across Chromium and mobile WebKit.

### Manual Testing Steps:
1. Verify boundary cases of `scoreQualification` against FR-011.
2. Verify `/qualification` and `/__kitchen-sink` at desktop and mobile widths.
3. Verify visual snapshot delta contains only new qualification rows.

## Performance Considerations

- Qualification scores query uses `where('qualification', '==', true)` scoped to `editions/{editionId}/scores`, avoiding reading on-site finals scores.
- Single-field equality query on `qualification` uses Firestore's automatic single-field index (no composite index required).

## Migration Notes

- Existing editions and tasks without a `qualification` field default to `false` in `fromStored` and `firestore.rules` (`.get('qualification', false)`).
- Existing Excel templates without a `Qualification` column continue to import cleanly via `ADDED_LATER`.

## References

- Related research: `context/changes/qualification-checker-scoring/research.md`
- PRD: `context/foundation/prd.md` (FR-011)
- Roadmap: `context/foundation/roadmap.md` (S-06)
- Lessons learned: `context/foundation/lessons.md`
- Similar scoring slices: `context/changes/independent-second-judge-scoring/`, `context/changes/navigation-and-remaining-tasks-scoring/`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Qualification data model, averaging engine & template

#### Automated

- [x] 1.1 Data-access and app unit tests pass (`npx nx test erc-mission-control`) — 2f78f99
- [x] 1.2 Lint passes (`npx nx lint erc-mission-control`) — 2f78f99

#### Manual

- [x] 1.3 Confirm `scoreQualification` boundary cases match FR-011 decisions — 2f78f99

### Phase 2: Firestore security rules & rules tests

#### Automated

- [x] 2.1 Firestore rules tests pass (`npx nx test firestore-rules-tests`) — 77567a2

#### Manual

- [x] 2.2 Review `firestore.rules` diff for privilege escalation or finals-score exposure — 77567a2

### Phase 3: Checker scoring flow, Home qualification list & task editing

#### Automated

- [x] 3.1 Unit tests pass (`npx nx test erc-mission-control`) — dafa54c
- [x] 3.2 Lint passes (`npx nx lint erc-mission-control`) — dafa54c
- [x] 3.3 Production build passes (`npx nx build erc-mission-control`) — dafa54c

#### Manual

- [x] 3.4 Assigned qualification runs appear on Home for Checkers 1, 2, and 3 and open `/score/:editionId/:runId` with blind-scoring copy — dafa54c

### Phase 4: Qualification review & third-checker routing UI

#### Automated

- [x] 4.1 Unit tests pass (`npx nx test erc-mission-control`) — 0a38fe6
- [x] 4.2 Lint passes (`npx nx lint erc-mission-control`) — 0a38fe6
- [x] 4.3 Production build passes (`npx nx build erc-mission-control`) — 0a38fe6

#### Manual

- [x] 4.4 Inspect `/qualification` and `/__kitchen-sink` at desktop and mobile widths — 0a38fe6

### Phase 5: Offline E2E, visual gate & final verification

#### Automated

- [x] 5.1 Full CI gate passes (`npx nx run-many -t lint test build e2e`) — 6ee9688
- [x] 5.2 Firestore rules suite passes (`npx nx test firestore-rules-tests`) — 6ee9688
- [x] 5.3 Offline E2E passes (`npx nx e2e erc-mission-control-offline-e2e`) — 6ee9688

#### Manual

- [x] 5.4 Review visual diff of newly added kitchen-sink snapshots — 6ee9688
- [x] 5.5 Confirm zero real team/checker names or measurements from `context/private/` in git diff — 6ee9688
