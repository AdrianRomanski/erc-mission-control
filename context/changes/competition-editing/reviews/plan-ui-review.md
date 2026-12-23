# UI/UX design review: competition-editing, Phase 3 (before build)

**Verdict: REVISE.** The structure is right: one page, one form generated from TEMPLATE, edit in place, existing tokens, 40rem page. Fix 1 changes Phases 1 and 3. Fix 4 adds a field to Phase 1's problem type. Fixes 3 and 6 touch the gateway and `EditForm`. The rest are contract lines for Phase 3.

Nothing was rendered, and I edited no repo files. App paths are relative to `apps/erc-mission-control/src/app/`. `competition.ts` is `libs/data-access/src/lib/competition.ts`.

## 1. Findings

### CRITICAL

**F1. Replacing a judge in one run can silently rename a different judge everywhere.**

- **Where:** Phase 1 §2 ("A judge name changed in one run is changed in all their runs. A changed email affects that run only") and Phase 3 §2.
- **Effect:** To replace Jo with Tom, the head judge types Tom's name but forgets the email. The save succeeds and Jo is called "Tom" in every one of Jo's runs, on every phone.
  - Other slips: changing only the email to a known judge gives a spreadsheet-worded error. Typing a slightly different name for a known judge renames that judge everywhere.
  - The reverse case is slow: a mistyped email, which hides all of a judge's runs from them, must be fixed run by run.
- **Evidence:**
  - Free-text email and name columns: `competition.ts:215-218`.
  - "is X in an earlier row and Y here": `competition.ts:693`.
  - Runs match by sign-in email: `competition/import-preview.html:55-57`.
- **Fix:** Separate "who judges this run" from "correct this judge".
  - In the run form, Judge 1 and Judge 2 are selects of `competitionJudges()` shown as "Name (email)", plus "Someone else…", which reveals the email and name fields. Judge 2 also has "No second judge".
  - If "Someone else…" gets a known email with another name, show an error. Never rename from the run form.
  - Add a "Judges" list below the runs, with name and email. Saving there changes all of that judge's runs, and the form says so: "Changes all 12 of their runs."
  - In Phase 1, replace the propagation rule with a separate `judge` edit: old email → new email and name.

### WARNING

**F2. No success feedback, and focus has nowhere to go when the row disappears.**

- **Where:** Phase 3 §2 ("closing returns it to the row's button").
- **Effect:** After moving a run to another day, or deleting a row, it vanishes from the list with no message. The head judge can't tell a save from a loss. Keyboard focus is lost too.
- **Evidence:** The plan defines messages for failures only. The import confirms and moves focus (`competition/competition-import.ts:57-58`) and uses a permanent status line (`competition-import.html:44-48`).
- **Fix:** Add to the contract:
  - One permanent `role="status"` line per section, naming the row: "Saved: Rover Team Alpha, Probing, 2027-09-11 10:30–11:00."
  - The list shows the data just saved.
  - If the date changed, the day select switches to the new day. Focus then goes to the saved row's Edit button (also after an add).
  - After a delete, focus goes to the section heading.
  - Add a kitchen-sink row "saved".

**F3. "Nothing was saved" can be false.**

- **Where:** Phase 3 §2 ("Offline says nothing was saved") against Phase 2 §3 step 2 ("a retry after a lost answer").
- **Effect:** On bad Wi-Fi the head judge may be told nothing changed while judges' phones already show the change.
- **Evidence:** The import words the same case honestly: "couldn't be confirmed… it won't be imported twice" (`competition-import.ts:161`).
- **Fix:** Have the gateway distinguish two failures.
  - Failed before the commit started: "No connection. Nothing was saved; your changes are still here."
  - Failed during the commit: "The save couldn't be confirmed. Check your connection and save again; it won't be applied twice." Closing the form after this one reloads the list.
  - Give each a kitchen-sink row.

**F4. Errors aren't tied to fields.**

- **Where:** Phase 3 §1 (`div[appField]`: "label, control and hint") and §2 ("Problems are listed in one alert above Save").
- **Effect:** In an item form with up to eight fields and a long description, the head judge must match a sentence at the bottom to a field that isn't marked and may be off screen.
- **Evidence:**
  - The `/10x-ui` matrix requires "message next to the field/action".
  - Login and import already do this (`login/login.html:15-21`, `import-preview.html:81-89`), and the red `aria-invalid` border exists (`styles.scss`).
  - Problems carry only sheet, row and message (`competition.ts:95-100`), although `Row` knows the column key (`:280-341`).
- **Fix:**
  - Phase 1: add an optional `column` key to `ImportProblem` and to the edit problems, set wherever the parser knows it.
  - `div[appField]` lays out label, control, muted help and a danger-coloured error, with help and error ids in `aria-describedby`.
  - On a rejected save, mark the fields and focus the first one. The alert above Save keeps only problems without a column or about another row.

**F5. Simple mistakes need the network.**

- **Where:** Phase 2 §3 `save()` steps 1–4.
- **Effect:** An empty field is reported only after the whole edition is read again. Offline, the head judge sees a connection error instead of their mistake.
- **Evidence:** Validation is step 4, after a fresh load. `applyEdit` is pure, so it can run on the loaded data.
- **Fix:** On submit, the page first runs `applyEdit` on the competition it already loaded and shows problems at once. It calls `save()` only if that passes. The gateway's own check stays.

**F6. Changing an item's type can fail because of a field nobody can see.**

- **Where:** Phase 3 §2 ("An item shows only its type's columns").
- **Effect:** Changing "per unit" to "manual" gives "Max count must be empty for type "manual"" while Max count is hidden.
- **Evidence:** `row.unused(...)` at `competition.ts:335-341, 578, 588, 592, 602`.
- **Fix:** `EditForm` submits null for every column not shown, using `ITEM_TYPE_COLUMNS`. It keeps the hidden values in memory, so switching back restores them. Add a unit test for perUnit → manual → perUnit.

**F7. Spreadsheet wording leaks into the form.**

- **Where:** Phase 3 §2 ("built from TEMPLATE… labels, help"). Phase 1 rewords only the team-delete problem.
- **Effect:** A team select labelled "Team ID" with the help "A Team ID from the Teams sheet", and errors about "an earlier row" or "this file", send the head judge looking for a file that isn't there.
- **Evidence:** Help at `competition.ts:165, 189, 196, 203, 213-214`. Messages at `:461, :518, :628, :633, :693`.
- **Fix:** Add an optional `form?: { label?; help? }` to `TemplateColumn`, used only by `EditForm`.
  - Task and Team selects are labelled "Task" and "Team", without help.
  - Drop "Only for…" and "Required for…" help, because the form already filters by type.
  - Mark non-required fields "(optional)". Max count is required for per unit even though its column says `required: false`.
  - In `applyEdit`, reword every reachable message that mentions a sheet, row or file, with a test that none does.

**F8. Lists don't work at real size.**

- **Where:** Phase 3 §2 ("Teams is one list"; Schedule has only a day select).
- **Effect:** Finding one team means scrolling through a very long page on a tablet, mid-event.
- **Evidence:** The gitignored test import file has 124 teams, 12 tasks and 158 items, with up to 24 items in one task. At 44 px or more per row, the team list is over 5,000 px tall.
- **Fix:**
  - Teams gets a "Find a team" text input filtering by name, ID and origin, with a "No team matches" state.
  - Schedule gets a task select ("All tasks") beside the day select.
  - Runs sort by start and show time, team, task and judges, as in `schedule/today-schedule.html:63-85`.
  - The "Add" button sits above each list, not after it.
  - Use at least 30 teams in one e2e or kitchen-sink fixture.

**F9. The conflict state is a dead end for typed work.**

- **Where:** Phase 3 §2 ("Every failure keeps the typed values. A conflict offers 'Load the latest version'").
- **Effect:** The only offered way forward throws away what was typed, and the head judge never sees what the other person changed. Two cases have no described UI: the row was deleted meanwhile, and `editionChanged`.
- **Evidence:** Phase 2 §3 steps 1 and 3 return these results. Phase 3 §2 and §4 mention only "conflict".
- **Fix:**
  - The conflict alert lists each field that changed, with its stored value.
  - "Load the latest version" updates `openedCells` and the fields the user did not touch. Touched fields keep the typed value, with the hint "Now stored: 10:30". The next save then passes the check.
  - Row deleted: "This run was deleted meanwhile." with Close.
  - Edition changed: "Another competition was imported. Your change was not saved." with "Open the current competition".
  - Add a kitchen-sink row for each.

**F10. Unsaved changes are protected only when leaving the route.**

- **Where:** Phase 3 §2 and §3 (`canDeactivate`).
- **Effect:** Tapping Edit on another row, changing the day or task select, or reloading the tab can drop a half-typed rule description.
- **Evidence:** Day and task selects and opening another row aren't navigations. Section links are covered: Angular runs `canDeactivate` on a param change (`_router-chunk.mjs:2431-2444`), but it reuses the component, so an open form would survive the switch.
- **Fix:** One `closeForm()` that asks "Discard your changes to …?" when the form is changed.
  - Use it for Cancel, another row's Edit or Add, the task, day and filter controls, and `canDeactivate`.
  - If declined, the select goes back to its old value.
  - Add a `beforeunload` handler while the form is changed. A confirmed section change closes the form.

**F11. Section navigation and row buttons have no defined accessible pattern.**

- **Where:** Phase 3 §2–3.
- **Effect:** A screen reader hears "Edit" 124 times. The current section may be marked by colour alone or not at all.
- **Evidence:** `ui/` has only button, page and loader. The checklist requires control names and shared components.
- **Fix:**
  - Three router links in `<nav aria-label="Edit competition">`, not ARIA tabs. The current one has `aria-current="page"`, plus bold text and an underline bar from existing tokens. Links are at least `--control-min-height` tall.
  - Make it a shared `nav[appSectionNav]` in `ui/` with a kitchen-sink row.
  - Row buttons get accessible names: "Edit Rover Team Alpha", "Edit O/PRB-010 Find probes", "Edit 10:30 Rover Team Alpha, Probing".

**F12. Missing empty and slow states.**

- **Where:** Phase 3 §2 ("opening on today at the venue if it has runs") and §4.
- **Effect:** With no runs, the Schedule section would show an empty day select and a blank area. On weak Wi-Fi, "Loading" and "Saving" can sit for a long time with no explanation.
- **Evidence:**
  - The import allows zero runs (`import-preview.html:36-37`), and the test import file has none.
  - The day schedule changes its loading text after 3 s (`today-schedule.ts:27`).
  - The import e2e allows 45 s for an offline failure (`competition-import.spec.ts:83-85`).
- **Fix:**
  - No runs: hide the day select and show "No runs yet." with "Add a run".
  - Default day: today, else the next day with runs, else the last one.
  - Load failed: "The competition couldn't be loaded. Check your connection." with "Try again".
  - Nothing imported: a sentence and a link to the import.
  - After 3 s, loading and saving say "Waiting for a connection…". While saving, fields and buttons are disabled.

**F13. Kitchen-sink forms will steal focus and break an existing gate.**

- **Where:** Phase 3 §2 ("Opening moves the focus to its first field") with §4.
- **Effect:** The keyboard-focus screenshot fails, or gets a wrong baseline. Several forms on one page also share field ids, so labels point at the wrong input.
- **Evidence:** `apps/erc-mission-control-offline-e2e/src/visual.spec.ts:70-75` expects the first Tab to land on `ks-button-primary`.
- **Fix:**
  - The page moves the focus, in the Edit/Add click handler. `EditForm` never focuses on render.
  - Field ids get a per-instance prefix.
  - Kitchen-sink rows render `EditForm` directly for form states, and the whole page only for page states.

### OBSERVATION

**O1. Control types aren't specified** (Phase 3 §1–2). `TEMPLATE` marks Description as plain `text` (`competition.ts:168`), so a form built only from it gives a one-line input for up to 5,000 characters.

- **Fix:** Description is a `textarea` with 6 rows and vertical resize.
- Points is `type="text"` without `inputmode="decimal"`, because the iOS decimal keypad has no minus key and penalties are negative. `type="number"` also gets no base style (`styles.scss` covers text, email and password).
- Email fields use `type="email"`.

**O2. Delete has no place or wording** (Phase 3 §2). Button has no danger variant (`ui/button.ts:3`).

- **Fix:** Put Delete only inside the open form, `variant="quiet"`, apart from Save and Cancel.
- The confirm names the row and the effect: "Delete the 10:30 Probing run of Rover Team Alpha? Judges stop seeing it at once."
- When deleting isn't allowed, say why in the same place. No new variant is needed.

**O3. Home changes aren't fully listed** (Phase 3 §3). `home/home.html:37-41` says "Editing, … will appear here", which becomes false. The `home-head-judge` screenshots will change.

- **Fix:** Name both in the plan: remove "Editing" from the text, add one sentence about editing, and list the two baselines as intended changes.

**O4. Moving a run can double-book a judge or team without a hint.** The parser rejects only the same team, task and start (`competition.ts:640-644`).

- **Fix:** After the save, add a non-blocking note to the status line: "Jo Judge also has a run at 10:30." If that is out of scope, list it under "What We're NOT Doing".

## 2. State matrix

"Shared" means covered by an existing row or a base style. "Planned" means named in Phase 3 §4.

| Part                            | Default                                                             | Hover                       | Focus-visible                             | Disabled             | Error                                                                                                 | Empty                                                           | Loading                                              |
| ------------------------------- | ------------------------------------------------------------------- | --------------------------- | ----------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------- |
| Section nav                     | MISSING (F11)                                                       | MISSING; reuse primary-tint | Shared link style; add to row             | N/A: links           | N/A                                                                                                   | N/A                                                             | N/A                                                  |
| Teams list                      | Planned                                                             | N/A: rows aren't clickable  | Shared (button)                           | N/A                  | Planned (load failed)                                                                                 | N/A: an edition needs a team. **No filter match: MISSING** (F8) | Planned                                              |
| Tasks and items                 | Planned                                                             | N/A                         | Shared (button)                           | N/A                  | Planned (load failed)                                                                                 | N/A: tasks and items can't be empty                             | Planned                                              |
| Schedule list                   | Planned                                                             | N/A                         | Shared (button)                           | N/A                  | Planned (load failed)                                                                                 | **MISSING: no runs** (F12)                                      | Planned                                              |
| Judges list (new, F1)           | MISSING                                                             | N/A                         | Shared (button)                           | N/A                  | Same as page                                                                                          | N/A: hidden without runs                                        | Same as page                                         |
| Task and day selects            | Planned (select row)                                                | N/A: inputs have none today | Put in the shared input rule; show in row | **Unspecified: add** | N/A                                                                                                   | N/A: hidden without runs                                        | N/A                                                  |
| `select` base                   | Planned                                                             | N/A                         | As above                                  | **Unspecified: add** | **Unspecified: add `aria-invalid`**                                                                   | N/A                                                             | N/A                                                  |
| `textarea` base                 | Planned                                                             | N/A                         | As above                                  | **Unspecified: add** | **Unspecified: add `aria-invalid`**                                                                   | N/A                                                             | N/A                                                  |
| `div[appField]`                 | Planned                                                             | N/A                         | N/A: control's own                        | Via control          | **MISSING: help and error together** (F4)                                                             | N/A                                                             | N/A                                                  |
| Edit form                       | Planned only with problems. **Clean change and add forms: MISSING** | Shared (buttons)            | Shared                                    | Planned (saving)     | Planned: problems, offline, conflict. **MISSING: unconfirmed, row deleted, edition changed** (F3, F9) | Add form                                                        | Planned (saving). **MISSING: slow connection** (F12) |
| Save, Cancel, Delete, Add, Edit | Shared `ks-buttons`                                                 | Shared                      | Shared                                    | Shared               | Form alert                                                                                            | N/A                                                             | "Saving…" planned                                    |
| Page                            | Planned                                                             | N/A                         | N/A                                       | N/A                  | Planned (load failed)                                                                                 | Planned (nothing imported)                                      | Planned                                              |
| Result status line              | **MISSING: saved, deleted** (F2)                                    | N/A                         | N/A                                       | N/A                  | N/A                                                                                                   | Empty text                                                      | N/A                                                  |

**Entry points:** signed out and wrong role are covered by `signedInAsHeadJudge`. The plan doesn't say where an unknown section such as `/competition/edit/foo` goes; redirect it to `teams`. Dark mode is N/A (light theme only).

**What the plan already gets right:** no new tokens, 44 px controls, venue time as 24-hour text, a screenshot at desktop plus one mobile width, and the shared field extracted at its third use. 40rem fits a portrait tablet.

## 3. What I couldn't judge without a rendered view

- Visual hierarchy: whether the open form stands out from the list, and whether Save competes with Add, Edit and the nav.
- How `select` looks in WebKit and iPadOS with the base input styles, and whether its arrow survives.
- Whether the on-screen keyboard hides Save or the alert on a landscape tablet.
- Whether opening or closing a form in a long list makes the page jump.
- Whether login and import preview really stay pixel-identical after moving to `div[appField]`.
- How long an offline save takes to fail. I have only the 45 s allowance in the import e2e, not a measurement.
- Contrast in new combinations. The tokens involved already meet their targets in `ui-tokens.md`.

The full `/10x-ui` audit in Phase 4 should cover these.

## Outcome

All findings were taken into `plan.md` on 2026-12-22, before implementation. O4 (double booking) is listed under "What We're NOT Doing".
