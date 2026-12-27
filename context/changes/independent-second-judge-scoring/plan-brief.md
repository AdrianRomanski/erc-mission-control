# Independent Second-Judge Scoring: Plan Brief

> Full plan: `context/changes/independent-second-judge-scoring/plan.md`

## What & Why

Two judges score every team, and each must reach their own verdict (FR-010). S-02 built the separate
scores. This slice proves the separation with two real judges and tells the judge about it.

## Starting Point

A score belongs to one judge and one run, on the server and on the device. The scoring page doesn't
mention the second judge, and no browser test has two of them.

## Desired End State

Both judges of a run submit in any order, also after an outage or on the same device. Neither sees,
changes or blocks the other's score, and the page says so.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Storage and rules | Unchanged | The score id already separates judges | Research |
| On the page | Name the other judge, say that scores are separate | Judges know what to expect | Plan |
| Whether the other one submitted | Not shown | It could sway a judge; FR-014 gives it to the main judge | Plan |

## Scope

**In scope:** tests of two scores for one run, a line on the scoring page, two judges in the e2e.

**Out of scope:** comparing or approving scores, main judges reading them, a third checker, deploy.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Rules tests | Two scores side by side | — |
| 2. Scoring page | The other judge's name | A line that is wrong for a single judge |
| 3. Two judges in a browser | Proof on both engines | A leak on a shared device |
| 4. Reviews and docs | Gate, roadmap | — |

**Prerequisites:** S-02, on `main`.

## Open Risks & Assumptions

- A task main judge may be one of the two judges. S-11 decides what they see before submitting.

## References

- `context/changes/independent-second-judge-scoring/research.md`
