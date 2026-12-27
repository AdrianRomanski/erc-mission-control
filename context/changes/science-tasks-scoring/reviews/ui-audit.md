# UI audit: the scored item, after S-04

View: `apps/erc-mission-control/src/app/scoring/score-item.html`. Tokens: `src/styles.scss`. Components:
`src/app/ui/`. Literal colours in the changed files: 0.

## Charges

| # | Charge | Effect on the judge | Decision |
| --- | --- | --- | --- |
| C1 | `score-item.html`, `.item__entry`: "Change points" lined up with the field's label, not the field | Reads as part of the label row | Fixed (`.item__entry--labelled`) |
| C2 | A reading without the weight it is compared with gave 0 points and no reason | The judge can't tell a wrong reading from a missing weight | Fixed: the item says which measurement to enter |
| C3 | The bands of a weight take two lines on a phone, on every measured item | A longer page to scroll during a run | Kept: FR-007 wants the rule in sight; closed descriptions stay closed |

No missing token and no new shared component: the inputs are `appNumberInput` in `appField`.

## States (kitchen sink, `ks-score-science`, desktop and phone)

| State | Where |
| --- | --- |
| Default | Regolith weight, 30 g |
| Hover, focus-visible, disabled | From `ui/` components and tokens; nothing overridden here |
| Error | Drilling depth without a measurement; a reading without feedback |
| Empty | Drilling depth |
| Loading, offline, refused | N/A for an item; the page's own rows show them |

## Baseline changes

- `ks-score-science` is new on both engines.
- `ks-score-not-queued` (desktop): only its bottom edge, where the border of the row added after it now shows.
