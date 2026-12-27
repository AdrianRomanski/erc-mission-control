---
date: 2026-12-27T17:21:03+01:00
researcher: adrian-romanski
git_commit: eeeea92314e358e73d6bb6883d9e50e9f8f22ff2
branch: feat/science-tasks-scoring
repository: erc-mission-control
topic: "Which formulas the science tasks need, and what the scoring code lacks for them (S-04)"
tags: [research, codebase, scoring, import, competition-editing]
status: complete
last_updated: 2026-12-27
last_updated_by: adrian-romanski
---

# Research: science tasks scoring (S-04)

## Research question

What are the exact formulas of Exploration, AstroBio and Sampling (issue #12), and what do the import,
the scoring library and the scoring screen lack for them?

## Summary

- The scoring screen works for any task built from the four item types, so the science tasks can be scored
  today, but only with points the judge works out by hand.
- Three formulas in last edition's score sheet have no item type: bands by a measurement, bands by the
  difference between two measurements, and a percentage off for a late report.
- The sheet is more exact than its own rule texts, and in two places it differs from them.

## Detailed findings

### Formulas, read from the private score sheet

Points and limits only; no names were copied. Sheets `06A`, `06B` and `06C`.

| Rule | Measured | Points |
| --- | --- | --- |
| `O/SCI-210`, regolith and rock weight | g | >0: 5, >25: 10, >50: 15, >75: 20, >100: 25 |
| `O/SCI-210`, rock length | cm | ≥5: 5, ≥7: 10, ≥10: 15, ≥12: 20, ≥15: 30 |
| `O/SCI-310`, deep sample weight | g | >0: 10, >25: 15, >50: 20, >75: 30, >100: 50 |
| `O/SCI-310`, depth | cm | >0: 10, ≥15: 40, ≥30: 70 |
| `O/SCI-240` (regolith, rock) and `O/SCI-340` (deep) | the rover's own reading, g | difference from the judges' weight <1: 10, <10: 6, <50: 3, <500: 1 |
| `O/SCI-410` (Exploration), `O/SCI-940` (AstroBio) | percent | taken off the sum of the scored items; penalties are added after it |

- **Text and formula differ.** The texts say "1-25g" and "26-50g", which leaves 25.5 g without a band; the
  sheet gives it 10. The depth text gives exactly 30 cm to no band; the sheet gives it 70.
- A rock under 5 cm makes the sheet's formula fail; it is worth 0.
- A sample the rover didn't weigh is "N/A" and gets 0. The difference formula alone would give points for a
  reading of 0 next to a light sample.
- `O/SCI-240` is the sum of two such differences, one for the regolith and one for the rock.
- The late-report rule speaks of 20% per hour or per 24 hours, "calculated proportionally". The sheet takes
  one percentage per team. There is no example to compare with.
- `O/SCI-460` was cancelled in the last edition.
- Everything else is a mark up to a maximum, a yes/no, a count, or a penalty per occurrence: types that
  exist.

### Import and stored data

- `CompetitionItem` has four types; `parseCompetition` reads them and is also what checks every edit
  (`libs/data-access/src/lib/competition.ts`, `competition-edit.ts` `applyEdit`).
- `readSheet` refuses a file that lacks any column of the template. New columns would therefore refuse each
  file made from an earlier download, among them the e2e fixture that LibreOffice saved.
- `firestore.rules` checks that `items` and `rules` are a list and a map, not what is in them, so new item
  fields need no rule.

### Scoring library

- `scoreTask` calculates each item from its own entry. A difference needs another item's *entry*, and a
  percentage needs the *points* of all scored items (`libs/data-access/src/lib/scoring.ts`).
- A score stores its own rules (`ScoringItem`), so new fields must be part of it, and of `sameItem` and
  `sameScoring`, or a changed band wouldn't ask the head judge.
- Scores stored before this change lack the new fields. Comparing must treat missing and null alike.

### Screens

- `score-item.html` switches on the item type; its last branch is the stepper, which is wrong for grams.
- `edit-fields.ts` shows an item's columns by type (`ITEM_TYPE_COLUMNS`).

## Historical context

- `context/changes/probing-run-scoring/plan.md`, "What We're NOT Doing": bands by weight, length or distance
  were left to S-04 and S-05.

## Open questions

- None block. The 2027 rulebook may change the numbers; they are data in the import file, not code.
