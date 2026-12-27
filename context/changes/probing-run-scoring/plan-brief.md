# Probing Run Scoring: Plan Brief

> Full plan: `context/changes/probing-run-scoring/plan.md`

## What & Why

Judges type points into a shared Excel sheet, without the rule in view, and forget feedback. This slice
lets a judge score a run on a phone: enter counts and time, see the points, explain deductions, submit.
It works with no network and never loses an entry silently.

## Starting Point

The import and editing store teams, tasks with rules, and runs with their judges. Nothing calculates
points and scores are closed in the rules.

## Desired End State

From home, a judge opens a run, scores it and sees whether it is saved on the device, waiting to sync,
sent to the jury or not accepted. The head judge decides what a rule change does to scores.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Drafts | On the device until submitted | The jury sees only finished scores | Plan |
| Refused score | Kept on the device, can be sent again | Firestore drops refused writes | Research |
| Rule change | Stored answer, applied on reading | Late scores are treated the same; evidence stays | Owner + Plan |
| Replaced judge | A late score is not accepted | Only assigned judges may write | Plan |
| Run with a score | Can't be deleted | The score would lose its run | Owner |
| Feedback | Every item below maximum, every penalty | Not for the time cut | Owner |

## Scope

**In scope:** scoring library, rules, head judge's decision, scoring screen, offline start.

**Out of scope:** approval, second judge's view, rankings, other tasks' formulas, install icons, deploy.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Scoring library | Points, gaps, rule-change answers | Points differ from the rulebook |
| 2. Security rules | Who may write which score | An open or too strict rule |
| 3. Decision | Keep or recalculate all | Scores change silently |
| 4. Scoring screen | The judge's flow and statuses | A refusal nobody sees |
| 5. No network | App opens offline | Stale worker script |
| 6. Reviews and docs | Gate, runbook | — |

**Prerequisites:** S-01, F-01, S-08 and S-09, all on `main`.

## Open Risks & Assumptions

- Emulated phones aren't real ones; the owner's airplane-mode drill stays open.
- A device whose storage is cleared loses drafts that were never submitted.
