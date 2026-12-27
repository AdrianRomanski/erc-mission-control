# Probing Run Scoring Implementation Plan

## Overview

Roadmap S-02 (issue #10, the north star): an assigned judge opens a run on a phone, enters counts and
time, sees the points, explains each deduction and submits, also with no network. The app always says
whether the score has reached the jury.

## Current State Analysis

See `research.md`. Tasks, typed items, time bands and runs with `judgeEmails` are stored by the import.
Scores are closed in the rules, nothing calculates points, and the app doesn't open without a network.

## Desired End State

These stand in for US-01's missing acceptance criteria:

1. From home, a judge opens any of their own runs of the day, also a finished one.
2. Each item shows rule ID, title and max points; its description opens on tap.
3. Points and total follow every entry at once, and a calculated value can be overridden.
4. Submitting is refused, with the cursor on the first gap, until each item below its maximum and each
   penalty has feedback.
5. Entries survive a reload and an outage. The screen says "Saved on this device", "Waiting to sync",
   "Sent to the jury" or "Not accepted". A refused score stays on the device and can be sent again.
6. The app opens, and a run can be scored, on a device with no network that was online earlier.

### Key Discoveries:

- A refused write vanishes from Firestore's cache, so entries need their own copy on the device.
- A commit promise doesn't survive a reload; the stored `submissionId` and snapshot metadata do.
- The score sheet confirms the arithmetic; its rows are the expected values in the tests.

## Decisions

Confirmed by the owner on 2026-12-22 (unchanged from the outline):

- `O/PRB-010` 0–3 × 40, `O/PRB-020` 0–3 × 20, `O/PRB-050` 20 only when `O/PRB-020` is at its maximum,
  `O/PRB-100` and `O/PRB-110` −20 each time without a cap. Time cuts the net sum: over 7:30 −10%, 12:30
  −20%, 17:30 −30%, 22:30 −40%, on total time.
- A third observer contact warns; the task main judge decides.
- Feedback is required for every item below its maximum and every penalty, not for the time cut.
- A judge can edit after submitting, until approval.
- One decision per rule change, for all affected scores.

Made while planning, because the owner asked not to be questioned:

- **Drafts stay on the device.** Entries go to `localStorage` on every change and to Firestore on
  submit. The jury never sees a half-finished score.
- **Score id is `{uid}~{runId}`** in `editions/{id}/scores`, so two judges never share one, and a rule
  can check the owner of a document that doesn't exist yet.
- **Only the judge who wrote a score can read it** for now. S-11 and S-12 open it to the main judges.
- **Rule changes never rewrite a score.** The answer is stored in
  `tasks/{id}/ruleChanges/{rulesVersion}`, and `effectiveScore` applies the answers when a score is
  read. So a score that syncs late is treated like the others, and what the judge sent stays as
  evidence. A missing answer counts as "keep".
- **A judge taken off a run** can no longer send or change its score. A stored score stays. A late one
  is shown as not accepted and kept on the device.
- **A run with a score** gets `hasScores: true` in the same batch as the score, and can't be deleted.
- **Overrides** stay between 0 and the item's maximum (for penalties: at most 0).
- **A negative sum is cut like in the sheet**: −40 at −10% is −36.
- **Two devices, one judge:** each submission names the one it `replaces`. If another one is stored, it is
  refused and the judge chooses which to keep. A counter wouldn't do: the second of two queued
  submissions would match it.
- **A lost answer:** the same submission may arrive twice, and a stored `submissionId` counts as sent
  whatever the write's promise said.
- **Editing after a rule change** uses the rules that apply to the score after the answers, not the live
  task, so sending it again can't undo "keep".
- **"Recalculate" applies only what that change changed**, so it can't undo an earlier "keep".
- **A judge can discard** what the jury doesn't have, after a question.
- **An item that changed its type** keeps its points when scores are recalculated.
- **Home keeps the edition's tasks and the judge's runs of all days on the device**, so a run never opened
  before can be scored offline. It also lists every score that hasn't reached the jury, also from another
  day, a deleted run or an earlier edition.
- **Importing over an edition with scores** asks first: its scores stay behind, and those still waiting
  on phones are refused.
- **Signing out** warns while scores haven't reached the jury.

## What We're NOT Doing

- Approval, seeing the other judge's score, totals and rankings (S-03, S-11 to S-13).
- Formulas other tasks need: bands by weight, length or distance, and mass (S-04, S-05). The screen works
  for any task built from the four item types.
- Checking the arithmetic in security rules: they can't loop. The jury's approval covers it.
- A web app manifest and icons for installing the app.
- A production deploy. The runbook is prepared in `deploy-plan.md`.

## Implementation Approach

A pure scoring library first, then the rules, then the head judge's decision, then the judge's screen, and
last the service worker. Each phase leaves the gate green.

## Phase 1: Scoring library

### Changes Required:

#### 1. `libs/data-access/src/lib/scoring.ts`

**Intent**: Calculate a task's points from entries, say what is missing before submitting, and apply the
head judge's answers to rule changes.

**Contract**: `ScoringRules` (version, time deductions, items with scoring fields and title),
`ScoreEntries`, `scoreTask`, `scoreProblems`, `effectiveScore`, `StoredScore`, `scoreId`.
`competitionChanges` also reports `scoringChanged`.

### Success Criteria:

#### Automated Verification:

- Library tests pass, with the score sheet's rows as expected values

## Phase 2: Security rules

### Changes Required:

#### 1. `firestore.rules`, `firestore.e2e.rules`

**Intent**: Only an assigned judge writes their own score, in the current edition, until it's approved.
Rule changes need an answer. A run with a score stays.

**Contract**: `scores/{uid~runId}`, `tasks/{id}/ruleChanges/{version}`, `schedule.hasScores`.

### Success Criteria:

#### Automated Verification:

- Rules tests pass, each refusal with an allowed twin

## Phase 3: The head judge's decision

### Changes Required:

#### 1. Editing gateway, page and form

**Intent**: A change that affects points asks once whether to keep or recalculate all scores. A text-only
change doesn't ask. A run with a score can't be deleted, and the form says why.

**Contract**: `save(editionId, edit, opened, decision)`, result kind `undecided`,
`LoadedEdition.scoredRuns`.

### Success Criteria:

#### Automated Verification:

- App unit tests pass
- Editing e2e passes with the question answered

## Phase 4: Scoring screen

### Changes Required:

#### 1. `apps/erc-mission-control/src/app/scoring/`

**Intent**: The judge's screen, its device copy, its Firestore seam, and the status and links on home.

**Contract**: route `/score/:editionId/:runId`; `ScoreGateway`, `LocalScores`, `scoreStatus`. Kitchen-sink
states for loading, empty, problems, waiting, sent, refused, conflict and no access.

### Success Criteria:

#### Automated Verification:

- App unit tests and lint pass
- Offline e2e passes on both engines: outage, reload, sync, and a refused score

#### Manual Verification:

- Owner scores a run on a phone, and it's not slower than the sheet

## Phase 5: Opening with no network

### Changes Required:

#### 1. Service worker

**Intent**: The app shell and every lazy screen load from the device.

**Contract**: `@angular/service-worker` in the production and emulator builds; `ngsw-worker.js` served with
`no-cache`. Playwright blocks service workers everywhere except in the cold-start spec, because
`page.route` can't see requests they answer. The spec opens a run that was never opened online.

### Success Criteria:

#### Automated Verification:

- Cold-start e2e passes: app server and Firestore unreachable, run opened and scored
- Production build stays within budgets

#### Manual Verification:

- Owner repeats the airplane-mode drill on each kind of judge device

## Phase 6: Reviews and docs

### Success Criteria:

#### Automated Verification:

- Full CI gate passes

#### Manual Verification:

- Owner reviews the new and changed screenshots
- Owner runs the production rollout

## Testing Strategy

Test-plan risks 1 to 5. Expected points come from the score sheet, never from the code. Offline tests
include a refused write, not only a clean reconnect.

## References

- `context/changes/probing-run-scoring/research.md`
- `context/changes/competition-editing/plan.md` (score contract)
- `context/foundation/test-plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Scoring library

#### Automated

- [x] 1.1 Library tests pass, with the score sheet's rows as expected values — 68979ff

### Phase 2: Security rules

#### Automated

- [x] 2.1 Rules tests pass, each refusal with an allowed twin — 711066c

### Phase 3: The head judge's decision

#### Automated

- [x] 3.1 App unit tests pass — 0d69eeb
- [x] 3.2 Editing e2e passes with the question answered — fa9aa49

### Phase 4: Scoring screen

#### Automated

- [x] 4.1 App unit tests and lint pass — e0c5ab5
- [x] 4.2 Offline e2e passes on both engines: outage, reload, sync, and a refused score — e0c5ab5

#### Manual

- [ ] 4.3 Owner scores a run on a phone, and it's not slower than the sheet

### Phase 5: Opening with no network

#### Automated

- [x] 5.1 Cold-start e2e passes: app server and Firestore unreachable, run opened and scored — e0c5ab5
- [x] 5.2 Production build stays within budgets — e0c5ab5

#### Manual

- [ ] 5.3 Owner repeats the airplane-mode drill on each kind of judge device

### Phase 6: Reviews and docs

#### Automated

- [x] 6.1 Full CI gate passes — fa9aa49

#### Manual

- [ ] 6.2 Owner reviews the new and changed screenshots
- [ ] 6.3 Owner runs the production rollout
