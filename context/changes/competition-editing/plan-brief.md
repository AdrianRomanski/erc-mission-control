# Competition Editing — Plan Brief

> Full plan: `context/changes/competition-editing/plan.md`

## What & Why

The head judge corrects the imported teams, tasks, rules and schedule in the app (FR-002), because
something can be wrong in the file or change during the event. A rule change must never silently
change a score.

## Starting Point

An import creates an edition that nobody can change afterwards. All checks are in the import's
parser. No scores exist yet.

## Desired End State

"Edit competition" on the head judge's home opens Teams, Tasks and rules, and Schedule. A row is
corrected in place, and judges' screens follow at once. Invalid, outdated or offline saves change
nothing and keep what was typed.

## Key Decisions Made

| Decision            | Choice                                                                       | Why                                                        |
| ------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Rule change, scores | One decision per rule change, for all affected scores (owner, 2026-12-22)    | One clear answer, which also covers scores that sync later |
| Validation          | Stored data → template rows → one row changed → the import's parser          | One set of checks for import and edits                     |
| Identity            | IDs are fixed; a run keeps its id when it moves; a new run gets a random one | Scores will refer to them                                  |
| Judges              | Replacing a judge on a run and correcting a judge everywhere are two edits   | One must never cause the other by accident                 |
| Write path          | Guarded browser transaction                                                  | All or nothing, fails offline, no Function to deploy       |
| Concurrent edits    | A revision per edition; conflict only when the same row changed              | Two devices can work side by side without overwriting      |
| Scores, now         | A rules version per task, enforced by security rules                         | Later slices can tell which scores a change affects        |
| Past editions       | Read-only                                                                    | PRD: past results stay available                           |
| Change history      | None here                                                                    | The PRD asks for it on approved scores only                |

## Scope

**In scope:**

- Changing teams, tasks, items, rules and runs; adding and deleting teams, items and runs
- Security rules, kitchen-sink states, screenshots and e2e

**Out of scope:**

- Scores, recalculation and the decision dialog (S-02, S-11, S-12)
- Adding or deleting tasks, past editions, change history, offline edits

## Architecture / Approach

The page loads the current edition. A form built from the import template's columns edits one row. The
gateway reads the edition again, runs the import's parser on the changed rows, and commits only the
changed documents if nobody saved in between. Judges' listeners pick up the changed runs.

## Phases at a Glance

| Phase            | What it delivers                        | Key risk                                                |
| ---------------- | --------------------------------------- | ------------------------------------------------------- |
| 1. Edits, pure   | One edit checked by the import's parser | Rows that don't convert back exactly                    |
| 2. Firestore     | Security rules and a guarded save       | Opening more than intended                              |
| 3. View          | Page, form, states, e2e                 | Changed login and import pictures from the shared field |
| 4. Reviews, docs | Reviews, score contract handed to S-02  | The contract being missed by S-02                       |

**Prerequisites:** S-08 is merged and live since 2026-12-22 (`909b3a2`, recorded in PR #21). This change
needs its own rollout.
**Estimated effort:** four phases in one PR.

## Open Risks & Assumptions

- S-02 must add the one question about existing scores before scoring ships. Until then, a rule change
  leaves every score as it is.
- Security rules can't check links between documents. They rely on the app's checks and the revision.

## Success Criteria (Summary)

- The head judge corrects a team, a rule and a run without a new import.
- Judges see a moved run without a reload.
- No edit is lost, half-saved or silently overwritten.
