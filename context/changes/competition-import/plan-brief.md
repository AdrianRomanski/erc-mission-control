# Competition Import — Plan Brief

> Full plan: `context/changes/competition-import/plan.md`

## What & Why

The head judge imports teams, tasks with rules, and the schedule from the app's own Excel template
(FR-001). Each import is a new edition, so past editions stay available.

## Starting Point

The schedule is a flat collection filled by a developer script. Teams, tasks and rules aren't stored.

## Desired End State

"Import competition" on the head judge's home: download template, choose file, fix listed problems or
check the preview, import. Judges then see the new schedule.

## Key Decisions Made

| Decision    | Choice                                                      | Why                                      |
| ----------- | ----------------------------------------------------------- | ---------------------------------------- |
| File format | One Excel workbook, four sheets                             | Owner's choice; the tool head judges use |
| Rule shape  | Per unit, yes/no, penalty, manual; time deductions per task | From the S-02 outline                    |
| Write path  | One browser transaction guarded by rules                    | All or nothing, no Function to deploy    |
| Editions    | `editions/{id}` + `config/currentEdition`                   | Past data is never touched               |

## Phases at a Glance

| Phase                      | What it delivers                | Key risk                   |
| -------------------------- | ------------------------------- | -------------------------- |
| 1. Contract, parser, Excel | Template and validation         | Excel date and time quirks |
| 2. Firestore               | Editions, rules, moved schedule | Breaking the S-07 view     |
| 3. View                    | Import page, states, e2e        | Unclear errors             |
| 4. Reviews                 | Code review, UI audit, runbook  | —                          |

## Open Risks & Assumptions

- S-04 and S-05 will add formula types, so the template will grow.
- The preview can't tell whether a judge has an account until S-10.
