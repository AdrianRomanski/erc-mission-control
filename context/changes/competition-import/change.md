---
change_id: competition-import
title: Import a competition edition from an Excel template
status: implementing
created: 2026-12-22
updated: 2026-12-22
archived_at: null
---

## Notes

Roadmap S-08 · GitHub issue #7 · PRD FR-001, NFR "past editions stay available".

## Decisions

- **Format (owner):** one Excel workbook with four sheets: Teams, Tasks, Items, Schedule.
- **Rule shape (owner):** taken from the S-02 outline (`context/changes/probing-run-scoring/plan.md`):
  points per unit, yes/no, penalty per occurrence, and time deductions per task. A fourth item type,
  `manual`, lets the other tasks be imported before S-04/S-05 define their formulas.
- **Excel code:** `fflate` (zip, no dependencies) plus a small reader and writer of our own. The
  columns are fixed, so a general spreadsheet library isn't needed.
- **Editions:** `editions/{id}` with `teams`, `tasks` and `schedule` below it, and
  `config/currentEdition` pointing at the live one. The S-07 schedule moves under the edition.
- **No Cloud Function:** the head judge writes from the browser in one Firestore transaction, guarded
  by rules on the `role` claim. A transaction is all or nothing and needs a connection, so a
  half-imported or queued-offline edition can't exist.
- **Never overwritten:** rules allow teams, tasks and runs only in the same transaction that creates
  their edition. S-09 will open editing.
- **Times:** the schedule sheet is in venue time (`Europe/Warsaw`), whatever the laptop's time zone.
