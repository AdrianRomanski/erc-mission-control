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

## Then issue #7

- One Excel workbook with sheets for teams, tasks, items and schedule. Its items sheet uses the four rule types above, and each import creates a new edition.

## Confirmed by the owner (2026-12-22)

- "3 probes collected" for the finish line means loaded into the container.
- A third observer contact shows a warning; the task main judge decides.
- Feedback is required for every item below its maximum and every penalty, but not for the time cut.
- A judge can edit after submitting, until the task main judge approves.
