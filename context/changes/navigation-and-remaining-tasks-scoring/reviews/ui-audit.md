# UI audit: scored item and the edit form, after S-05

Views: `apps/erc-mission-control/src/app/scoring/score-item.html` and the formula fields of
`apps/erc-mission-control/src/app/competition/edit-form.html`. Literal colours in both views: 0. No new token or
shared component was needed. Date: 2026-12-27.

## Charges

| # | Charge | Effect on the user | Decision |
| --- | --- | --- | --- |
| C1 | `score-item.html`: 0 m is the best distance, and easily typed for "not reached" | 30 points for a waypoint the rover never reached | Fixed: the item says what 0 means, before anything is typed |
| C2 | `score-item.ts`: the judge's own points for a mass couldn't be negative | A penalty couldn't be corrected on a phone | Fixed: "Add" and "Take off", starting on the calculated side |
| C3 | "Take points off" wrapped to two lines on a phone | Uneven buttons | Fixed: shorter names; the group is named after the item |
| C4 | The note about 0 repeated the error above it | More to read when something is wrong | Fixed: only one of them shows |
| C5 | `edit-fields.ts`: Unit came after Formula and Lowest points | The formula was asked for before what it measures in | Fixed: Unit first |
| C6 | `edit-fields.ts`: the formula was one line, cut off on a phone, under seven lines of help | The head judge couldn't see the formula they were correcting | Fixed: three lines, where a line break also separates; shorter help |
| C7 | `score-item.html`: "Add" and "Take off" came right under the mass, before the label of the points | They seemed to change the mass | Fixed: under the label, above the points |
| C8 | `score-state.ts`: the note about 0 (C1) was in no picture | It could disappear unnoticed | Fixed: a third waypoint at 0 m |

C6 to C8 come from a second audit of the finished views.

Entry points: both views are behind the existing guards; this change adds no route.

## States

| State | Scored item | Edit form |
| --- | --- | --- |
| Default | `ks-score-formula`, third waypoint | `ks-edit-form-add-formula` |
| Hover, focus-visible | shared button and input tokens | same |
| Disabled | same inputs as `ks-score-sent` | same inputs as `ks-edit-form-judge` |
| Error | second waypoint | formula, lowest points |
| Empty | second waypoint | lowest points |
| Loading | N/A for an item; the page has its own rows | N/A; the page has its own rows |

## Baseline changes

- New on both engines: `ks-score-formula`, `ks-edit-form-add-formula`.
- `ks-edit-form-comparison`: the same content, less than a pixel lower, because a new row above moved it.
