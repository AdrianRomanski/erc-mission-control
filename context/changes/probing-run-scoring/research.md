---
date: 2026-12-27T14:03:25+01:00
researcher: adrian-romanski
git_commit: 8b041626efd727a4965a8bde6677b6cded152e79
branch: feat/probing-run-scoring
repository: erc-mission-control
topic: "What S-02 (Probing run scoring) needs from the code as it is on main"
tags: [research, codebase, scoring, offline, firestore-rules, competition-editing]
status: complete
last_updated: 2026-12-27
last_updated_by: adrian-romanski
---

# Research: Probing run scoring (S-02)

## Research question

What does the code offer, and what does it lack, to score a Probing run offline under the score
contract in the outline (issue #10)?

## Summary

- The import already stores everything a score needs: tasks with typed items and time deductions, and
  runs with task id, team id and `judgeEmails`. No scoring code exists.
- The rule arithmetic is confirmed by the last edition's score sheet, including its time bands.
- Firestore's cache delivers a write made offline, but forgets one the server refuses. The device needs
  its own copy of what the judge entered.
- Three S-09 behaviours must change before scoring ships: a rule change must ask about scores, a run
  with a score must not be deletable, and the editing page's hint about points becomes wrong.
- The app can't open without a network today: there is no service worker.

## Detailed findings

### Data the import stores

- Item types are `perUnit`, `yesNo`, `penalty` and `manual`; `requires` names an item that must be at
  its maximum (`libs/data-access/src/lib/competition.ts:21-52`).
- The parser refuses circular `requires` chains (`competition.ts`, `requiresItself`).
- A stored run has `taskId`, `teamId` and `judgeEmails`, the last one meant for rules
  (`libs/data-access/src/lib/schedule.ts:32-44`).
- A rule change raises the task's `rulesVersion`; missing means 1 (`firestore.rules`,
  `keepsRulesVersion`). Text changes raise it too.

### Formulas, read from the private score sheet

Points and times only; no names were copied.

- The net sum is multiplied by one minus the time cut: `(1+P)*N`. The sheet applies this to a negative
  sum as well.
- Bands use "longer than": exactly 7:30 has no cut.
- The sheet reads only minutes and seconds, so a run over an hour loses its hours. The outline already
  decided to use the total time.
- Distinct scored rows: 120+60+20 at 5:28 → 200; the same with −40 at 24:51 → 96; 40+20+0−40 at 30:00
  → 12; 120+60+20 at 24:37 → 120; all zero at 30:00 → 0.

### Offline writes

- The Firestore instance uses the persistent cache (`libs/data-access/firestore/src/index.ts`), and an
  e2e proves that a queued write survives a reload (`offline-sync.spec.ts`).
- A write's promise settles only on the server's answer, so it says nothing after a reload. Snapshot
  metadata does (`sync-probe.ts`).
- A refused write disappears from the cache. `lessons.md` requires every slice that writes offline to
  show a refusal.

### Security rules

- `editions/{id}/scores` is closed to everyone (`firestore.rules`, last block; `competition.spec.ts`,
  "scores").
- Rules can't query, so "this run has a score" needs a marker on the run or a known path.
- `firestore.e2e.rules` must stay a copy; `schedule.spec.ts` checks it.

### Editing (S-09)

- `competitionChanges` says `rulesChanged` for text and points alike
  (`libs/data-access/src/lib/competition-edit.ts`).
- The gateway updates runs field by field, so an extra field on a run survives an edit
  (`competition-edit-gateway.ts`, `write`).
- The page says "Changing a rule here doesn't recalculate points already given"
  (`competition-edit.html`).

### Opening a run

- A finished run is no longer "Your next team" (`schedule.ts`, `nextSlotFor`), and judges often finish
  scoring after the end. The day list needs a way in as well.
- `firebase.json` caches every `.js` for a year, which would freeze a service worker script.

## Historical context

- `context/changes/competition-editing/plan.md`: run ids are stable so scores can refer to them.
- `context/foundation/test-plan.md` risks 1–5 describe this slice's failure scenarios.

## Open questions

- None block. The gap to US-01's acceptance criteria is filled by the plan's "Desired End State".
