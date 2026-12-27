# Independent Second-Judge Scoring Implementation Plan

## Overview

Roadmap S-03 (issue #11, FR-010): both judges of a run score it on their own. S-02 already separates
their scores, so this change proves it with two real judges, closes the gaps in the tests, and tells the
judge about it on the scoring screen.

## Current State Analysis

See `research.md`. A score belongs to one judge and one run (`{uid}~{runId}`), on the server and on the
device. The rules refuse reading, listing and changing someone else's. The scoring page doesn't mention
the second judge, and no browser test has two judges on one run.

## Desired End State

1. Both judges of a run submit their own score, in any order, also after an outage. Both are stored as
   entered.
2. In the app, nothing of one judge's score shows up for the other: not on another device, and not when
   they use the same one in turn, also with the page still open in a second tab.
3. One judge's correction, or the approval of one score, doesn't touch or block the other's.
4. The scoring page names the other judge and says that the scores are separate.

### Key Discoveries:

- `otherJudges` reads only `judges`, so it can take a run as well as a slot
  (`libs/data-access/src/lib/schedule.ts`).
- The scoring page restarts only for another run, not for another user. With the page open in two tabs, a
  half-typed time passes to the judge who signs in next (found in the plan review).
- The kitchen sink's run has one judge, so a new state leaves the existing screenshots alone.

## Decisions

Made while planning, because the owner asked not to be questioned:

- **No new storage, rules or fields.** S-02's score id already gives FR-010.
- **The page says "Gina Google scores this run too. You don't see each other's scores."** It is left out
  when the run has one judge, and when the judge can't score the run any more.
- **The page doesn't say whether the other judge has submitted.** That could hurry or sway a judge, and
  missing submissions are the task main judge's view (FR-014, S-11).
- **A score waiting on a shared device waits for its judge.** Firestore sends queued writes only for the
  user who made them, and signing out already warns about it.
- **`hasScores` stays readable by the jury.** It says that somebody scored a run, not who or what.

## What We're NOT Doing

- Comparing the two scores or deciding between them (S-11).
- Letting main judges read scores (S-11, S-12). S-11 has to decide what a task main judge who is one of
  the two judges sees before submitting; added to the roadmap.
- A third checker (S-06).
- Hiding one judge's entries from another who opens the developer tools on a shared device. Browser
  storage can't keep that apart.
- A production deploy. Rules and data don't change, so this goes out with the next Hosting deploy.

## Implementation Approach

Rules tests first, then the line on the page, then two judges in a browser.

## Phase 1: Rules tests

### Changes Required:

#### 1. `apps/firestore-rules-tests/src/scores.spec.ts`

**Intent**: Prove that two scores of one run live side by side.

**Contract**: Both hold what each judge sent after a correction by one of them; an approved score doesn't
block the other judge's first score or correction.

### Success Criteria:

#### Automated Verification:

- Rules tests pass

## Phase 2: Scoring page

### Changes Required:

#### 1. `libs/data-access/src/lib/schedule.ts`

**Intent**: Let the scoring page ask who the other judge is.

**Contract**: `otherJudges` accepts anything with `judges`.

#### 2. `apps/erc-mission-control/src/app/scoring/score-page.{ts,html}`, kitchen sink

**Intent**: Tell the judge that the other judge scores the same run separately.

**Contract**: `data-testid="score-other-judge"` under the run's task and time; kitchen-sink state
`two-judges` with its screenshots.

#### 3. `score-page.ts`, page state

**Intent**: Start again when another judge signs in while the page is open.

**Contract**: The typed time, the problems and the sheet listener belong to one judge and run.

### Success Criteria:

#### Automated Verification:

- App and library unit tests and lint pass
- Screenshot gate passes, with only the new state's pictures added

#### Manual Verification:

- Owner reviews the new screenshot

## Phase 3: Two judges in a browser

### Changes Required:

#### 1. `apps/erc-mission-control-offline-e2e/src/two-judges.spec.ts`

**Intent**: Prove the outcome against the real rules, on both engines.

**Contract**: Runs with the scoring specs, one at a time. Two judges score one run in an outage and sync;
two judges use one device in turn. `signIn` in `score-steps.ts` takes any seeded judge.

### Success Criteria:

#### Automated Verification:

- Offline e2e passes on both engines

## Phase 4: Reviews and docs

### Success Criteria:

#### Automated Verification:

- Full CI gate passes

## Testing Strategy

Test-plan risks 1 and 3. Every refusal keeps an allowed twin. The two judges give different totals, so a
mix-up can't pass unnoticed.

## References

- `context/changes/independent-second-judge-scoring/research.md`
- `context/changes/probing-run-scoring/plan.md` (score contract)
- `context/foundation/test-plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Rules tests

#### Automated

- [x] 1.1 Rules tests pass — 0b32a39

### Phase 2: Scoring page

#### Automated

- [x] 2.1 App and library unit tests and lint pass — 8d7285b
- [x] 2.2 Screenshot gate passes, with only the new state's pictures added — 8d7285b

#### Manual

- [ ] 2.3 Owner reviews the new screenshot

### Phase 3: Two judges in a browser

#### Automated

- [x] 3.1 Offline e2e passes on both engines — a53abc4

### Phase 4: Reviews and docs

#### Automated

- [x] 4.1 Full CI gate passes — ce348eb
