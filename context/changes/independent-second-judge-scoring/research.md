---
date: 2026-12-27T15:29:25+01:00
researcher: adrian-romanski
git_commit: 3a27f7c11df00864dbd2de0100b390d7dd18ffa1
branch: feat/independent-second-judge-scoring
repository: erc-mission-control
topic: "What is missing for both judges of a run to score it independently (S-03)"
tags: [research, codebase, scoring, firestore-rules]
status: complete
last_updated: 2026-12-27
last_updated_by: adrian-romanski
---

# Research: independent second-judge scoring (S-03)

## Research question

After S-02, can each of a run's two judges score it without seeing or overwriting the other's score
(issue #11, FR-010)? What is missing?

## Summary

- S-02 already stores one score per judge and run, and the rules let only its own judge read or write it.
- The scoring screen doesn't say that a second judge scores the same run, or that the scores are separate.
- The separation is tested in the rules and in the device store. No browser test has two judges on one
  run, or two judges one after the other on one device.

## Detailed findings

### On the server

- A score's id is `{uid}~{runId}` (`libs/data-access/src/lib/scoring.ts`, `scoreId`), and a write needs
  that id to start with the writer's uid (`firestore.rules:153-176`).
- `get` needs the same, and `list` isn't allowed at all (`firestore.rules:178`).
- Both judges mark the run with `hasScores` (`firestore.rules:136-140`). The second mark changes nothing
  and is allowed: `apps/firestore-rules-tests/src/scores.spec.ts:129` submits for both judges.
- That mark is readable by the whole jury, so a judge with developer tools can tell that *someone*
  scored a run, not who or what. The app uses it only for importing and editing.
- Tested on the rules: another judge, a task main judge and the head judge can't read a score
  (`scores.spec.ts:220`), find it by listing (`:235`), or change it. Not tested: that both scores hold
  what each judge sent, and that approval of one leaves the other open.

### On the device

- Entries are kept under `erc.score.{uid}.{editionId}.{runId}`
  (`apps/erc-mission-control/src/app/scoring/local-scores.ts:65`), and the score listener is keyed by the
  signed-in uid (`score-watch.ts:30`). So two judges sharing a phone have separate copies.
- Unit-tested for the store (`local-scores.spec.ts:35`), not through sign-out and sign-in.

### On the screen

- Home names the other judge ("With", "You and Gina Google"). The scoring page doesn't
  (`score-page.html`), although the run it loads has both judges.
- `otherJudges` (`libs/data-access/src/lib/schedule.ts`) takes a whole `ScheduleSlot`, but reads only
  `judges`; the page has a `CompetitionRun`.
- The kitchen sink's run has one judge, so a line about the other judge changes no existing screenshot.

## Historical context

- `context/changes/probing-run-scoring/plan.md`, Decisions: the score id was chosen "so two judges never
  share one", and reading by main judges was left to S-11 and S-12.

## Open questions

- None block. For S-11: a task main judge can also be one of a run's two judges. Once they may read all
  scores of their task, they could see the other's score before giving their own.
