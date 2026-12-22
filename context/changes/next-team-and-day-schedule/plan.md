# Next team and day schedule Implementation Plan

## Overview

Roadmap S-07 (issue #6, PRD FR-005, FR-006): a judge sees the next team they will judge (name,
origin, minutes until it starts) and the full day schedule with the other judge for each team.
This plan was written after the core slice landed on PR #9 (commit `6d44195`). Phase 1 records
that work as the verified baseline; phases 2–4 close the gaps found when auditing it.

## Current State Analysis

The core slice is implemented and green on the full CI gate:

- Contract and pure helpers: `libs/data-access/src/lib/schedule.ts` (`ScheduleSlot`,
  `nextSlotFor`, `minutesUntil`, `formatCountdown`, `localDayRange`).
- Live data: `apps/erc-mission-control/src/app/schedule/schedule-gateway.ts` (`onSnapshot` on
  a single-field `startsAt` range), `clock.ts` (15 s tick + visibility), `today-schedule.ts` on
  home for every role.
- Rules: `firestore.rules` `match /schedule/{slotId}` read for role holders, no client writes;
  copied into `firestore.e2e.rules`, with a test that checks the copy.
- Seed until S-08: `tools/seed-schedule`.

Gaps found in the audit:

1. The "Offline" note flashes on every app open. With `persistentLocalCache`, the first snapshot
   comes from the device cache (`fromCache: true`) before the server confirms it, and
   `today-schedule.html` shows the note on `fromCache` immediately. The same applies to
   "Waiting for a connection" when the cache is empty.
2. After a snapshot changes a slot, the countdown uses the last clock tick, which can be up to
   15 s old, so it can read one minute high. The e2e needed a ±1 min tolerance for this.
3. The screenshot gate (`apps/erc-mission-control-offline-e2e/src/visual.spec.ts`) does not
   cover home, because its times change on every run.
4. Production has neither the new rules nor schedule data, and there is no runbook entry in
   `context/deployment/deploy-plan.md`.

## Desired End State

An online judge never sees an "Offline" or "Waiting for a connection" message on a normal app
open. A judge whose device stays unconfirmed for about 3 s sees it. The countdown is exact as
soon as a slot changes. The visual gate has a stable home baseline per project. The owner has a
step-by-step runbook to put S-07 live.

### Key Discoveries:

- `today-schedule.ts` maps snapshots to `LoadState`; `fromCache` is the only offline signal, and
  `navigator.onLine` is unreliable behind dead venue Wi-Fi (the same reason `auth-session.ts`
  retries on `visibilitychange`).
- `Clock` (`clock.ts`) is root-provided and mocked in specs as `{ now }`, so adding a method
  means updating the fake in `today-schedule.spec.ts`.
- Playwright `page.clock.setFixedTime` freezes `Date` but leaves timers running, so Firestore
  and Auth keep working. A fixed time in the past keeps the Auth ID token, minted at real time,
  from looking expired, so it never refreshes.
- The schedule query only covers the browser's local day, so a fixture day on a fixed past date
  does not show up in the other e2e tests (which run on the real today).

## What We're NOT Doing

- No production deploy or production seed by the agent. The owner runs phase 4.
- No change to who sees the schedule, to the data model, or to the rules.
- No answer to PRD Open Question 1 (one task or several). "Next team" already works across
  tasks.
- No shared `ui/` component. The schedule stays view-scoped until a second view needs the same
  pieces (UI charge 4, deferred to S-02).
- No runs that cross midnight. The query keys on `startsAt` within the local day; ERC runs are
  daytime. S-08's import should reject a slot whose end is on the next day.

## Implementation Approach

Small, test-first edits to the existing component and clock. Then one visual test that builds
its own frozen world (fixed date, fixed timezone, fixed fixture slots), and a documentation-only
rollout phase.

## Phase 1: Core slice (done)

### Overview

Delivered on PR #9, commit `6d44195`. Recorded here so reviews have a baseline.

### Changes Required:

#### 1. Contract, gateway, clock, view, rules, seed, tests, docs

**File**: see Current State Analysis.

**Intent**: Next team and day schedule, read live from a role-scoped `schedule` collection.

**Contract**: `schedule/{slotId}` = `{ startsAt, endsAt: Timestamp, taskName, teamName,
teamOrigin: string, judges: { email (lowercase), name }[] }`; read requires a `role` claim in
`judge | taskMainJudge | headJudge`; no client writes.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx run-many -t test -p erc-mission-control data-access`
- Rules tests pass: `npx nx test firestore-rules-tests`
- Seed tests pass: `npx nx test seed-schedule`
- Emulator e2e passes: `npx nx e2e erc-mission-control-offline-e2e`
- Full CI gate passes: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- Phone screenshot of home reviewed: next-team card, day list, own runs marked

---

## Phase 2: Offline note and countdown freshness

### Overview

Stop the offline flash and make the countdown exact as soon as a snapshot arrives.

### Changes Required:

#### 1. Delayed offline signals

**File**: `apps/erc-mission-control/src/app/schedule/today-schedule.ts`, `.html`

**Intent**: Show "Offline: showing the schedule saved on this device" and "Waiting for a
connection…" only when the data has stayed unconfirmed by the server for
`OFFLINE_NOTE_DELAY_MS` (3 000 ms). Before that, a cached schedule shows without a note, and an
empty cache shows the normal "Loading today's schedule…".

**Contract**: exported `OFFLINE_NOTE_DELAY_MS = 3_000`. Any server-confirmed snapshot hides the
note at once and cancels a pending timer. Re-entering the cache state restarts the delay.

#### 2. Clock refresh on snapshot

**File**: `apps/erc-mission-control/src/app/schedule/clock.ts`, `today-schedule.ts`

**Intent**: The countdown uses the current time whenever schedule data changes, not the last
tick.

**Contract**: `Clock.refresh(): void` sets `now` to the current time; `TodaySchedule` calls it on
every snapshot.

#### 3. Tests

**File**: `today-schedule.spec.ts`, `clock.spec.ts`,
`apps/erc-mission-control-offline-e2e/src/schedule.spec.ts`

**Intent**: Unit-test the delay (no note before 3 s; note at 3 s; hidden on a server snapshot;
the empty-cache variant) and the refresh. Make the e2e slip test exact ("1 h 30 min", then
"20 min").

**Contract**: fake timers in the spec; the fake `Clock` gains `refresh`.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx test erc-mission-control`
- Emulator schedule e2e passes with exact slip countdowns: `npx nx e2e erc-mission-control-offline-e2e -- src/schedule.spec.ts`
- Lint passes: `npx nx lint erc-mission-control`

#### Manual Verification:

- Opening the app online shows no "Offline" note, even briefly

---

## Phase 3: Home screenshot gate

### Overview

Add home to the visual gate with stable content.

### Changes Required:

#### 1. Frozen-world visual test

**File**: `apps/erc-mission-control-offline-e2e/src/visual.spec.ts`,
`schedule-fixture.ts`

**Intent**: Write a fixture day at fixed instants on a fixed past date (doc ids prefixed
`visual-`), run the browser in `Europe/Warsaw` with `page.clock.setFixedTime` set to a fixed
instant on that day, sign in as Jo Judge, and take a full-page screenshot of home. The day must
include an ended run, the next run (with countdown), an in-list run of other judges, and the
judge's later run.

**Contract**: new baselines `home-chromium-linux.png` and `home-mobile-webkit-linux.png`.
Fixture writes are idempotent (fixed ids), so parallel projects write identical data.

### Success Criteria:

#### Automated Verification:

- Visual gate passes twice in a row with the same baselines: `npx nx e2e erc-mission-control-offline-e2e -- src/visual.spec.ts` (run twice)
- Full emulator e2e still passes: `npx nx e2e erc-mission-control-offline-e2e`

#### Manual Verification:

- New home baselines reviewed: layout, tokens, own-run marker, ended run muted

---

## Phase 4: Production rollout runbook

### Overview

Document how the owner puts S-07 live. No production action by the agent.

### Changes Required:

#### 1. Runbook

**File**: `context/deployment/deploy-plan.md`

**Intent**: New section "Day schedule rollout (S-07)": deploy the rules and hosting, seed one
day with `TZ=Europe/Warsaw` from a gitignored `tools/seed-schedule/*.local.json`, and verify
(signed-in judge sees the day; unauthenticated REST read of `schedule` returns 403; rollback
commands).

**Contract**: documentation only.

### Success Criteria:

#### Automated Verification:

- Format check passes on the changed docs: `npx oxfmt --check context/deployment/deploy-plan.md`

#### Manual Verification:

- Owner runs the deploy and seed from the runbook and records the release ids
- Owner confirms on a phone that a seeded judge sees their next team in production

---

## Phase 5: Code review and UI audit fixes

### Overview

Added after `/code-review high` and `/10x-ui home` ran on the branch. Charges are in
`research.md` § Charges.

### Changes Required:

#### 1. Review findings

**File**: `apps/erc-mission-control/src/app/schedule/today-schedule.ts`

**Intent**: An empty cached snapshot means "not loaded" only until the listener's first server
answer, so a confirmed empty day survives a Wi-Fi drop. A day change keeps the loaded schedule
until the new day answers, instead of resetting to "Loading".

**Contract**: unchanged inputs and outputs. Runs that cross midnight are deferred (see What
We're NOT Doing).

#### 2. UI charges 1–3

**File**: `today-schedule.{ts,html,scss}`, `kitchen-sink/schedule-state.ts`, `kitchen-sink.*`,
`visual.spec.ts`, `AGENTS.md`

**Intent**: Status words ("Finished", "In progress") in each row; a content-sized facts grid
instead of `min-width: 3rem`; the offline note above the next-team card; every schedule state
rendered in the kitchen sink through a fake listener and a fixed clock; an `AGENTS.md` rule.

**Contract**: kitchen-sink rows `ks-schedule-<state>`; updated baselines `home-*` and
`kitchen-sink-*`.

### Success Criteria:

#### Automated Verification:

- Unit tests pass: `npx nx test erc-mission-control`
- Visual gate passes with the updated baselines: `npx nx e2e erc-mission-control-offline-e2e -- src/visual.spec.ts`
- Full CI gate passes: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- Updated kitchen-sink and home baselines reviewed

---

## Testing Strategy

### Unit Tests:

- Schedule helpers: assignment, next slot (in progress, ended, order), countdown rounding and
  format, local day.
- `TodaySchedule`: every state, ticking, slip, midnight resubscribe, retry, the offline delay.
- `Clock`: tick, visibility, destroy, refresh.

### Integration Tests:

- Rules suite: role holders read and query; no role, unknown role and signed out are denied;
  no client writes; the e2e rules copy matches.
- Emulator e2e: judge view, head judge view, live slip; frozen-clock home screenshot.

### Manual Testing Steps:

1. `npx firebase emulators:start --only auth,firestore --project demo-erc-mission-control`, seed
   the judges and today's schedule, `npx nx serve erc-mission-control`, sign in as
   `jo.judge@example.test`.
2. Edit a slot's `startsAt` in the emulator UI and watch the countdown change without a reload.
3. DevTools → Network → Offline → reload: the schedule appears, and the "Offline" note follows
   after about 3 s.

## Performance Considerations

One listener per open home view, over one day of runs (tens of documents). The Firestore SDK
moved into the lazy `home` chunk; the initial bundle is unchanged (383 kB, under the 400 kB
warning).

## References

- Issue: https://github.com/AdrianRomanski/erc-mission-control/issues/6 · PR #9
- Decisions: `context/changes/next-team-and-day-schedule/change.md`
- Lesson applied: `context/foundation/lessons.md` ("Cached role is a UI hint, never
  authorization")

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Core slice (done)

#### Automated

- [x] 1.1 Unit tests pass — 6d44195
- [x] 1.2 Rules tests pass — 6d44195
- [x] 1.3 Seed tests pass — 6d44195
- [x] 1.4 Emulator e2e passes — 6d44195
- [x] 1.5 Full CI gate passes — 6d44195

#### Manual

- [x] 1.6 Phone screenshot of home reviewed — 6d44195

### Phase 2: Offline note and countdown freshness

#### Automated

- [x] 2.1 Unit tests pass — 21a7d5f
- [x] 2.2 Emulator schedule e2e passes with exact slip countdowns — 21a7d5f
- [x] 2.3 Lint passes — 21a7d5f

#### Manual

- [ ] 2.4 Opening the app online shows no "Offline" note, even briefly

### Phase 3: Home screenshot gate

#### Automated

- [x] 3.1 Visual gate passes twice in a row with the same baselines — 0b3eb2a
- [x] 3.2 Full emulator e2e still passes — 0b3eb2a

#### Manual

- [ ] 3.3 New home baselines reviewed

### Phase 4: Production rollout runbook

#### Automated

- [x] 4.1 Format check passes on the changed docs — 6dcd32c

#### Manual

- [ ] 4.2 Owner runs the deploy and seed from the runbook and records the release ids
- [ ] 4.3 Owner confirms on a phone that a seeded judge sees their next team in production

### Phase 5: Code review and UI audit fixes

#### Automated

- [x] 5.1 Unit tests pass — 82254d4
- [x] 5.2 Visual gate passes with the updated baselines — 82254d4
- [x] 5.3 Full CI gate passes — 82254d4

#### Manual

- [ ] 5.4 Updated kitchen-sink and home baselines reviewed
