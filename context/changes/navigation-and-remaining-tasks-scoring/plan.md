# Navigation and Remaining Tasks Scoring Implementation Plan

## Overview

Roadmap S-05 (issue #13; FR-007 to FR-009): a judge scores Traverse, Droning, Maintenance, Presentation and
Additional Points. They enter metres and kilograms, and the app works out the points. The formulas become one
more item type of the import template, so the numbers stay data that the head judge can import and correct.

## Current State Analysis

See `research.md`. All marks, counts, yes/no items and penalties of these tasks can be scored since S-02, and the
droning mission since S-04. Waypoint distance and mass have no type, so judges would calculate them by hand.
Mass can be worth less than 0, which the page can't take as the judge's own points.

## Desired End State

1. A judge enters a waypoint's distance and sees its points at once. 0 m is a perfect waypoint.
2. A judge enters the mass of a rover or drone and sees the bonus or the penalty.
3. The points equal the score sheet's formulas, checked row by row on the owner's machine only.
4. Time deductions apply to any of these tasks once the import file has them.
5. Full rule texts, also the long Presentation checklists, stay closed until the judge opens them.
6. The head judge imports and corrects formulas like any other rule. Older import files still work.

### Key Discoveries:

- Each formula is a start value, plus or minus points for each step away from a limit, within a range.
- The sheet rounds in three ways: full steps, started steps, and rounded points.
- 0 is a perfect distance, but a mass that nobody weighed.
- `firestore.rules` don't look inside items, so rules and stored data don't change.

## Decisions

Made while planning, because the owner asked not to be questioned:

- **One new type, `formula`**, and two Items columns: Formula and Lowest points. Points is the most, as elsewhere.
- **A formula is written in lines**, like bands:
  - rover: `<=75: 15 +1 per full 1; >75: 0 -1 per started 0.5`, from -50 to 30
  - drone: `<=5: 20; >5: 0 -10 per full 0.5`, from -50 to 20
  - waypoint: `>=0: 30 -6 per 1 rounded`, from 0 to 30
- **Steps count from the line's own limit**, below it for `<` and above it for `>`.
- **`full` drops a part of a step, `started` counts it, `rounded` rounds the points** (half goes away from zero, as in
  Excel), and `exact` counts parts in proportion. One of the words is required: without it, a forgotten `full` would
  give other points and nobody would notice.
- **0 gives 0 points, unless a line starts with `>=0`.** So a mass of 0 is "not weighed", and a distance of 0 counts.
- **Exactly one line must fit each measurement**, so a formula has one line, or two that meet at one limit. The import
  refuses holes, overlaps, and formulas that can't reach their highest or lowest points. Those are typing errors that
  would otherwise show up as wrong points.
- **No rule can require a formula rule.** "At its maximum" would mean a nearly perfect measurement.
- **Lowest points is required.** Left empty, a forgotten -50 would silently turn a penalty into 0.
- **Each waypoint is an item of its own** (`O/NAV-010-1` to `-4`), like the split of `O/SCI-210`.
- **A waypoint that wasn't reached:** the judge changes the points to 0. The page says so.
- **The sheet's undocumented percentage per waypoint isn't built.** No rule text explains it. A judge can change the
  points and must say why. The owner should ask whoever set it.
- **"At least one waypoint" for Back to start stays with the judge**, who sees it in the rule text.
- **For an item that can be worth less or more than 0, the judge says whether their own points add or take off.** Phone
  number keyboards have no minus. It starts on the side of the calculated points.
- **A measurement whose 0 changes its meaning with a rule change keeps its points.**
- **A percentage off never adds points**, also when the scored items sum to less than 0.
- **A mass or distance below the maximum asks for feedback**, as FR-009 says for every lost point.
- **Presentation checklists stay one mark with a collapsed text**, as FR-007 says. No sub-marks.

## What We're NOT Doing

- The percentage per waypoint, sub-marks for checklists, and "at least one" requirements.
- The radio-frequency penalty: it has no rule ID. The head judge can add it as a penalty item.
- Copying one weighing to several tasks. Additional Points has one item per task, as in the sheet.
- Changing security rules or stored data. A production deploy.
- Committing the real import file or anyone's results.

## Implementation Approach

The template and parser first, then the arithmetic, then the head judge's form and the judge's screen, then a browser
test of a Traverse and an Additional Points run.

## Phase 1: Item type and import

### Changes Required:

#### 1. `libs/data-access/src/lib/competition.ts`, `competition-edit.ts`, `stored-competition.ts`

**Intent**: Read, check, edit and store the new type.

**Contract**: `FormulaItem { unit, formula: FormulaLine[], minPoints }`,
`FormulaLine { op, limit, start, step, per, count }`; `formatFormula` is the inverse of the parser; `linePoints` is
shared by the check and the scoring.

### Success Criteria:

#### Automated Verification:

- Library tests pass, including refusals and a file without the new columns

## Phase 2: Points

### Changes Required:

#### 1. `libs/data-access/src/lib/scoring.ts`

**Intent**: Calculate formulas; say what is missing; ask the head judge when a formula changes.

**Contract**: `ScoringItem` gains `formula` and `minPoints`. Scores without them keep working.

### Success Criteria:

#### Automated Verification:

- Library tests pass, with points worked out by hand as expected values
- Formulas equal the private score sheet in every row (owner's machine only)

## Phase 3: Screens

### Changes Required:

#### 1. `edit-fields.ts`

**Intent**: The head judge edits unit, formula and lowest points.

#### 2. `score-item.{ts,html}`, kitchen sink

**Intent**: A number field with its unit, the formula in words, and own points above or below 0.

**Contract**: kitchen-sink state `formula` for the page and `add-formula` for the form, with screenshots.

### Success Criteria:

#### Automated Verification:

- App unit tests and lint pass
- Screenshot gate passes, with only explained changes

#### Manual Verification:

- Owner reviews the new screenshots

## Phase 4: Runs in a browser

### Changes Required:

#### 1. `apps/erc-mission-control-offline-e2e/src/navigation.spec.ts`

**Intent**: Prove that formulas survive Firestore, the device and an outage.

**Contract**: A judge scores a Traverse run with a time deduction, and an Additional Points run, offline; the server
gets the sheet's points. A Presentation checklist is closed until opened.

### Success Criteria:

#### Automated Verification:

- Offline e2e passes on both engines

## Phase 5: Reviews and docs

### Success Criteria:

#### Automated Verification:

- Full CI gate passes

#### Manual Verification:

- Owner checks the formulas against the 2027 rulebook when it is out
- Owner finds out what the percentage per waypoint means

## Testing Strategy

Test-plan risks 2 and 5. Expected points are worked out by hand from the rules, never by the code. The repository is
public, so no real row is committed. Every limit is tested on both sides.

## References

- `context/changes/navigation-and-remaining-tasks-scoring/research.md`
- `context/changes/science-tasks-scoring/plan.md`
- `context/foundation/test-plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Item type and import

#### Automated

- [x] 1.1 Library tests pass, including refusals and a file without the new columns — ced953f

### Phase 2: Points

#### Automated

- [x] 2.1 Library tests pass, with points worked out by hand as expected values — ced953f
- [x] 2.2 Formulas equal the private score sheet in every row (owner's machine only) — ced953f

### Phase 3: Screens

#### Automated

- [x] 3.1 App unit tests and lint pass — 4997eeb
- [x] 3.2 Screenshot gate passes, with only explained changes — 6ff98cc

#### Manual

- [ ] 3.3 Owner reviews the new screenshots

### Phase 4: Runs in a browser

#### Automated

- [x] 4.1 Offline e2e passes on both engines — 6ff98cc

### Phase 5: Reviews and docs

#### Automated

- [ ] 5.1 Full CI gate passes

#### Manual

- [ ] 5.2 Owner checks the formulas against the 2027 rulebook when it is out
- [ ] 5.3 Owner finds out what the percentage per waypoint means
