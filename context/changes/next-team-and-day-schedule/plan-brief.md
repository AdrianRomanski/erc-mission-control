# Next team and day schedule — Plan Brief

> Full plan: `context/changes/next-team-and-day-schedule/plan.md`

## What & Why

Roadmap S-07 (issue #6, FR-005, FR-006). Judges need to know which team they judge next and
when, and who else is judging each run, without a printed schedule. Schedules slip on site, so
the countdown must follow live data.

## Starting Point

The core slice is on PR #9 (commit `6d44195`): a role-scoped `schedule` collection read live,
a next-team card with countdown and a day list on home, rules tests, a seed tool and an
emulator e2e. An audit found four gaps: an "Offline" note that flashes on every open, a
countdown up to 15 s stale after a slip, no screenshot baseline for home, and no production
rollout.

## Desired End State

Online judges never see a false offline message; the countdown is exact the moment a run
slips; the visual gate protects the home layout; the owner has a runbook to put S-07 live.

## Key Decisions Made

| Decision                 | Choice                                         | Why (1 sentence)                                                                 |
| ------------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Data shape               | One denormalised doc per run, judges by email  | One query per screen; the seed and the S-08 import both key judges by email.     |
| Who reads                | Every role holder reads every run              | FR-006 asks for the full day with pairings; schedules are not scores.            |
| "Next team"              | Earliest own run that hasn't ended             | A run in progress stays visible while it is being scored; works across tasks.    |
| Offline note             | Only after ~3 s unconfirmed by the server      | Removes the flash; `navigator.onLine` misses dead venue Wi-Fi.                   |
| Countdown freshness      | Refresh the clock on every snapshot            | A slip shows the exact minutes at once.                                          |
| Screenshot gate          | Frozen clock, fixed past date, Europe/Warsaw   | Stable times without masking the countdown; a past time keeps Auth tokens valid. |
| Production rollout       | Runbook only; the owner deploys and seeds      | Repo rule: production changes need explicit owner approval.                      |

## Scope

**In scope:** finishing the slice's UX gaps, home visual baseline, rollout runbook.

**Out of scope:** production deploy by the agent, data model or rules changes, shared `ui/`
components, PRD Open Question 1.

## Architecture / Approach

`ScheduleGateway` (`onSnapshot` on one local day) → `TodaySchedule` (signals: load state, next
slot, rows) ← `Clock` (15 s tick, visibility, now also refreshed per snapshot). Rules gate reads
on the `role` claim. `tools/seed-schedule` writes days through the Admin SDK until S-08.

## Phases at a Glance

| Phase                                | What it delivers                               | Key risk                                           |
| ------------------------------------ | ---------------------------------------------- | -------------------------------------------------- |
| 1. Core slice (done)                 | The feature, rules, seed, tests                | —                                                  |
| 2. Offline note + countdown freshness | No false offline flash; exact countdown       | Timer cleanup in the component's effects           |
| 3. Home screenshot gate              | Stable home baselines per project              | A frozen clock interfering with Auth or Firestore  |
| 4. Rollout runbook                   | Owner-run deploy and seed steps                | Seeding production before real data exists (S-08)  |

**Prerequisites:** PR #9 branch; Java 21+ for emulators.
**Estimated effort:** one session for phases 2–4.

## Open Risks & Assumptions

- Judges' devices run in the venue's timezone; the "day" is the device's local day.
- Production schedule data stays hand-seeded until S-08.

## Success Criteria (Summary)

- A judge opens the app and sees their next team with correct minutes, and the whole day with
  pairings.
- A slipped run shows the new countdown without a reload; a real outage is announced, a normal
  open is not.
