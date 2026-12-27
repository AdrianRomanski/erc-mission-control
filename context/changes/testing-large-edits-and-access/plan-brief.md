# Large Edits and Current Access Tests — Plan Brief

> Full plan: `context/changes/testing-large-edits-and-access/plan.md`
> Research: `context/changes/testing-large-edits-and-access/research.md`

## What & Why

Add tests that prove existing competition data refuses the wrong user, and that an event-sized import or
edit saves completely or changes nothing. This is Phase 1 of the test plan (risks #3 and #6).

## Starting Point

No access hole was found in the security rules, but the tests missed 8 of 11 deliberately weakened rules.
The large-write tests use tiny documents and don't run the app's own import and edit code.

## Desired End State

Weakening an access rule in a way that has an effect makes an access test fail. A full-size competition
goes through the app's real code on the emulator and is read back. The test plan's cookbook explains how
to add more.

## Key Decisions Made

| Decision | Choice | Why | Source |
| --- | --- | --- | --- |
| Scope | Tests only | App changes found on the way deserve their own changes | Plan |
| Test layer | Existing rules suite on the emulator | Cheapest layer that runs the real rules | Research |
| Size tests | The app's real gateways | Copied writes would miss a change in the app | Research |
| Data size | 124 teams, 12 tasks, 354 runs | The most the app accepts beside the 2026 teams and tasks | Plan |
| Removed role | Up to about an hour of access accepted for now | Needs product work in S-10, not a test | Plan |
| Production limits | Not covered here | The emulator doesn't enforce them all | Research |

## Scope

**In scope:**

- Access tests for signed-out, no-role, unknown-role and malformed-role users, lists, the first import, and
  edits after another import
- Full-size import, task rename and judge change; the same attempts refused
- Cookbook entries §6.1, §6.2 and notes in §6.6

**Out of scope:**

- Production limits and score access (later test-plan phases)
- The misleading "not allowed" message, an import timeout, byte limits, clearing the cache at sign-out
- New CI gates

## Architecture / Approach

Everything stays in `apps/firestore-rules-tests`. Phase 1 extends its two competition specs and pairs each
refusal with an allowed twin. Phase 2 adds one spec that runs the app's gateways against the emulator, with
path aliases and wider Nx cache inputs.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Refuse the wrong user | Access gaps closed | A refusal that passes for the wrong reason |
| 2. Save an event-sized competition | Real import and edit at full size | An old cached pass, or slow CI |
| 3. Write down how | Cookbook entries and the full gate | Overstating what the emulator proves |

**Prerequisites:** Java 21+, and no development emulator running (same ports).
**Estimated effort:** 1-2 sessions across 3 phases.

## Open Risks & Assumptions

- Production may count rule lookups differently, so a large edit could still fail there. The rename in the
  S-09 rollout is the check.
- The 2027 schedule is assumed to fit within 354 runs.

## Success Criteria (Summary)

- Each rule weakening that has an effect on its own (M4, M5, M8, M9, M10) is caught by an access test.
- A full-size import and edit are complete when read back, and refused ones leave no trace.
- The full CI gate passes.
