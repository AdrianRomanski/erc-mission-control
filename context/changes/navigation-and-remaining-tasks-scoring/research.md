---
date: 2026-12-27T18:35:26+01:00
researcher: adrian-romanski
git_commit: 77adaef2c8ce2c508d7e14d01087784c9402fe0a
branch: feat/navigation-and-remaining-tasks-scoring
repository: erc-mission-control
topic: "Which formulas the remaining on-site tasks need, and what the scoring code lacks for them (S-05)"
tags: [research, codebase, scoring, import, competition-editing]
status: complete
last_updated: 2026-12-27
last_updated_by: adrian-romanski
---

# Research: navigation and remaining tasks scoring (S-05)

## Research question

What are the exact formulas of Traverse, Droning, Maintenance, Presentation and Additional Points (issue #13),
and what do the import, the scoring library and the scoring screen lack for them?

## Summary

- Two formulas have no item type: the waypoint distance and the mass of a rover or drone. Both are a
  start value plus or minus points for each step away from a limit, between a lowest and a highest value.
- The droning mission (45 / 110 / 195 for 1 / 2 / 3 flights) is a `bands` item since S-04. It needs data, not code.
- Time deductions work for every task since S-02. Last edition's sheet has none for these five tasks.
- The full rule text has been collapsed by default since S-02, also for the Presentation checklists.
- Mass points can be negative or positive. The "Points instead" field can't hold a negative number for such an item.

## Detailed findings

### Formulas, read from the private score sheet

Rules only; no names or results were copied. Sheets `07A`, `07B`, `08`, `10` and `11`.

| Rule | Measured | Points in the sheet |
| --- | --- | --- |
| `O/NAV-010`, each of 4 waypoints | distance d, m | `MAX(0, ROUND(30-6*d, 0))`, times a percentage |
| `O/ADP-010/020`, rover, for 6 tasks | mass, kg | up to 75: `15+MIN(INT(75-m), 15)`; above: `MAX(INT((m-75)*-2), -50)`; empty or 0: 0 |
| `O/ADP-010/020`, drone | mass, kg | up to 5: 20; above: `MAX(-10*INT((m-5)/0.5), -50)`; empty or 0: 0 |
| `O/NAV-110` | successful missions | 45 / 110 / 195 for 1 / 2 / 3 |

- **Rounding differs in each.** The rover's bonus counts full kilograms. Its penalty rounds down a negative number, so
  each *started* half kilogram costs a point: 75.2 kg gives -1. The drone's penalty counts *full* half kilograms:
  5.3 kg gives 0. The waypoint rounds the points, and half a point goes up: 0.25 m gives 29.
- **0 means different things.** A mass of 0 is "not weighed" and gives 0. A distance of 0 is a perfect waypoint and gives 30.
- **The percentage beside each distance is in no rule text.** The sheet holds 0, 50, 80 and 100%, and 50% is common.
  A waypoint that wasn't reached has 0%. What gives 50% or 80% isn't written down.
- "Back to start" (`O/NAV-030`, `O/NAV-040`) counts only if *at least one* waypoint was reached. `requires` means
  another rule at its *maximum*, so it can't say this.
- Autonomy bonuses in Maintenance and all of Presentation are marks up to a maximum, which exist.
- The sheets add a radio-frequency penalty to some teams' totals. It has no rule ID, and the import file has no item for it.

### Import and stored data

- `CompetitionItem` is a union by type; `ITEM_TYPE_COLUMNS` says which optional columns a type uses, and
  `ADDED_LATER` which columns an older file may lack (`libs/data-access/src/lib/competition.ts`).
- `stored-competition.ts` `isItem` checks the type-specific fields when reading.
- `firestore.rules` don't look inside items, so nothing changes there.

### Scoring library

- `pointsRange` gives an item's lowest and highest points; for a mark the lowest is 0 or the points themselves. Mass needs both.
- `rangeMessage` says "from 0 to" the maximum, which would be wrong for mass.
- `calculate` takes a percentage of the scored items' sum. With mass that sum can be below 0, and a percentage off would then *add* points.
- `pointsContent` decides whether a rule change asks the head judge, and must include new fields.
- `entriesAfter` already keeps the points of an item whose type or unit changed.

### Screens

- `score-item.ts` `takesOff` is true only when the maximum is 0 or less, and `NumberInput` removes a minus.
- `edit-fields.ts` shows columns by type.

## Historical context

- `context/changes/science-tasks-scoring/plan.md`: bands, limits from the sheet, formulas as data. Waypoint distance and mass were left to S-05.

## Open questions

- What is the percentage beside each waypoint distance? Owner: product. Doesn't block: a judge can change the points and must say why.
- The 2027 rulebook may change the numbers; they are data in the import file.
