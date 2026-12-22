---
change_id: next-team-and-day-schedule
title: Next team and day schedule
status: implemented
created: 2026-12-22
updated: 2026-12-22
archived_at: null
---

## Notes

Roadmap S-07 · GitHub issue #6 · PRD FR-005, FR-006.

## Decisions

- **Data shape:** one `schedule/{slotId}` document per run, denormalised (`startsAt`, `endsAt`,
  `taskName`, `teamName`, `teamOrigin`, `judges: [{email, name}]`), so a judge's screen needs a
  single query. Contract in `libs/data-access/src/lib/schedule.ts`. Judges are matched by
  lowercase email: the seed and the future import (S-08) both key judges by email, and email is
  already the personal data the PRD allows.
- **Query:** a range on `startsAt` over the device's local day, ordered by `startsAt`. One field,
  so no composite index.
- **Rules:** every role-holding jury member reads every slot (the full day with pairings is
  FR-006; schedules are not scores). No client writes; slots come from the Admin SDK.
  Authorised on the `role` claim only (lessons.md, "Cached role is a UI hint").
- **"Next team":** the earliest of the judge's own runs that has not ended. A run in progress
  stays next until its end ("In progress, until HH:mm"). Works across tasks, so Open Question 1
  (one task or several) doesn't block.
- **Live:** an `onSnapshot` listener (slipped runs update at once) plus a `Clock` signal that
  ticks every 15 s and on page visibility. The listener only re-subscribes when the local day
  changes. Countdown minutes round up; with the 15 s tick it can read one minute high for up to
  15 s after a change.
- **Offline:** a cached snapshot is shown with an "Offline" note; an empty cache while offline
  shows "Waiting for a connection" instead of a false "no runs today".
- **Who sees it:** every role, on home, above the role placeholder section.
- **Seed:** `tools/seed-schedule` replaces one day from a JSON file until S-08 lands.
- **Not done:** no screenshot baseline for home: the countdown and times change every run, so it
  would need masking. Behaviour is covered by the emulator e2e (`schedule.spec.ts`) instead.
