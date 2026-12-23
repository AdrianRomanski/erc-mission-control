# Competition Editing Implementation Plan

## Overview

Roadmap S-09 (issue #8, FR-002): the head judge corrects teams, tasks, scored items, rules and the
schedule of the current edition in the app. Every edit passes the same checks as an import, and a
rule change can never silently change a score.

## Current State Analysis

- An import writes `editions/{id}` with `teams`, `tasks` (items inside the task document) and
  `schedule` in one transaction. Rules allow no update or delete there (`firestore.rules:32-59`).
- Runs carry copies of the team's and task's names, so one correction can touch many documents.
- All validation is in the pure `parseCompetition(sheets)`; it reads rows of cells, not objects.
- No scores exist in code or Firestore. S-02 plans `editions/{id}/scores`.

## Desired End State

From home, the head judge opens "Edit competition", picks Teams, Tasks and rules, or Schedule,
corrects a row in place and saves. Judges' open screens follow without a reload. Invalid, outdated
and offline saves change nothing and keep what was typed. Verified by rules tests and an emulator
e2e.

### Key Discoveries:

- `parseCompetition` derives a run's id from its start (`libs/data-access/src/lib/competition.ts:641`),
  so moving a run would change its id unless the stored id is passed in.
- Deleting a team that has runs, breaking a "Requires" link and removing a task's last item are
  already parser problems (`competition.ts:525,628,633`).
- One judge must have one name in the whole schedule (`competition.ts:693`), so correcting a judge and
  replacing the judge of one run are two different edits.
- The parser refuses filled cells an item's type doesn't use (`Row.unused`).
- `schedule-gateway.ts` already listens to single runs, so judges' screens need no change.
- Two e2e files that replace the current edition can't share a Playwright project: files in a
  project run in parallel (`playwright.config.mts`).

## Decisions

- **Rule changes and scores (owner, 2026-12-22):** the head judge decides once per rule change, and
  the decision applies to all affected scores. No score changes without that decision.
- **What can be edited:** see the table. IDs are fixed after creation, because runs, "Requires" and
  later scores refer to them. To fix a wrong ID, delete the row and add it again.

| Row   | Change                                       | Add                                 | Delete                                          |
| ----- | -------------------------------------------- | ----------------------------------- | ----------------------------------------------- |
| Team  | Name, origin                                 | Yes                                 | Only without runs                               |
| Task  | Name, time deductions                        | No, import again                    | No                                              |
| Item  | Everything except the rule ID                | At the end of the task              | Not the last one, not one another item requires |
| Run   | Date, times, judges; team and task are fixed | Yes                                 | Yes                                             |
| Judge | Name and email, in all their runs at once    | By choosing "Someone else" on a run | By replacing them on their runs                 |

- **Run identity:** a stored run keeps its document id when it moves. A run added in the app gets a
  random id, so it can't take the id of a run that was moved or deleted. Another team or task is
  another run: delete and add, or swap the times.
- **Write path:** a guarded browser transaction, as in the import. A Cloud Function would add a
  deploy and protect nothing more: the head judge may change everything.
- **Concurrent edits:** the edition gets a `revision` that every edit raises by one.
- **Audit:** no change history here. The PRD asks for it on approved scores only (FR-018, S-12).

## Score contract for later slices

What this slice does now: a task gets `rulesVersion` (missing means 1). Rules force it up by one
whenever `items` or `timeDeductions` change, and forbid raising it otherwise. An edit writes nothing
to scores, and scores stay closed to everyone until S-02 opens them.

What the later slices must do:

- **S-02:** a score stores `rulesVersion`, the raw measurements, the scoring fields it used (type,
  points, max count, requires, time deductions) and its points. Screens show the stored points and
  never recalculate them from the live task.
- **S-02, before scoring ships:** every change that affects points asks once: keep all scores, or
  recalculate all. It asks even when the server has no score yet, and says that scores still waiting on
  a phone are covered too. The answer is stored per task and new `rulesVersion`, with that version's
  scoring fields, in the same transaction as the change. A text-only change stores "no effect on
  points" without asking. A late score applies the answers in version order, from its own version up.
- **S-02:** replacing a judge on a run, or changing a judge's email, must not lose their score. A stored
  score stays, shown as from a former judge. A score that syncs after the change must still reach the
  jury, or be shown as not accepted and kept on the device. S-02 decides which and tests the rule.
- **S-02:** deleting a run that has a score must be refused. Rules can't query for scores, so this
  needs a marker on the run or a known score path. Two judges score each run (S-03), so the run id
  alone can't be the score's document id.
- **S-11, S-12:** recalculating an approved score is a change to an approved score: it records who,
  when and why, and notifies the task main judge.

## What We're NOT Doing

- Scores, recalculation or a decision dialog: there is nothing to decide about yet.
- Adding or deleting tasks, reordering items, or renaming an edition.
- Editing past editions, undo, change history, bulk edits, or exporting back to Excel.
- Warning about a judge or team booked twice at the same time; the import doesn't either.
- Queuing edits made offline. No Cloud Function and no production deploy.

## Implementation Approach

Turn the stored competition back into template rows, change one row, and run the import's parser on
the result. The parser stays the only place with validation, and the edit form is built from the same
`TEMPLATE` columns. Order: pure logic, then storage and rules, then the view, then reviews.

## Critical Implementation Details

- **State sequencing:** the web SDK can't run queries inside a transaction. A save therefore reads
  the edition fresh from the server, validates the edit against it, and commits only if `revision` is
  still the one it read.
- **Debug & observability:** compare rows or parsed objects, never raw Firestore maps; their key
  order isn't guaranteed.

## Phase 1: Edits on the import's parser

### Overview

Pure functions that apply one edit and return a valid competition or the problems.

### Changes Required:

#### 1. Parser hooks

**File**: `libs/data-access/src/lib/competition.ts`

**Intent**: Let runs keep their stored ids, and share which columns belong to which item type.

**Contract**: `parseCompetition(sheets, runIds: readonly string[] = [])`; `runIds[i]` is the id of
Schedule data row `i`, and the derived id is used when it's missing. The duplicate check stays on
date, start, task and team. `ImportProblem` gets an optional `column` key, set wherever the parser
knows it, so a form can mark the field. Export `SheetKey` and `ITEM_TYPE_COLUMNS` (perUnit: maxCount, requires;
yesNo: requires; penalty: maxCount, warnAt; manual: none), and use the latter in `readItem`. Update
the comment on `CompetitionRun.id`. Imports behave as before.

#### 2. Edits

**File**: `libs/data-access/src/lib/competition-edit.ts`, `competition-edit.spec.ts`, `index.ts`

**Intent**: Rows from a competition, one edit applied, and what has to be written.

**Contract**:

- `competitionSheets(competition) → { sheets, runIds }`: the inverse of the parser, times in venue
  time.
- `applyEdit(competition, edit)`, where `edit` is an `add`, `change` or `remove` of one row in one
  sheet, or a `change` of one judge. It returns `{ ok: true, competition }` or
  `{ ok: false, problems: { message, column, where }[] }`; `where` names another row when the problem
  isn't in the edited one.
- Editing a judge changes their email and name in all their runs. An email another judge has is refused.
- Editing a run never renames anyone: a known email with another name is a problem that states the known
  name.
- For an item, cells of columns not in `ITEM_TYPE_COLUMNS[type]` are cleared before parsing.
- Problems an editor can reach don't mention sheets, rows or a file: deleting a team with runs, a task's
  last item or a required item, a team or task that is gone, too many documents.
- `competitionChanges(before, after)`: teams, tasks and runs to write or delete, including runs whose
  copied names changed, and whether a task's rules changed.

#### 3. Stored shape

**File**: `libs/data-access/src/lib/stored-competition.ts`, its spec,
`apps/erc-mission-control/src/app/competition/competition-gateway.ts`

**Intent**: One place that converts a run to a stored slot and back, for import, edits and e2e data.

**Contract**: `toStoredSlot(run, toTimestamp)` and `fromStored(...) → Competition`. It throws on a
malformed document: a skipped one would look deleted. The import uses `toStoredSlot`.

### Success Criteria:

#### Automated Verification:

- Library tests pass, including sample → rows → parser giving the same competition: `npx nx test data-access`
- Import unit tests still pass: `npx nx test erc-mission-control`

---

## Phase 2: Editing in Firestore

### Overview

Open the current edition for guarded edits, and save one edit in one transaction.

### Changes Required:

#### 1. Rules

**File**: `firestore.rules`, `firestore.e2e.rules`

**Intent**: Only the head judge edits, only the current edition, and never without a new revision.

**Contract**: `editsEdition()` holds when the user is head judge, `config/currentEdition` points at
this edition, and `getAfter(edition).revision` is the old one (missing means 0) plus one.

- Edition: update may change `revision` only, by exactly one. Delete stays denied.
- Teams: create, update and delete with `editsEdition()`.
- Schedule: the same, and an update can't change `taskId` or `teamId`.
- Tasks: update with `editsEdition()` and the `rulesVersion` rule above. No create or delete.

#### 2. Rules tests

**File**: `apps/firestore-rules-tests/src/competition.spec.ts`

**Intent**: Prove each guard. The current fixture's `past` edition is also the current one, so add a
separate current edition.

**Contract**: Cases: each role; past edition; missing, repeated and skipped revision; other edition
fields; changed `taskId` or `teamId`; items changed without a new `rulesVersion`, and the reverse;
task create and delete; an edit touching `MAX_DOCUMENTS` documents; an import after edits; and
create, update and delete in `editions/{id}/scores`, denied for every role.

Rules can't check that a deleted team has no runs, that "Requires" is valid, or that a deleted run
has no score: they can't query or loop. The parser and `revision` cover the first two.

#### 3. Gateway

**File**: `apps/erc-mission-control/src/app/competition/competition-edit-gateway.ts` and its spec

**Intent**: Load the current edition from the server and save one edit.

**Contract**: `load() → { editionId, name, revision, competition } | null` reads the edition before
and after its content, and starts again if `revision` moved. `null` means there is no edition, or one
without tasks (seeded). `save(editionId, edit, openedCells)`:

1. Loads fresh. If another edition is current: `editionChanged`.
2. If applying the edit changes nothing, or the deleted row is gone, it is `saved`: a retry after a lost
   answer.
3. For `change` and `remove`: if the row differs from `openedCells`, or was deleted, it is a `conflict`
   with the stored cells. Edits to other rows don't conflict. For `add`, an ID that exists is a problem.
4. Runs `applyEdit`. Problems are returned and nothing is written.
5. Commits only the changed fields and documents, `revision` and any `rulesVersion` in one transaction,
   which reads `config/currentEdition` and the edition. Another current edition is `editionChanged`; a
   moved `revision` starts again from step 1, at most 3 times.

A failure says whether the change may have been stored: only one during the commit, without a definite
answer from the server, can have been.

The id of an added run is created when the form opens, so a retry can't add it twice.

### Success Criteria:

#### Automated Verification:

- Rules tests pass, including the e2e copy check: `npx nx test firestore-rules-tests`
- App unit tests pass: `npx nx test erc-mission-control`
- Seed tests still pass: `npx nx test seed-schedule`

---

## Phase 3: Edit view

### Overview

One page with three sections and one form that works for every kind of row.

### Changes Required:

#### 1. Shared field and controls

**File**: `apps/erc-mission-control/src/app/ui/field.ts`, `field.scss`, `field.spec.ts`,
`src/styles.scss`, `login/`, `competition/import-preview.*`

**Intent**: The import's UI audit deferred a shared field to its third user, which is this form. Also
`ui/section-link.ts` for the page's three sections.

**Contract**: `div[appField]` lays out a label, control, muted help and a danger-coloured error, with
ids for `aria-describedby`. Login and the import preview use it
without a visual change. The base styles for text inputs also cover `select` and `textarea`, from
existing tokens; no new token. `a[appSectionLink]` marks the current section with `aria-current`, bold
text and an underline, not by colour alone.

#### 2. Page and form

**File**: `apps/erc-mission-control/src/app/competition/competition-edit.{ts,html,scss,spec.ts}`,
`edit-form.{ts,html,scss,spec.ts}`, `edit-fields.ts`

**Intent**: Lists to find a row, and the form in place of the row being edited.

**Contract**:

- Teams has a "Find a team" filter. Tasks and rules has a task select, then the task and its items.
  Schedule has a day select (today at the venue, else the next day with runs, else the last) and a task
  select, then the runs by start and the judges. "Add" sits above its list. No runs, no matching team
  and nothing imported each say so.
- `EditForm` is built from `TEMPLATE[sheet].columns`, with its own labels and help where the template's
  mention sheets. IDs, and a run's team and task, are plain text once stored; when adding a run they are
  selects by name. "Requires" is a select of the task's other rules. An item shows only its type's
  columns; hidden values come back when the type is switched back.
- Judges of a run are selects of the known judges, plus "Someone else…", which asks for email and name.
- Dates and times are text inputs in the template's format. Native time inputs may show AM/PM. Points
  is a text input without `inputmode`: the iOS number pad has no minus. Description is a textarea.
- One form is open at a time, in place of its row. The page moves the focus: to the first field on
  opening, to the row's button after closing or saving, to the list's heading after a delete.
- Problems are checked on the loaded data first, without the network. They are shown next to their
  field, and the first is focused; an alert above Save lists the rest.
- A permanent status line names what was saved or deleted. Loading and saving say "Waiting for a
  connection…" after 3 s.
- Delete is a quiet button inside the form and asks through `CONFIRM`, naming the row and the effect;
  when it isn't allowed, the form says why.
- Every way of leaving a changed form asks first: Cancel, another row, a filter, the route
  (`canDeactivate`), and a reload (`beforeunload`).
- The page says that judges see changes at once, and that times are venue time. Every failure keeps the
  typed values. "Nothing was saved" is said only when it is certain; otherwise the save "couldn't be
  confirmed", and closing the form loads the list again.
- A conflict lists what changed. "Load the latest version" keeps the fields the user touched and shows
  the stored value beside them. A deleted row and another current edition have their own messages.

#### 3. Route and home

**File**: `apps/erc-mission-control/src/app/app.routes.ts`, `app.config.ts`, `home/`

**Intent**: Reach the page from home, head judge only.

**Contract**: `/competition/edit/:section` (`teams`, `tasks`, `schedule`); `/competition/edit`
redirects to `teams`. Guards: `signedInAsHeadJudge`, plus `canDeactivate` for a changed form. The
section is an input (`withComponentInputBinding()`); an unknown section redirects to `teams`. Home gets "Edit competition"
next to the import and no longer says that editing will appear, so its two `home-head-judge` pictures
change.

#### 4. States and e2e

**File**: `apps/erc-mission-control/src/app/kitchen-sink/edit-state.ts`, `kitchen-sink.html`,
`apps/erc-mission-control-offline-e2e/src/competition-edit.spec.ts`, `schedule-fixture.ts`,
`playwright.config.mts`

**Intent**: Every state on one page, and the whole path in a browser.

**Contract**: Kitchen sink, with a fake gateway: loading, load failed, nothing imported, each section, no
runs, no matching team; forms to change and to add, with problems, saving, save failed, unconfirmed,
conflict, row deleted, edition changed; also select, textarea, field and section link rows. New
Playwright projects `edit-chromium` and `edit-mobile-webkit` run one after the other, after the
import projects. The e2e covers:

- A run moved by the head judge moves on a judge's open screen; its document id stays the same.
- A renamed team changes in its runs. A changed rule raises `rulesVersion`.
- Deleting a team with runs is refused.
- Two pages editing the same row get a conflict. Different rows both save.
- A save without a connection stores nothing and works on retry.
- A judge can't open the page.
- Screenshots of the three sections and an open form. The page is at most 40rem wide, so a tablet
  shows the same layout as the desktop picture.

### Success Criteria:

#### Automated Verification:

- App unit tests and lint pass: `npx nx run-many -t test lint -p erc-mission-control`
- Production build stays within budgets: `npx nx build erc-mission-control`
- Emulator e2e passes with login and import preview pictures unchanged: `npx nx e2e erc-mission-control-offline-e2e`

#### Manual Verification:

- Owner corrects a team, a rule and a run on a tablet or laptop

---

## Phase 4: Reviews and docs

### Overview

Review the change, and hand the score contract to the slices that need it.

### Changes Required:

#### 1. Code review and UI audit

**File**: `context/changes/competition-editing/reviews/`

**Intent**: Run the code review and the `/10x-ui` audit, fix what they find, and explain every changed
screenshot.

#### 2. Docs

**File**: `context/changes/probing-run-scoring/plan.md`, `context/foundation/roadmap.md`,
`context/foundation/prd.md`, `context/deployment/deploy-plan.md`, `AGENTS.md`

**Intent**: Add the score contract to the S-02 plan; record the owner's decision where the question
was open; add the rollout; note that edits go through `applyEdit` and raise `revision`.

**Contract**: The rollout deploys rules and app together. After the first import, rename a task with many
runs and rename it back: the size of one edit is proven only on the emulator. Rolling back restores both; edited data
stays readable by the older app.

### Success Criteria:

#### Automated Verification:

- Full CI gate passes: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- Owner reviews the new screenshots
- Owner runs the production rollout

---

## Testing Strategy

Edits are unit-tested as pure functions, including a move to a start that another run had before,
swapped times, a judge renamed in several runs, and "Requires" links. Rules run against the emulator,
and the e2e covers live updates, conflicts and lost connections in both engines.

## Performance Considerations

Opening the page and each save read the whole edition, at most about 490 documents. That is fine for
one head judge and makes every check run on current data.

## Migration Notes

None. A missing `revision` means 0 and a missing `rulesVersion` means 1, so editions imported before
this change can be edited.

## References

- Issue: https://github.com/AdrianRomanski/erc-mission-control/issues/8
- Extends: `context/changes/competition-import/plan.md`, and charge 5 of its `research.md`
- Scoring outline: `context/changes/probing-run-scoring/plan.md`
- Lesson applied: "Cached role is a UI hint, never authorization"

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Edits on the import's parser

#### Automated

- [x] 1.1 Library tests pass, including sample → rows → parser giving the same competition — 687026b
- [x] 1.2 Import unit tests still pass — 687026b

### Phase 2: Editing in Firestore

#### Automated

- [x] 2.1 Rules tests pass, including the e2e copy check — bf477e0
- [x] 2.2 App unit tests pass — bf477e0
- [x] 2.3 Seed tests still pass — bf477e0

### Phase 3: Edit view

#### Automated

- [x] 3.1 App unit tests and lint pass — 40ba3b6
- [x] 3.2 Production build stays within budgets — 40ba3b6
- [x] 3.3 Emulator e2e passes with login and import preview pictures unchanged — 40ba3b6

#### Manual

- [ ] 3.4 Owner corrects a team, a rule and a run on a tablet or laptop

### Phase 4: Reviews and docs

#### Automated

- [x] 4.1 Full CI gate passes — 92dd7e2

#### Manual

- [ ] 4.2 Owner reviews the new screenshots
- [ ] 4.3 Owner runs the production rollout
