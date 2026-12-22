# S-02 Probing run scoring (first, then issue #7 import)

**Goal:** an assigned judge opens a Probing run on a phone, enters counts and time, sees the points, explains each deduction and submits, even offline.

## Rules, read from the 09_PRB_Probing sheet

- `O/PRB-010` find probes: 0–3 × 40. `O/PRB-020` load probes: 0–3 × 20. `O/PRB-050` finish line: 20, only with 3 probes collected.
- `O/PRB-100` hardware modification and `O/PRB-110` observer contact: −20 each time. The sheet lists −20 as the maximum, but real rows go to −40, so I won't cap them.
- Time cuts the net sum: over 7:30 −10%, 12:30 −20%, 17:30 −30%, 22:30 −40%. The sheet ignores hours, so 1:05:00 gets no cut; the app will use total time.
- Rover mass counts in Additional Points, not Probing, so it stays in S-05. The RF penalty isn't in any Probing sum, so it's left out.

## Phases (branch `feat/probing-run-scoring`, from `main`)

0. **Protect the workbook:** done with `competition-import` (`context/private/` is gitignored).
1. **Formulas:** a pure shared library with four rule types: points per unit, yes/no, penalty per occurrence, time bands. Tests use score rows from the sheet, without names.
2. **Data and access:** `editions/{id}/scores`. `competition-import` already adds editions, tasks with their rule types, and the schedule with fixed run ids.
3. **Security rules:** a judge reads and writes only their own score, only for a run they're assigned to, and never once it's approved. Rules tests cover each case.
4. **Scoring screen:** opens from "Your next team". Shows rule ID, title and max points, with the description on tap, steppers, time entry, live total and an override per item.
5. **Offline safety:** every change saves as a draft. The screen shows "Saved on this device", "Sent to the jury" or "Not accepted". A service worker (new dependency `@angular/service-worker`) lets the app open with no network.
6. **Checks:** kitchen-sink states, screenshots, offline e2e on both phone engines, code review, `/10x-ui` review and the full CI gate. No production deploy.

## Score contract from competition editing (S-09, 2026-12-22)

The head judge can now correct rules, runs and judges mid-event. A task carries `rulesVersion` (missing
means 1), which the security rules raise by one whenever its `items` or `timeDeductions` change.
Owner's decision: one decision per rule change, for all affected scores.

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

## Then issue #7

- One Excel workbook with sheets for teams, tasks, items and schedule. Its items sheet uses the four rule types above, and each import creates a new edition.

## Confirmed by the owner (2026-12-22)

- "3 probes collected" for the finish line means loaded into the container.
- A third observer contact shows a warning; the task main judge decides.
- Feedback is required for every item below its maximum and every penalty, but not for the time cut.
- A judge can edit after submitting, until the task main judge approves.
