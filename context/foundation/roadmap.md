---
project: ERC Mission Control
version: 1
status: draft
created: 2026-12-13
updated: 2026-12-30
prd_version: 1
main_goal: speed
top_blocker: capacity
milestone_id: judge-ready-mvp
milestone_seq: 1
milestone_status: open
---

# Roadmap: ERC Mission Control

> Derived from `context/foundation/prd.md` (v1) + auto-researched codebase baseline.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Slices below are listed in dependency order. The "At a glance" table is the index.

## Milestone

**M-1: Judge-ready MVP** — Status: open

- **Intent:** A real ERC edition can be judged in the app end to end — qualification and on-site finals scoring, two-level approval, totals and rankings, and the final results export — replacing the shared Excel workbook.
- **Source materials:** `context/foundation/prd.md` (v1)
- **Done when:** every F-NN and S-NN below is `done`.
- **Scope anchors:** FR-001 – FR-018, US-01.

## Vision recap

European Rover Challenge judges score teams live by typing points into a shared Excel workbook. They can't see the rule behind each scored item while scoring, they often forget feedback, and calculated items (time deductions, mass bonus, waypoint distance, sample bands) plus the roll-up into final results are maintained by hand. ERC Mission Control gives each judge a phone-sized scoring screen. It shows the rule for every item, calculates the points from raw measurements, requires feedback for every deduction and never loses a score, even offline at the Mars Yard.

## North star

**S-02: Judge scores a Probing run with calculated points and required feedback, offline-safe** — the "north star" is the smallest end-to-end flow whose success proves the product works. It is placed as early as its prerequisites allow because everything else only matters if live scoring works. Under the speed goal, S-02 is the first slice that removes the core Excel pain (rule visibility, hand-calculated points, missing feedback) on a real task.

## At a glance

| ID   | Change ID                              | Outcome (user can …)                                                                 | Prerequisites | PRD refs                    | Status   |
| ---- | -------------------------------------- | ------------------------------------------------------------------------------------ | ------------- | --------------------------- | -------- |
| F-01 | offline-sync-test-harness              | (foundation) emulator test path proves rules and offline-write-then-sync behaviour   | —             | NFR offline, Access Control | done        |
| F-02 | cloud-functions-runtime                | (foundation) server-side functions can be deployed with spend alerts in place        | —             | Access Control, NFR GDPR    | done        |
| S-01 | judge-sign-in                          | judge can sign in once on a device and stay signed in for the event                  | —             | FR-004                      | in-progress |
| S-02 | probing-run-scoring                    | judge can score a Probing run: see rules, enter measurements, get points, give feedback, submit offline | S-01, F-01, seeded Probing fixture | US-01, FR-007, FR-008, FR-009 | in-progress |
| S-03 | independent-second-judge-scoring       | both assigned judges can score the same team independently                           | S-02          | FR-010                      | in-progress |
| S-04 | science-tasks-scoring                  | judge can score Exploration, AstroBio and Sampling with calculated sample bands      | S-02          | FR-007, FR-008, FR-009      | in-progress |
| S-05 | navigation-and-remaining-tasks-scoring | judge can score Traverse, Droning, Maintenance, Presentation and Additional Points   | S-02          | FR-007, FR-008, FR-009      | in-progress |
| S-06 | qualification-checker-scoring          | checker can score qualification items; app averages two checkers and flags gaps      | S-02          | FR-011                      | in-progress |
| S-07 | next-team-and-day-schedule             | judge can see the next team with a countdown and the full day schedule with pairings | S-01          | FR-005, FR-006              | in-progress |
| S-08 | competition-import                     | head judge can import teams, tasks, rules and schedule from the app's template       | S-01          | FR-001                      | done |
| S-09 | competition-editing                    | head judge can correct imported teams, tasks, rules and schedule in the app          | S-08          | FR-002                      | in-progress |
| S-10 | judge-invites-and-access-reset         | head judge can invite judges by email and create or reset access on site             | S-01, F-02    | FR-003                      | in-progress |
| S-11 | task-main-judge-approval               | task main judge can review, correct, bulk-approve and see missing submissions        | S-03, F-02    | FR-012, FR-014              | proposed |
| S-12 | head-judge-approval-and-audit          | head judge can give final approval and change scores with a reason; history shown    | S-11          | FR-015, FR-018              | proposed |
| S-13 | totals-rankings-and-cross-task-view    | judges can see team totals and rankings; main judges view other tasks read-only      | S-11          | FR-016, FR-013              | proposed |
| S-14 | final-results-export                   | head judge can export final results and per-team feedback in ERC's published format  | S-12, S-13    | FR-017                      | blocked  |

## Streams

Navigation aid — groups items that share a Prerequisites chain. The canonical order is the dependency graph below; this table suggests a reading order across parallel tracks.

| Stream | Theme                 | Chain                                                       | Note                                                                                  |
| ------ | --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A      | Sign-in and setup     | `S-01` → `S-07`, `S-08` → `S-09`                            | Root of every judge-facing flow; S-07/S-08 run in parallel with scoring (capacity).   |
| B      | Live scoring          | `F-01` → `S-02` → `S-03`, `S-04`, `S-05`, `S-06`            | Joins Stream A at S-01; north star first, then task coverage fans out in parallel.    |
| C      | Approval and results  | `F-02` → `S-10`, `S-11` → `S-12`, `S-13` → `S-14`           | S-10 joins Stream A at S-01; S-11 joins Stream B at S-03; gated by the Blaze upgrade. |

## Baseline

What's already in place in the codebase as of 2026-12-13 (auto-researched + user-confirmed).
Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** partial — Angular 22 SPA in the Nx workspace (`apps/erc-mission-control`), empty route table (`src/app/app.routes.ts`), welcome page only.
- **Backend / API:** absent — no Cloud Functions project; Functions and the Blaze plan are "not set up" (`context/deployment/deploy-plan.md`).
- **Data:** partial — Firestore `(default)` provisioned in `europe-central2`; `firestore.rules` is deny-all; no indexes; no data access in code.
- **Auth:** absent — no Firebase Auth SDK in `package.json`, no role claims.
- **Deploy / infra:** present — Firebase Hosting live (`firebase.json`, `.firebaserc`), CI runs lint/test/build/e2e (`.github/workflows/ci.yml`); deploys are manual (no auto-deploy on merge).
- **Observability:** absent — only the browser global error listener (`src/app/app.config.ts`).

## Foundations

### F-01: Offline-sync and access-rules test harness

- **Outcome:** (foundation) an emulator-backed test path runs in CI and can prove two things: security rules allow only role- and ownership-scoped access, and a score written offline survives a reload and syncs once the connection returns.
- **Change ID:** offline-sync-test-harness
- **PRD refs:** NFR offline, Access Control
- **Unlocks:** S-02 (verification path for the no-lost-scores guarantee); S-01 (rules tests for the login-only surface)
- **Prerequisites:** —
- **Parallel with:** F-02, S-01, S-07, S-08, S-09, S-10
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Sequenced first because the hardest PRD guarantee (no lost scores offline) is otherwise unverifiable. Scope is capped at the test path itself; the data shapes it exercises arrive with S-02.
- **Status:** done

### F-02: Cloud Functions runtime with spend alerts

- **Outcome:** (foundation) a minimal server-side functions project deploys alongside Hosting, with budget alerts set, so privileged operations have somewhere to run.
- **Change ID:** cloud-functions-runtime
- **PRD refs:** Access Control, NFR GDPR
- **Unlocks:** S-10 (invites and on-site access reset), S-11 (approval locking), S-12 (overrides with notification), S-14 (export)
- **Prerequisites:** —
- **Parallel with:** F-01, S-01, S-02, S-03, S-04, S-05, S-06, S-07, S-08, S-09
- **Blockers:** Blaze plan upgrade with a card and budget alerts (EUR 5 / EUR 20) — a human console action (`context/deployment/deploy-plan.md` §Deferred).
- **Unknowns:** —
- **Risk:** Isolated as a foundation because it is gated by an external console action; it can be planned now and deployed once Blaze is on. It ships one trivial function only, and each consuming slice adds its own operation.
- **Status:** done

## Slices

### S-01: Judge sign-in

- **Outcome:** user can sign in once on their device, stay signed in for the whole event, and land on a role-aware home screen; an unauthenticated visitor sees only the login screen.
- **Change ID:** judge-sign-in
- **PRD refs:** FR-004
- **Prerequisites:** —
- **Parallel with:** F-01, F-02
- **Blockers:** —
- **Unknowns:**
  - Carried over from F-01 review (PR #2): the production bundle (~751 kB) already includes the Firebase SDK even though Firestore isn't provided there yet, and the initial-bundle warning budget was raised to 1 MB, the same as the error budget. Recommended fix while wiring Auth: swap the Firestore provider in through fileReplacements (as the sync-probe route already is) or make it tree-shakable, then restore a warning budget below the error budget. — Owner: user. Block: no.
- **Risk:** Every judge-facing slice needs an identity and a role; judge accounts come from a seed step until S-10 lands. Kept minimal (no invites, no admin UI) so the north star is unblocked quickly.
- **Status:** in-progress

### S-02: Probing run scoring (north star)

- **Outcome:** user (an assigned judge) can open the next Probing team, see each scored item's rule ID, title and max points (full description on tap), enter raw measurements, see the calculated points (with override), write feedback for every deduction, and submit, even offline, with a visible "synced / waiting to sync" state.
- **Change ID:** probing-run-scoring
- **PRD refs:** US-01, FR-007, FR-008, FR-009
- **Prerequisites:** S-01, F-01, seeded Probing fixture
- **Parallel with:** F-02, S-07, S-08, S-09, S-10
- **Blockers:** —
- **Unknowns:**
  - What are the measurable acceptance criteria for US-01 (PRD Open Question 5)? — Owner: user. Block: no.
  - Resolved 2026-12-27 for the last edition: the Probing (`O/PRB-*`) formulas come from its score sheet. Points and limits are imported; only the way they add up is in the code. The owner checks it against the 2027 rules.
- **Risk:** The seeded fixture (Probing rules with formulas, one team, one judge assignment) stands in until S-08. Proves the product on one task before multiplying it across eight. The risk is that offline sync or the formula engine is wrong; F-01 is what catches it.
- **Status:** in-progress

### S-03: Independent second-judge scoring

- **Outcome:** user (each of the two judges assigned to a team) can score that team independently, without seeing or overwriting the other judge's submission.
- **Change ID:** independent-second-judge-scoring
- **PRD refs:** FR-010
- **Prerequisites:** S-02
- **Parallel with:** F-02, S-04, S-05, S-06, S-07, S-08, S-09, S-10
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Separated from S-02 to keep the north star small. It must land before S-11, because reconciling two scores is the main judge's job.
- **Status:** in-progress

### S-04: Science tasks scoring

- **Outcome:** user can score Exploration, AstroBio and Sampling runs, with sample weight, length and depth bands calculated from raw measurements.
- **Change ID:** science-tasks-scoring
- **PRD refs:** FR-007, FR-008, FR-009
- **Prerequisites:** S-02
- **Parallel with:** F-02, S-03, S-05, S-06, S-07, S-08, S-09, S-10, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:**
  - Resolved 2026-12-27 for the last edition: the bands come from its score sheet, which is more exact than the rule texts (`context/changes/science-tasks-scoring/research.md`). They are data in the import file. The owner checks them against the 2027 rules.
- **Risk:** Reuses the S-02 scoring screen. The risk is formula breadth: bands must match the rulebook exactly (guardrail).
- **Status:** in-progress

### S-05: Navigation and remaining tasks scoring

- **Outcome:** user can score Traverse, Droning, Maintenance, Presentation and Additional Points, with time deductions, waypoint distance and mass bonus/penalty calculated, and long checklists collapsed by default.
- **Change ID:** navigation-and-remaining-tasks-scoring
- **PRD refs:** FR-007, FR-008, FR-009
- **Prerequisites:** S-02
- **Parallel with:** F-02, S-03, S-04, S-06, S-07, S-08, S-09, S-10, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:**
  - Resolved 2026-12-27 for the last edition: the formulas come from its score sheet (`context/changes/navigation-and-remaining-tasks-scoring/research.md`). They are data in the import file, so the 2027 numbers need no code.
  - What does the percentage beside each waypoint distance in the score sheet mean? No rule text explains it. Until then a judge changes the points. — Owner: user. Block: no.
- **Risk:** Runs in parallel with S-04 (a capacity lever for separate agent runs). Presentation checklists test the "not slower than Excel" guardrail on a phone.
- **Status:** in-progress

### S-06: Qualification checker scoring

- **Outcome:** user (a checker) can score Preliminary Report, Video and Final Report items as one of two checkers; the app averages the two and routes a large gap to a third checker before the score is final.
- **Change ID:** qualification-checker-scoring
- **PRD refs:** FR-011
- **Prerequisites:** S-02
- **Parallel with:** F-02, S-03, S-04, S-05, S-07, S-08, S-09, S-10, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:**
  - Resolved 2026-12-13: a gap above 50% between the two checkers triggers a third checker. Is the 50% measured against the item's max points or against the higher of the two scores? — Owner: user. Block: no.
- **Risk:** It is a different workflow from live finals scoring (three checkers, averaging), so it stays separate. The threshold is decided; only how the gap is measured is left for planning.
- **Status:** in-progress

### S-07: Next team and day schedule

- **Outcome:** user can see the next team they will judge (name, origin, minutes until start) and the full day schedule, including the other judge for each team.
- **Change ID:** next-team-and-day-schedule
- **PRD refs:** FR-005, FR-006
- **Prerequisites:** S-01
- **Parallel with:** F-01, F-02, S-02, S-03, S-04, S-05, S-06, S-08, S-09, S-10, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:**
  - Do judges judge one task or several (PRD Open Question 1)? This shapes "next team" across tasks. — Owner: user. Block: no.
- **Risk:** Uses a seeded schedule until S-08 lands. Low-risk, read-only slice that can run fully in parallel with scoring. Schedules slip on site, so the countdown must read live data.
- **Status:** in-progress

### S-08: Competition import

- **Outcome:** user (head judge) can import teams, tasks with scored items and rules, and the schedule with judge pairings from the app's own fixed template, creating a new edition without overwriting past editions.
- **Change ID:** competition-import
- **PRD refs:** FR-001
- **Prerequisites:** S-01
- **Parallel with:** F-01, F-02, S-02, S-03, S-04, S-05, S-06, S-07, S-10, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Replaces the fixtures used by S-02, S-04, S-05 and S-07. The template must match the data shape S-02 establishes, so plan it after S-02's plan exists. Also covers the NFR that past editions remain available.
- **Status:** done

### S-09: Competition editing

- **Outcome:** user (head judge) can correct imported teams, tasks, scored items, rules and schedule in the app.
- **Change ID:** competition-editing
- **PRD refs:** FR-002
- **Prerequisites:** S-08
- **Parallel with:** F-01, F-02, S-02, S-03, S-04, S-05, S-06, S-07, S-10, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:**
  - Resolved 2026-12-13: when a rule changes mid-event, the head judge decides what happens to already-submitted or approved scores. Resolved 2026-12-22: once per rule change (recalculate or keep), for all affected scores. S-02 builds the question, because no scores exist before it (`context/changes/probing-run-scoring/plan.md`).
- **Risk:** Mid-event rule edits can silently change approved results, so a rule change must never touch existing scores without the head judge's explicit decision.
- **Status:** in-progress

### S-10: Judge invites and on-site access reset

- **Outcome:** user (head judge) can invite a judge by email with a role and tasks, and can create or reset a judge's access on site without email.
- **Change ID:** judge-invites-and-access-reset
- **PRD refs:** FR-003
- **Prerequisites:** S-01, F-02
- **Parallel with:** F-01, S-02, S-03, S-04, S-05, S-06, S-07, S-08, S-09, S-11, S-12, S-13, S-14
- **Blockers:** —
- **Unknowns:**
  - Resolved 2026-12-30: no email provider. Firebase Auth sends the invite as its password email (`context/changes/judge-invites-and-access-reset/research.md`).
  - Tasks are stored on the account (`tasks` claim) and shown, but not enforced: S-11 decides what a task main judge may approve by them.
- **Risk:** Replaces the S-01 seed step. The on-site path is the safety net when email fails at the venue.
- **Status:** in-progress

### S-11: Task main judge approval

- **Outcome:** user (task main judge) can review, correct and approve submissions for their task individually or in bulk, decide the final value when the two judges differ, and see which assigned judges haven't submitted for which teams.
- **Change ID:** task-main-judge-approval
- **PRD refs:** FR-012, FR-014
- **Prerequisites:** S-03, F-02
- **Parallel with:** S-04, S-05, S-06, S-07, S-08, S-09, S-10
- **Blockers:** —
- **Unknowns:**
  - A score carries its own rules, points and total, written by the judge's device; the security rules check who writes it, not the numbers. Approval must recalculate from the entries and compare the rules with the task (version 1) or `ruleChanges/{version}`. — Owner: `/10x-plan`. Block: yes.
  - A task main judge can be one of a run's two judges. May they see the other score before giving their own? If so, the scoring page's "You don't see each other's scores" (S-03) is wrong for them. A replaced judge's score also stays, so a run can have three. — Owner: user. Block: no.
  - What happens when a judge's offline submission syncs after the main judge has already approved? (see Open Roadmap Question 2) — Owner: user. Block: no.
- **Risk:** Approval locks submissions for normal judges, which is the first privileged state change. Bulk approval keeps the main judge from becoming a bottleneck.
- **Status:** proposed

### S-12: Head judge approval and change history

- **Outcome:** user (head judge) can give final approval individually or in bulk and change any score with a required written reason that notifies the task main judge; head and task main judges can see who changed a score and when.
- **Change ID:** head-judge-approval-and-audit
- **PRD refs:** FR-015, FR-018
- **Prerequisites:** S-11
- **Parallel with:** S-04, S-05, S-06, S-07, S-08, S-09, S-10, S-13
- **Blockers:** —
- **Unknowns:**
  - How is the task main judge notified of a change (in-app or email)? — Owner: user. Block: no.
- **Risk:** Implements the "every change to an approved score is recorded" guardrail. Disputes happen at ERC, so the history must be complete from the first override.
- **Status:** proposed

### S-13: Totals, rankings and cross-task view

- **Outcome:** user can see calculated team totals and rankings, and a task main judge can view other tasks' results without changing them.
- **Change ID:** totals-rankings-and-cross-task-view
- **PRD refs:** FR-016, FR-013
- **Prerequisites:** S-11
- **Parallel with:** S-04, S-05, S-06, S-07, S-08, S-09, S-10, S-12
- **Blockers:** —
- **Unknowns:**
  - Resolved 2026-12-13: a normal judge sees totals and rankings only for the task(s) they are judging; task main and head judges see more per Access Control. — Owner: user. Block: no.
- **Risk:** Replaces the hand-maintained roll-up (today showing `#VALUE!`). Visibility is scoped per assigned task, so the rankings view must respect the same access rules as scoring.
- **Status:** proposed

### S-14: Final results export

- **Outcome:** user (head judge) can export the final results table and per-team feedback in the format ERC publishes.
- **Change ID:** final-results-export
- **PRD refs:** FR-017
- **Prerequisites:** S-12, S-13
- **Parallel with:** S-04, S-05, S-06, S-07, S-08, S-09, S-10
- **Blockers:** —
- **Unknowns:**
  - What exact format must the export follow (PRD Open Question 3)? To be discussed (2026-12-13). — Owner: user. Block: yes.
- **Risk:** Last step of the first flow. An export that doesn't match the published format would be rebuilt by hand, which defeats the purpose.
- **Status:** blocked

## Backlog Handoff

| Roadmap ID | Change ID                              | Suggested issue title                                              | Ready for `/10x-plan` | Notes |
| ---------- | -------------------------------------- | ------------------------------------------------------------------ | --------------------- | ----- |
| F-01       | offline-sync-test-harness              | Emulator test path for security rules and offline sync             | yes                   | Run `/10x-plan offline-sync-test-harness` |
| F-02       | cloud-functions-runtime                | Cloud Functions runtime with budget alerts                         | yes                   | Deploy needs the Blaze upgrade (console action) |
| S-01       | judge-sign-in                          | Judge signs in once and stays signed in                            | yes                   | Run `/10x-plan judge-sign-in` |
| S-02       | probing-run-scoring                    | Score a Probing run with calculated points and required feedback   | no                    | After S-01 and F-01; north star |
| S-03       | independent-second-judge-scoring       | Two judges score the same team independently                       | no                    | After S-02 |
| S-04       | science-tasks-scoring                  | Score Exploration, AstroBio and Sampling                           | no                    | After S-02 |
| S-05       | navigation-and-remaining-tasks-scoring | Score Traverse, Droning, Maintenance, Presentation, Additional Pts | no                    | After S-02 |
| S-06       | qualification-checker-scoring          | Qualification scoring with two checkers and gap review             | no                    | After S-02; threshold 50% |
| S-07       | next-team-and-day-schedule             | Next-team countdown and day schedule with pairings                 | no                    | After S-01 |
| S-08       | competition-import                     | Import competition from the app's template                         | no                    | After S-01; plan after S-02's plan |
| S-09       | competition-editing                    | Edit imported competition data                                     | no                    | After S-08; the decision on existing scores ships with S-02 |
| S-10       | judge-invites-and-access-reset         | Invite judges and reset access on site                             | no                    | After S-01, F-02; pick email provider |
| S-11       | task-main-judge-approval               | Task main judge review and bulk approval                           | no                    | After S-03, F-02 |
| S-12       | head-judge-approval-and-audit          | Head judge final approval, reasoned overrides, change history      | no                    | After S-11 |
| S-13       | totals-rankings-and-cross-task-view    | Team totals, rankings and read-only cross-task view                | no                    | After S-11; judges see only their tasks |
| S-14       | final-results-export                   | Export final results in ERC's published format                     | no                    | Blocked: export format (to be discussed) |

## Open Roadmap Questions

1. **Are judges volunteers or domain experts, and do they judge one task or several?** — Owner: user. Block: S-07 (non-blocking; shapes "next team").
2. **What happens when a judge's offline submission syncs after the task main judge has approved that team's score?** — Owner: user. Block: S-11 (non-blocking; must be decided during its plan).
3. ~~What score gap between the two qualification checkers triggers a third checker (FR-011)?~~ **Resolved 2026-12-13:** a gap above 50%. How it is measured is a non-blocking unknown in S-06.
4. **What exact format must the final results export follow (FR-017)?** — To be discussed. Owner: user. Block: S-14.
5. **What are `target_scale.qps` and `target_scale.data_volume`?** — Owner: user. Block: roadmap-wide (non-blocking at ~20 judges).
6. **What are the acceptance criteria for US-01?** — Owner: user. Block: S-02 (non-blocking; resolve before `/10x-plan probing-run-scoring`).
7. ~~Which team totals and rankings can a normal judge see (FR-016)?~~ **Resolved 2026-12-13:** only for the task(s) they are judging.
8. ~~What happens to already-submitted or approved scores when the head judge changes a rule mid-event (FR-002)?~~ **Resolved 2026-12-13:** the head judge decides. **2026-12-22:** one decision per rule change, for all affected scores.
9. **What does the product understand that a generic scoring tool doesn't?** — Owner: user. Block: no.

## Parked

- **Publishing feature / public results page** — Why parked: PRD §Non-Goals.
- **Team access** — Why parked: PRD §Non-Goals; competing teams never log in.
- **Document submission** — Why parked: PRD §Non-Goals; documents arrive through ERC's existing channel.
- **Live public scoreboard** — Why parked: PRD §Non-Goals.
- **Other competitions or events** — Why parked: PRD §Non-Goals; ERC only.
- **Legacy Excel compatibility** — Why parked: PRD §Non-Goals; the app uses its own import template and export format.
- **In-app communication** — Why parked: PRD §Non-Goals; only the FR-015 change notification is in scope.
- **Interface translations** — Why parked: PRD §Non-Goals; English only.
- **Auto-deploy on merge in CI** — Why parked: speed goal; manual deploys work today (`deploy-plan.md`), and no slice depends on it.
- **Error tracking / monitoring beyond the browser default** — Why parked: no PRD NFR requires it; the sync-status indicator in S-02 covers the user-facing need.

## Milestone History

## Done
