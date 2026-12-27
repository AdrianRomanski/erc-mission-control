# Science Tasks Scoring Implementation Plan

## Overview

Roadmap S-04 (issue #12; FR-007 to FR-009): a judge scores Exploration, AstroBio and Sampling, and enters
grams, centimetres and percent instead of points. The formulas become item types of the import template, so
the numbers stay data that the head judge can import and correct.

## Current State Analysis

See `research.md`. The scoring screen already takes any task made of counts, yes/no, penalties and marks. Bands,
differences and percentages have no type, so today the judge would work them out by hand.

## Desired End State

1. A judge enters a sample's weight, length or depth and sees the points of its band at once.
2. A judge enters what the rover weighed and sees the points for its difference from the judges' weight.
3. A judge enters the percentage for a late report and sees the points it takes off.
4. The points equal what last edition's score sheet gives, checked row by row on the owner's machine only.
5. The head judge imports and corrects bands like any other rule. A changed band asks what happens to the
   scores already given. A file made from the earlier template still imports.

### Key Discoveries:

- The score sheet settles the limits where the rule text has gaps (25.5 g, exactly 30 cm).
- A difference needs another item's measurement, a percentage needs the other items' points.
- `firestore.rules` don't look inside items, so rules and stored data don't change.

## Decisions

Made while planning, because the owner asked not to be questioned:

- **The sheet's limits win over the rule texts**, because they decided last year's points.
- **Two new types, `bands` and `percent`**, and three Items columns: Unit, Bands, Compare with. Bands are
  written like time deductions: `>0: 5; >25: 10`, with `>` or `>=`.
- **A difference is a `bands` item with "Compare with"**, whose bands use `<`. The judge types the rover's
  reading and the app subtracts. The compared rule is a measurement in the same task.
- **A difference has the unit of what it is compared with**, so its own Unit stays empty. A file that says
  otherwise is refused: it would compare grams with centimetres.
- **A rule change that takes away a measurement keeps the points of what was compared with it**, as does a
  changed unit: 30 g isn't 30 kg.
- **So does a reading compared with something this judge never measured.** A draft's reading that has no
  points yet is asked for again instead.
- **With points of the judge's own, a weight is still needed** once a reading is compared with it.
- **0 always gives 0 points**: nothing was measured. For a difference, also when the compared weight is 0.
- **Points of a `bands` item must equal its best band.** It is redundant on purpose: a typing error in the
  bands shows up at import.
- **`percent` takes off a part of the scored items' points**, before penalties, as in the sheet. Points is the
  most percent, e.g. −100. One per task. The judge enters the percentage, as in the sheet; hours aren't
  converted, because the two parts of the Exploration report have different rates.
- **Rock and regolith readings are two items** (`O/SCI-240-1`, `O/SCI-240-2`), like the split of
  `O/SCI-210` in the current import file.
- **Files from the earlier template still import.** Only the three new columns may be missing; for the
  others a missing column stays an error, because it could hide data.
- **No rounding**, as in the sheet.

## What We're NOT Doing

- Waypoint distance, mass bonus and other formulas (S-05).
- Bands that go down with a larger measurement, except for differences. No science rule needs them.
- Converting hours of delay into a percentage.
- Changing security rules or stored data. A production deploy.
- Committing the real import file or anyone's results. Only the limits, needed to test the arithmetic, are here.

## Implementation Approach

The template and parser first, then the arithmetic, then the head judge's form and the judge's screen, then a
browser test of a whole Sampling run.

## Phase 1: Item types and import

### Changes Required:

#### 1. `libs/data-access/src/lib/competition.ts`, `competition-edit.ts`, `stored-competition.ts`

**Intent**: Read, check, edit and store the two new types.

**Contract**: `BandsItem { unit, bands: Band[], compareWith }`, `PercentItem`,
`Band { op, limit, points }`; `formatBands` is the inverse of the parser. An item that another one is
compared with can't be deleted.

### Success Criteria:

#### Automated Verification:

- Library tests pass, including a file without the new columns

## Phase 2: Points

### Changes Required:

#### 1. `libs/data-access/src/lib/scoring.ts`

**Intent**: Calculate bands, differences and the percentage; say what is missing.

**Contract**: `ScoringItem` gains `unit`, `bands`, `compareWith`; `measuredDifference`. `sameScoring` and rule
changes notice the new fields. Scores without them keep working.

### Success Criteria:

#### Automated Verification:

- Library tests pass, with points worked out by hand as expected values

## Phase 3: Screens

### Changes Required:

#### 1. `edit-fields.ts`

**Intent**: The head judge edits unit, bands and comparison.

**Contract**: "Compare with" is a choice of the task's measurements.

#### 2. `score-item.{ts,html}`, `score-page.{ts,html}`, kitchen sink

**Intent**: A number field with its unit, the bands in sight, and the difference spelled out.

**Contract**: input `compared`; kitchen-sink state `science` with its screenshots.

### Success Criteria:

#### Automated Verification:

- App unit tests and lint pass
- Screenshot gate passes, with only explained changes

#### Manual Verification:

- Owner reviews the new screenshot

## Phase 4: A Sampling run in a browser

### Changes Required:

#### 1. `apps/erc-mission-control-offline-e2e/src/science.spec.ts`

**Intent**: Prove that the new fields survive Firestore, the device and an outage.

**Contract**: A judge scores a Sampling run offline; the server gets the sheet's points.

### Success Criteria:

#### Automated Verification:

- Offline e2e passes on both engines

## Phase 5: Reviews and docs

### Success Criteria:

#### Automated Verification:

- Full CI gate passes

#### Manual Verification:

- Owner checks the bands against the 2027 rulebook when it is out

## Testing Strategy

Test-plan risks 2 and 5. Expected points are worked out by hand from the limits, never by the code. The
repository is public, so no real row is committed. Every limit is tested on both sides.

## References

- `context/changes/science-tasks-scoring/research.md`
- `context/changes/probing-run-scoring/plan.md` (score contract)
- `context/foundation/test-plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Item types and import

#### Automated

- [x] 1.1 Library tests pass, including a file without the new columns — 673942a

### Phase 2: Points

#### Automated

- [x] 2.1 Library tests pass, with points worked out by hand as expected values — 673942a

### Phase 3: Screens

#### Automated

- [x] 3.1 App unit tests and lint pass — dcbd4c9
- [x] 3.2 Screenshot gate passes, with only explained changes — dcbd4c9

#### Manual

- [ ] 3.3 Owner reviews the new screenshot

### Phase 4: A Sampling run in a browser

#### Automated

- [x] 4.1 Offline e2e passes on both engines — 591286e

### Phase 5: Reviews and docs

#### Automated

- [x] 5.1 Full CI gate passes — 591286e

#### Manual

- [ ] 5.2 Owner checks the bands against the 2027 rulebook when it is out
