# Navigation and Remaining Tasks Scoring: Plan Brief

> Full plan: `context/changes/navigation-and-remaining-tasks-scoring/plan.md`

## What & Why

Judges of Traverse, Droning, Maintenance, Presentation and Additional Points enter what they measured, and the app
gives the points. Today waypoint distance and mass would be worked out by hand, which the app is meant to end (FR-008).

## Starting Point

Marks, counts, yes/no, penalties, bands and time deductions work. Formulas by distance or mass have no item type.

## Desired End State

All five tasks can be imported, corrected and scored, also offline, with the score sheet's own points.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Where formulas live | In the import file, one new type `formula` | They change every year | Plan |
| Rounding | Written in the formula: full, started or rounded | The sheet uses all three | Research |
| A value of 0 | 0 points, unless a line starts with `>=0` | Not weighed, but a perfect distance | Research |
| Lowest points | Required | A forgotten one would hide a penalty | Plan |
| Percentage per waypoint | Not built; the judge changes the points | No rule text explains it | Research |
| Presentation checklists | One mark, text closed by default | FR-007 | PRD |

## Scope

**In scope:** one item type, two template columns, editing them, the judge's fields, e2e.

**Out of scope:** sub-marks, the waypoint percentage, rules or data changes, deploy.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Item type and import | Template, parser, editing | A typing error read as another formula |
| 2. Points | The formulas | Rounding on the wrong side |
| 3. Screens | The judge's and the head judge's fields | No minus on a phone keyboard |
| 4. Runs in a browser | Proof on both engines | — |
| 5. Reviews and docs | Gate, roadmap | — |

**Prerequisites:** S-02 and S-04, on `main`.

## Open Risks & Assumptions

- The meaning of the percentage per waypoint is unknown.
- The 2027 rulebook may change the numbers. They are data, so the head judge changes the file.

## References

- `context/changes/navigation-and-remaining-tasks-scoring/research.md`
