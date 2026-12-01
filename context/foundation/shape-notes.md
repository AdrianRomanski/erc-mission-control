---
project: "ERC Mission Control"
context_type: greenfield
created: 2026-11-30
updated: 2026-11-30
checkpoint:
  current_phase: 8
  phases_completed: [1, 2, 3, 4, 5, 6, 7]
  gray_areas_resolved:
    - topic: "context type"
      decision: "greenfield — repo is an empty Nx/Angular scaffold; the existing process is manual Excel scoring, treated as the status-quo workaround"
    - topic: "pains in scope"
      decision: "all four: rule visible while scoring; feedback can't be forgotten; calculation errors; combining & publishing results"
    - topic: "competition phases in scope"
      decision: "both — remote qualification (Preliminary Report, Video, Final Report) and on-site finals tasks (to be re-checked against MVP size in Phase 3)"
    - topic: "scoring moment"
      decision: "live, during the run"
    - topic: "primary persona"
      decision: "normal judge"
    - topic: "access model"
      decision: "login; head judge invites judges (no open sign-up); judges only, no team access"
    - topic: "role separation"
      decision: "judges score only assigned tasks; task main judge reviews/corrects/approves own task; head judge sees all, assigns judges, publishes results; approved scores locked for normal judges"
    - topic: "approval workflow"
      decision: "each submission reviewed & approved by task main judge, then approved by head judge"
    - topic: "MVP size"
      decision: "commit to longer timeline (10 weeks after-hours); only cut accepted: export results instead of a publishing feature"
    - topic: "competition setup"
      decision: "head judge imports teams, tasks/scored items/rules and schedule with judge pairings from files, then edits in-app"
    - topic: "two finals judges on one team"
      decision: "task main judge decides the final value"
  frs_drafted: 18
  quality_check_status: accepted
---

# Shape Notes

## Seed idea

> i want to create application that will support european rover challange judges with judging competition. https://roverchallenge.eu/ before we were adding manually scores to excel sheets. I want to create application for that

## Vision & Problem Statement

European Rover Challenge judges score teams by typing points into a shared Excel workbook (`context/ERC2026 Scoring.xlsx`). Pain differs between tasks, but mostly: judges can't see the exact task description and the connection between each scored item and the rules while scoring, and they forget to add feedback. Scoring happens live, during the run. Calculated items (time deductions, mass bonus/penalty, waypoint distance formula, sample weight/length/depth bands, late-report penalties) and the roll-up into final results are maintained by hand.

Insight (as stated by user): the pain was visible every year; an application was never built only because there was never time to build it.

### Evidence from the current spreadsheet (confirmed in scope by user)

- 8 on-site task sheets (Science: Exploration, AstroBio, Sampling; Navigation: Traverse, Droning; Maintenance; Probing; Presentation) plus Additional Points; each scored item carries a rule ID (e.g. `O/SCI-010`, `O/PRB-020`), a max points / max penalty value, and its full description crammed into a header cell.
- Remote qualification phase: Preliminary Report, Video, Final Report — each item scored by two checkers with separate feedback, then averaged.
- Finals feedback completeness (≈25 qualified teams): Exploration 0/25, Presentation 2/24, AstroBio 6/25, Maintenance 7/25, Probing 9/25; Sampling, Traverse, Droning complete. Checker name missing in the same five tasks.
- Totals in the team summary sheet currently show `#VALUE!` errors.

## User & Persona

**Primary persona — Normal judge.** Scores teams live during a task run and writes feedback for them. Around 20 judges per edition. Needs to see the exact task description and the rule behind each scored item at the moment of scoring.

### Secondary personas

- **Task main judge** — responsible for one task.
- **Head judge** — oversees the competition as a whole.

## Success Criteria

First flow (as described by user):

1. Judge logs in.
2. Judge sees the next team they will judge — team name, origin, and minutes until it starts (e.g. Presentation in 12 minutes).
3. Judge can view the full schedule for the day, including who the other judge is for each team.
4. On the scoring screen, each scored item shows its rule ID, full description and max points / penalty; the judge enters raw measurements and the app computes the points; both assigned judges score independently; the score cannot be submitted without feedback.
5. Task main judge reviews and approves each submission.
6. Head judge approves.
7. Team totals and rankings update; final results are exported (no publishing feature in v1).

### Primary
- The first flow above is used to judge a real ERC edition, covering both the remote qualification phase and the on-site finals tasks.

### Secondary
- Judges prefer the app to the spreadsheet.

### Guardrails
- No lost scores: a score or feedback entered during a run is never lost, even if the connection drops at the Mars Yard.
- Calculated points always match the official rulebook formulas.
- Entering a team's score is not slower than in Excel today.
- Every change to an approved score records who changed it and when.

### Timeline budget
- mvp_weeks: 10

## Timeline acknowledgment

Acknowledged on 2026-11-30: 10-week MVP requires sustained dedication; user accepted. Only scope cut accepted: export results instead of a publishing feature. Cuts declined: finals-only, starting with 1–2 tasks, schedule loaded from a file.

## User Stories

### US-01: Judge scores a Probing run

- **Given** a judge assigned to the Probing task, with a team scheduled next
- **When** the team finishes its run and the judge enters measurements and feedback
- **Then** the app shows the calculated points for each rule item and accepts the submission for the task main judge to review

## Functional Requirements

### Competition setup
- FR-001: Head judge can import teams, tasks with their scored items and rules, and the schedule with judge pairings from files in a fixed import template defined by the app. Priority: must-have
  > Socrates: Counter-argument considered: "the Excel layout changes every year, so an importer becomes a yearly rewrite." Resolution: revised — the app defines its own fixed import template that the head judge fills in each year; the app does not parse the legacy scoring workbook.
- FR-002: Head judge can edit imported teams, tasks, scored items, rules and schedule in the app. Priority: must-have
  > Socrates: Counter-argument considered: "duplicates FR-001; editing rules mid-event could change approved scores." Resolution: kept — user: "we need ability to import rules from file, but still got ability to change them if something went wrong, or we change it."

### Access
- FR-003: Head judge can invite a judge by email and assign their role and tasks, and can also create or reset a judge's access on site without email. Priority: must-have
  > Socrates: Counter-argument considered: "email is unreliable on site — judges who never accepted the invite are stuck at the Mars Yard." Resolution: revised — head judge can also set up or reset access on the spot without email.
- FR-004: Judge can log in once on a device and stay signed in for the whole competition. Priority: must-have
  > Socrates: Counter-argument considered: "login slows judges down when a run is about to start." Resolution: revised — a judge stays signed in on their device for the whole event.

### Schedule
- FR-005: Judge can see the next team they will judge — name, origin, and minutes until it starts. Priority: must-have
  > Socrates: Counter-arguments considered: "schedules slip on site, so the countdown goes wrong" and "not needed to score". Resolution: kept as written.
- FR-006: Judge can view the full schedule for the day, including the other judge for each team. Priority: must-have
  > Socrates: Counter-argument considered: "a printed schedule already does this." Resolution: kept as written.

### Scoring
- FR-007: Judge can see each scored item's rule ID, title and max points / penalty while scoring, and open its full description on demand. Priority: must-have
  > Socrates: Counter-argument considered: "long descriptions (e.g. Presentation checklists) on a phone make scoring slower than Excel." Resolution: revised — short form (rule ID, title, max points) by default; full description expands on tap.
- FR-008: Judge can enter raw measurements (time, distance, mass, weight) and see the points the app calculates, and can override a calculated value. Priority: must-have
  > Socrates: Counter-argument considered: "edge cases the formula doesn't cover (partial completion, judges' discretion) need a manual override." Resolution: revised — judge can override calculated points.
- FR-009: Judge can submit a team's score only after writing feedback for every scored item where the team lost points. Priority: must-have
  > Socrates: Counter-argument considered: "forced feedback produces junk like 'ok' just to pass the check." Resolution: revised — feedback is required per item on every deduction, explaining why points were lost.
- FR-010: Each assigned judge can score a team independently of the other judge. Priority: must-have
  > Socrates: Counter-argument considered: "two full score sheets per team doubles judging effort when the main judge decides anyway." Resolution: kept as written.
- FR-011: Judge can score qualification items (Preliminary Report, Video, Final Report) as one of two checkers; the app averages the two, and a gap between them above a threshold triggers a third checker's review before the score is final. Priority: must-have
  > Socrates: Counter-argument considered: "averaging hides disagreement — 5 and 25 average to 15 unnoticed." Resolution: revised — a large gap triggers a third checker. Threshold value → Open Questions.

### Review & approval
- FR-012: Task main judge can review, correct, and approve submissions for their task — individually or in bulk — and decides the final value when the two finals judges' scores differ. Priority: must-have
  > Socrates: Counter-argument considered: "one main judge approving every submission, plus the head judge approving again, becomes a bottleneck." Resolution: revised — bulk approval (also for the head judge, FR-015).
- FR-013: Task main judge can view other tasks' results without changing them. Priority: must-have
  > Socrates: Counter-argument considered: "seeing scores elsewhere could bias the main judge in their own task." Resolution: kept as written.
- FR-014: Task main judge can see which assigned judges have not yet submitted scores for which teams in their task. Priority: must-have
  > Socrates: Counter-argument considered: "redundant with FR-009 — required feedback leaves only missing submissions." Resolution: revised — view narrowed to missing submissions.
- FR-015: Head judge can give the final approval on submissions (individually or in bulk) and change anything; every change to an approved score requires a written reason and notifies the task main judge. Priority: must-have
  > Socrates: Counter-argument considered: "silent overrides of approved scores undermine task judges' trust." Resolution: revised — reason required and task main judge notified.

### Results & audit
- FR-016: Judges can see team totals and rankings, which the app calculates. Priority: must-have
  > Socrates: Counter-argument considered: "live rankings visible to judges may bias scoring." Resolution: kept as written.
- FR-017: Head judge can export the final results in the format ERC publishes them (results table and feedback per team). Priority: must-have
  > Socrates: Counter-argument considered: "an export that doesn't match ERC's published format gets rebuilt by hand." Resolution: revised — export must match the published format. Exact format → Open Questions.
- FR-018: Head judge and task main judge can see who changed a score and when. Priority: must-have
  > Socrates: Counter-argument considered: "history is rarely read unless there's a dispute." Resolution: kept as written — disputes happen at ERC.

## Non-Functional Requirements

- Wi-Fi is expected at the venue, but a judge can enter and submit scores with no connection; submissions reach the jury automatically once the connection returns, and no entered score or feedback is lost.
- A judge can always tell whether their submission has reached the jury or is still waiting to sync.
- A judge can complete the full scoring flow on a phone screen.
- Head judge and task main judges can complete setup, approvals and export on a tablet or laptop.
- The interface and feedback are in English.
- Scores and feedback are not visible to anyone outside the jury before the head judge exports the final results.
- The only personal data stored is judges' names and email addresses, handled in line with GDPR.
- Results and feedback from past editions remain available from one edition to the next.

## Business Logic

The app calculates points from raw measurements using the rule formulas.

Each scored item in a task carries a rule (rule ID, description, max points / penalty, formula). The judge supplies raw measurements for the item as observed during the run — e.g. execution time, distance from a waypoint, rover or drone mass, sample weight, length or depth. Rules are imported by the head judge and can be changed in the app if something went wrong or the rules change.

The output is the points for each scored item and the team's task total. The judge encounters it on the scoring screen: entering a value immediately shows the calculated points, which the judge can override for cases the formula doesn't cover.

Supporting rules (from confirmed FRs): a submission is blocked until every item where the team lost points has feedback (FR-009); scores move from submitted → approved by the task main judge → approved by the head judge (FR-012, FR-015); two finals judges' scores are reconciled by the task main judge deciding the final value (FR-012); two qualification checkers' scores are averaged, with a third checker when the gap exceeds a threshold (FR-011).

## Access Control

Login required for every user. No open sign-up: the head judge invites each judge by email and assigns their role and tasks; the judge sets up their login from the invite. Competing teams do not access the app in the first version — it is internal to the jury. An unauthenticated visitor sees only the login screen.

Roles:

| Role | Can do |
| --- | --- |
| Normal judge | See and score only the tasks (or report sections) assigned to them; write feedback for those scores. Cannot change scores after the task main judge has approved them. |
| Task main judge | Everything a normal judge can do for their task; see all scores and feedback for their task; correct and approve each submission. Approval locks the submission for normal judges. Can view other tasks but cannot change results there. |
| Head judge | Can do anything: see and change every task, invite judges and assign roles and tasks, give the final approval on submissions, export final results. |

## Non-Goals

### Functional
- No publishing feature — final results are exported by the head judge; there is no public results page or publish step in v1.
- No team access — competing teams never log in; results and feedback reach them the way they do today.
- No document submission — teams do not upload reports or videos to the app; checkers score documents received through ERC's existing channel.
- No live public scoreboard — no leaderboard for spectators or the livestream.
- ERC only — not a general tool for other rover competitions or events; built around ERC's rules and tasks.
- No legacy Excel compatibility — the app does not read or write the old scoring workbook layout; it uses its own import template and export format.
- No in-app communication — no chat or messaging between judges, beyond notifying the task main judge when the head judge changes an approved score (FR-015).

### Non-functional
- No interface translations — English only.

## Product Framing

- product_type: web-app
- target_scale: { users: medium, qps: low, data_volume: small } — around 20 judges plus task main judges and head judge per edition (qps / data_volume not discussed; ballpark only)
- timeline_budget: { mvp_weeks: 10, hard_deadline: null, after_hours_only: true }
- Scale probe ("how would the domain rule change at 100x?"): skipped by user.

## Quality cross-check

Run on 2026-11-30 — all elements present (Access Control, Business Logic one-sentence rule, project artifacts, timeline-cost acknowledgment, Non-Goals). Status: accepted.

## Open Questions (running)

1. Are judges volunteers or domain experts, do they judge one task or several, and in what language should feedback be written? — Owner: user.
2. What score gap between the two qualification checkers triggers a third checker (FR-011)? — Owner: user.
3. What exact format must the final results export follow (FR-017)? — Owner: user.

## Forward: tech-stack

- Repository already contains an Nx workspace with an Angular (client-side, no SSR) app scaffold (`apps/erc-mission-control`) and Playwright e2e scaffold. Informational for tech-stack selection; not a PRD commitment.
