# UI audit: scored item and the edit form, after S-04

Views: `apps/erc-mission-control/src/app/scoring/score-item.html` and the measurement fields of
`apps/erc-mission-control/src/app/competition/edit-form.html`. Tokens: `src/styles.scss`. Shared components:
`src/app/ui/`. Literal colours in both views: 0. Second pass 2026-12-27, on PR #26.

## Charges

| # | Charge | Effect on the user | Decision |
| --- | --- | --- | --- |
| C1 | `score-item.html`, `.item__entry`: "Change points" stood next to the whole field, held in place by a margin | With an error it slid sideways on a desktop and left a gap on a phone, just when the judge looks for what to fix | Fixed: it shares a row with the control, inside the field, and errors come below. The margin is gone |
| C2 | A reading without the weight it is compared with, or with a weight of 0, gave 0 points and no reason | The judge can't tell a wrong reading from a missing weight | Fixed: the item says why |
| C3 | `edit-fields.ts`: "Compare with" came after Unit and Bands, and choosing it removed Unit from above it | The head judge fills in a unit that then disappears, and the page jumps | Fixed: it comes first, because it decides what the other two mean |
| C4 | `kitchen-sink/edit-state.ts`: the form's measurement fields had no row | Nobody would see them break | Fixed: `ks-edit-form-add-bands` and `ks-edit-form-comparison` |
| C5 | The bands take two lines on a phone, on every measured item | A longer page to scroll during a run | Kept: FR-007 wants the rule in sight |
| C6 | `score-item.ts`: "≥" isn't in the bundled font | Each device drew it in another font; CI's screenshot gate caught it | Fixed: `>=`, as in the import file; rule added to `AGENTS.md` |

Entry points: both views are behind the existing guards; this change adds no route.

## States

| State | Scored item | Edit form |
| --- | --- | --- |
| Default | `ks-score-science` | `ks-edit-form-comparison` |
| Hover | shared button; its own picture | same |
| Focus-visible | shared tokens; keyboard order in `scoring.spec.ts` | same |
| Disabled | same inputs as `ks-score-sent` | same inputs as `ks-edit-form-judge` |
| Error | drilling depth, rover reading | `ks-edit-form-add-bands` |
| Empty | drilling depth | N/A: a form starts empty |
| Loading | N/A for an item; the page has its own rows | N/A; the page has its own rows |

## Baseline changes

- New on both engines: `ks-score-science`, `ks-edit-form-add-bands`, `ks-edit-form-comparison`.
- Every desktop `ks-score-*` with a counter: "Change points" is 3 px lower, centred on the counter (C1).

Guard: the token and component rules are already in `AGENTS.md`, and `ui-literals:check` runs before lint.
