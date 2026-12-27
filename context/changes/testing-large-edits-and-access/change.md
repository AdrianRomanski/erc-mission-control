---
change_id: testing-large-edits-and-access
title: Test event-sized edits and access to existing competition data
status: impl_reviewed
created: 2026-12-27
updated: 2026-12-27
archived_at: null
---

## Notes

Open a change folder for rollout Phase 1 of context/foundation/test-plan.md: "Large edits and current access".
Risks covered: #3 (a signed-in user bypasses the screens to read or change data they shouldn't, or keeps access after losing their role), #6 (an event-sized edit or import works on the emulator but fails on real Firestore).
Test types planned: integration + security rules.
Risk response intent:
- #3: prove that direct requests by the wrong user, the wrong role, or at the wrong time are refused. This phase covers existing data only; score access belongs to Phase 3.
- #6: prove that an edit the size of a real event saves completely, or changes nothing and says so. Do not assume the emulator has production's limits.
After creating the folder, follow the downstream continuation rule: suggest /10x-research next, with these risks as the brief.
