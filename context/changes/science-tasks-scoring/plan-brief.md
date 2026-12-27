# Science Tasks Scoring: Plan Brief

> Full plan: `context/changes/science-tasks-scoring/plan.md`

## What & Why

Judges of Exploration, AstroBio and Sampling enter what they measured, and the app gives the points. Today
they would look up each band by hand, which is what the app is meant to end (FR-008).

## Starting Point

The scoring screen takes any task made of counts, yes/no, penalties and marks. Bands by weight, length or
depth, the rover's weighing error and the late-report percentage have no item type.

## Desired End State

All three tasks can be imported, corrected and scored, also offline, with the score sheet's own points.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Where the formulas live | In the import file | They change every year | Plan |
| Limits | The score sheet's, not the rule text's | The text has gaps; the sheet decided the points | Research |
| Weighing error | A band item compared with another item | The judge types the rover's reading, not a subtraction | Plan |
| Late report | Percent of the scored items, entered by the judge | As in the sheet | Research |
| Older import files | Still accepted | Only new columns are missing | Plan |

## Scope

**In scope:** two item types, three template columns, editing them, the judge's fields, e2e.

**Out of scope:** S-05 formulas, hours to percent, rules or data changes, deploy.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Item types and import | Template, parser, editing | An older file refused |
| 2. Points | Bands, differences, percent | A limit on the wrong side |
| 3. Screens | The judge's and the head judge's fields | A long page on a phone |
| 4. A Sampling run in a browser | Proof on both engines | — |
| 5. Reviews and docs | Gate, roadmap | — |

**Prerequisites:** S-02, on `main`.

## Open Risks & Assumptions

- The 2027 rulebook may change the numbers. They are data, so the head judge changes the file.
- The late-report formula has no example to check against.

## References

- `context/changes/science-tasks-scoring/research.md`
