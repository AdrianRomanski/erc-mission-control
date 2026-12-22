<!-- PLAN-REVIEW-REPORT -->

PLAN REVIEW: Competition Editing (deep mode, 2026-12-22)

**Overall: REVISE.** 0 critical, 4 warnings, 4 observations. The architecture holds: the rules design, the revision guard and the reuse of the parser all work. The fixes are text edits to the plan. Two of them (F1, F2) are gaps in the score contract that S-02 would inherit.

| Dimension             | Verdict                      |
| --------------------- | ---------------------------- |
| End-State Alignment   | PASS                         |
| Lean Execution        | PASS                         |
| Architectural Fitness | PASS                         |
| Blind Spots           | WARNING (F1, F2, F5, F6, F8) |
| Plan Completeness     | WARNING (F3, F4, F7)         |

Grounding:

- The existing paths, symbols and parser line references I checked are right.
- The brief matches the plan.
- Progress format is valid: the phases, every criterion and the numbering match, and there are no stray checkboxes.
- There is no `docs/reference/contract-surfaces.md`, so that check was skipped.

## Warnings

### F1: The "one decision" contract misses unsynced scores and mislabels text-only changes

- **Impact / dimension:** HIGH / Blind Spots
- **Section:** Score contract for later slices, second S-02 bullet
- **Evidence:** the plan's own text.
  - (a) It asks only "when a change affects points **and the task has scores**", but also says the answer covers a score "that syncs later from an offline phone". The server can't see unsynced scores.
  - (b) "Text-only changes also raise the version, but don't ask", and "without an answer, scores stay as they are and are marked".
  - (c) It doesn't say how a score that is several versions behind is handled.
- **Failures:**
  - (a) The only score for a task is on an offline phone. The head judge changes 40 to 30 points and isn't asked. The score syncs with an old version and no decision exists.
  - (b) Fixing a typo in a description marks every score in the task as undecided.
  - (c) v2 is "recalculate" and v3 is "keep". A v1 score syncing after v3 keeps its v1 points, while the v1 scores already present were moved to v2.
- **Fix:** replace that bullet with:
  > "Once scoring is open, **every** points-affecting change asks once, whether or not the server has scores for the task, and says that unsynced scores are covered too. The answer is stored per task and new `rulesVersion`, in the same transaction. A text-only change stores 'no effect on points' for its version without asking, so nothing is marked. The answer also stores that version's scoring fields. A late score applies the answers in version order, from its own version up."
- S-09 itself needs no code for this, because no scores exist yet.

### F2: Changing a run's judges can orphan or reject a score, and the contract doesn't cover it

- **Impact / dimension:** MEDIUM / Blind Spots
- **Section:** Score contract; the "Run" row of the edit table
- **Evidence:**
  - The plan lets judges on a run be changed and only protects _deleting_ a run with a score.
  - `StoredSlot.judgeEmails` exists "so security rules can check an assignment (S-02)" (`libs/data-access/src/lib/schedule.ts`).
  - The S-02 plan, phase 3, allows writes "only for a run they're assigned to".
- **Failure:** Jo scores a run offline. The head judge replaces Jo with Tom, or corrects Jo's email. Jo's phone reconnects and the rules reject the write, because Jo is no longer in `judgeEmails`. That breaks the PRD guardrail "no lost scores". A score that already synced belongs to nobody on the run.
- **Fix:** add to the S-02 contract:
  > "Replacing a judge, or changing a judge's email, on a run must not lose their score. A stored score stays and is shown as from a former judge. A score that syncs after the change must still reach the jury, or be shown as not accepted and kept on the device. S-02 decides which, and adds a rules test for it."

### F3: Changing an item's type can leave values in hidden fields and block the save

- **Impact / dimension:** LOW / Plan Completeness
- **Section:** Phase 1 §2 (`applyEdit`) and Phase 3 §2 ("An item shows only its type's columns")
- **Evidence:** the parser rejects filled cells that the type doesn't use (`Row.unused`, called from `readItem` in `competition.ts`). I changed the sample's `O/PRB-110` from penalty to manual and kept `warnAt`. The result was `Warn at count must be empty for type "manual"`.
- **Failure:** the head judge changes the type and gets a problem about a field that isn't on screen, with no way to clear it.
- **Fix:** add to the `applyEdit` contract:
  > "For an item, cells of columns not in `ITEM_TYPE_COLUMNS[type]` are cleared before parsing. Unit test: penalty with `warnAt` → manual."

### F4: "A judge name changed in one run" is ambiguous when the email changes too

- **Impact / dimension:** LOW / Plan Completeness
- **Section:** Phase 1 §2
- **Evidence:** the plan propagates a changed name to all of the judge's runs and keeps a changed email local. It doesn't say what happens when both change, which is the normal way to replace a judge.
- **Failure:** the head judge replaces Jo with Gina and types "Gina Gogle". Read literally, that renames Gina in all their runs and on every judge's screen, silently. The parser would otherwise catch it; I got `Judge gina.google@example.test is "Gina Google" in an earlier row and "Gina Gogle" here`.
- **Fix:** replace the bullet with:
  > "Judges are matched by email, not by position. A name is changed in all of a judge's runs only when that email was already in the edited run. For an email new to the run, a different name used elsewhere is a problem that states the known name, without spreadsheet wording. Tests: rename, replace with a typo, swap judge 1 and judge 2."

## Observations

### F5: An import during a save gives the wrong error

- **Impact / dimension:** LOW / Blind Spots
- **Section:** Phase 2 §3, step 5
- **Evidence:** the transaction is described as checking only `revision`. An import leaves the old edition's `revision` unchanged and moves `config/currentEdition`.
- **Failure:** another device imports between steps 1 and 5. The rules correctly refuse the commit, but the user sees a generic permission error instead of `editionChanged`. No data is damaged.
- **Fix:** in step 5, say: "The transaction reads `config/currentEdition` and the edition. Another current edition returns `editionChanged`; a moved `revision` restarts from step 1." Add a gateway unit test.

### F6: Large edits are proven only on the emulator

- **Impact / dimension:** LOW / Blind Spots
- **Section:** Phase 2 §2 and the Phase 4 rollout
- **Evidence:**
  - Firestore allows 20 `get`/`exists`/`getAfter` calls per batch or transaction. The docs say only that calls "**may** be cached, and cached calls do not count" ([rules conditions](https://firebase.google.com/docs/firestore/security/rules-conditions)). The [quotas page](https://firebase.google.com/docs/firestore/quotas) also sets 1,000 expressions per request.
  - The emulator enforces the 20 limit: 21 different documents failed. It caches repeats: 490 writes checking the same document passed.
  - Production has never run a large batch. `deploy-plan.md` says no competition has been imported yet.
- **Failure:** if production counts differently, renaming a task with many runs is refused as "permission denied" during the event.
- **Fix:** add to the rollout: "After the first import, rename a task that has many runs, check that it saves, and rename it back." The planned `MAX_DOCUMENTS` rules test should write runs plus the `revision`, not only teams.

### F7: The save steps don't say what a clash on "add" returns

- **Impact / dimension:** LOW / Plan Completeness
- **Section:** Phase 2 §3, steps 2–4
- **Evidence:** step 3 compares the row with `openedCells`, but an added row has none.
- **Failure:** two devices add team `T05` with different names. One implementation returns `conflict` with "Load the latest version". Another returns the parser's "Team ID "T05" is used twice". Only the second tells the user what to do, which is to pick another ID.
- **Fix:** add: "Step 3 applies to `change` and `remove`. For `add`, an existing ID with other values goes to step 4 and is reported as already used. A row deleted meanwhile is a `conflict` that says it was deleted."

### F8: Two small round-trip and test details

- **Impact / dimension:** LOW / Blind Spots
- **Sections:** Phase 1 §2, Phase 3 §2 and Phase 3 criterion 3.3
- **Line breaks:** the parser keeps line breaks inside names and titles, but a single-line text input removes them. Correcting a team's origin could therefore turn "Rover⏎Team" into "RoverTeam". The real import file has none in team names, origins or titles, so this is unlikely.
  - **Fix:** "A field the user didn't change is submitted with its opened cell value."
- **Baseline:** the new home link changes `home-head-judge.png`, taken in `competition-import.spec.ts:132`. Criterion 3.3 fails until that baseline is updated, and Phase 3 doesn't list it.
  - **Fix:** name it as an expected change in Phase 3 §3.

## Verified

I ran throwaway experiments in the scratchpad and removed them. The repo is untouched.

- **Rules design:** I wrote the plan's `editsEdition()` and `rulesVersion` rules and ran them on the emulator.
  - Allowed: 489 run updates plus `revision`; a task rename plus 489 runs; team create and delete; a task with 100 items of 5,000 characters; an edition with no `revision` and a task with no `rulesVersion`.
  - Denied: a missing revision, a skipped revision, and items changed without a new version.
- **Round trip:** competition → rows → parser gave the identical competition for the owner's real import file (which has no runs). It also did for an extended sample with runs, decimals, multi-line text and an ambiguous autumn DST time. The only difference was a start time that doesn't exist (02:30 on the spring DST day). That is harmless, because the instant is the same and stored ids are passed in.
- **Parser claims:** removing a rule that another item requires is reported, and one judge must have one name. By reading: runs of an unknown team and a task without items are reported too.
- **Unsaved-form guard:** Angular runs `canDeactivate` when only `:section` changes, so switching sections is covered.
- **Judges' screens:** `schedule-gateway.ts` listens live and needs no change.
- **Rollback:** by reading, the older app ignores the new fields.
- **Existing rules suite:** passes, but from the Nx cache; I did not force a fresh run.

## Not verified

- Production Firestore's caching and expression counting (F6).
- The plan's task create/delete, past-edition, role and changed `taskId`/`teamId` cases. I did not run these; the plan's own tests cover them.
- The full e2e and CI gate.
- Visual design, tokens and accessibility, left to the UI reviewer.

## Outcome

All findings were taken into `plan.md` on 2026-12-22, before implementation.
