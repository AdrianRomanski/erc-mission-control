---
date: 2026-12-27T11:57:15+01:00
researcher: adrian-romanski (with Claude Code)
git_commit: 75024e8efbe047ef34bdbf3da91059275ba0ed1a
branch: main
repository: erc-mission-control
topic: "Event-sized edits and access to existing competition data (test-plan Phase 1, risks #3 and #6)"
tags: [research, testing, firestore-rules, competition-import, competition-editing, auth]
status: complete
last_updated: 2026-12-27
last_updated_by: adrian-romanski (with Claude Code)
---

# Research: event-sized edits and access to existing competition data

## Research Question

From `change.md`, rollout Phase 1 of `context/foundation/test-plan.md`:

- **#3:** are direct requests by the wrong user, the wrong role, or at the wrong time refused, and how
  long does a removed role keep working? Existing data only; scores belong to Phase 3.
- **#6:** does an edit or import the size of a real event save completely, or change nothing and say so?
  Which production limits does the emulator not show?

## Summary

1. **No access hole was found in `firestore.rules`, but the tests would miss several.** I weakened one
   rule at a time in a scratch copy. Of 11 variants, 8 were caught by no access test, including "anyone
   may list teams" and "a user without a role may create the edition pointer".
2. **A removed or changed role keeps its access until its ID token is replaced or expires, about one
   hour at most.** Nothing in the repo revokes a session. Offline, the old role and cached schedule stay
   on the device with no time limit. No rules test can shorten this; it is a product decision (S-10).
3. **Event size works on the emulator through the app's own code.** With 124 teams, 12 tasks and 354
   runs (the app's cap), the import, a task rename and a judge change each saved completely. No
   committed test does this: the large tests use tiny documents and a batch, not the app's transaction.
4. **The 500-write limit no longer exists.** The production risks are the 20 rule lookups per commit,
   which hold only if repeated lookups are cached (documented as "may"), and the transaction size
   (10 MiB). The emulator accepted a 12 MB import, so only production can settle these.
5. **If production did refuse for size or lookups, nothing would be stored, but the message could
   mislead.** Too many lookups returns `permission-denied`, which the app reports as "Your account is
   not allowed".

## Detailed Findings

### A. Who can do what today

`firestore.rules` authorizes on the token's `role` claim only (lines 7-14):

| Data | Read | Write |
| --- | --- | --- |
| `config/currentEdition` | 3 judge roles | head judge creates or moves it, to an existing edition (21-27) |
| `editions/{id}` | 3 judge roles | head judge creates; then only `revision` + 1, current edition only (66-77) |
| `teams`, `schedule` | 3 judge roles | head judge, with the import or a revision-raising edit (78-82, 88-94) |
| `tasks` | 3 judge roles | as above, but no add or delete after import (83-87) |
| anything else, including scores | nobody | nobody (97-99) |

Two consequences of the design, by reading:

- "Past editions never change" depends on the pointer. The head judge may move it to any existing
  edition (allowed at `competition.spec.ts:168`), which makes that edition editable.
- The rules check no field shapes for teams, tasks or runs. The parser is the only check, so a head
  judge's direct request could store a malformed document. `fromStored` then throws for the whole
  competition (`stored-competition.ts:36-61`).

### B. What the existing rules tests catch

Method: scratch copy of the suite (62 tests, all pass on the unchanged rules), one change per run. "Not
caught" means that the only failure was the text comparison of `firestore.e2e.rules`
(`schedule.spec.ts:106-120`), which fails on any one-sided change and proves nothing about access.

| # | Weakened rule | Access test fails? | Exposure if it happened |
| --- | --- | --- | --- |
| M1 | import content: no head-judge check | no | none alone: creating the edition still needs the head judge |
| M2 | edit content: no head-judge check | no | none alone: raising `revision` still needs the head judge |
| M3 | edit content: no current-edition check | no | none alone: same reason |
| M4 | edition update: no current-edition check | no | head judge could raise a past edition's `revision` |
| M5 | edition update: no head-judge check | no | **anyone could raise `revision`, making saves collide** |
| M6 | M2 + M5 | yes (8 edit tests) | anyone could edit |
| M7 | anyone may list runs | yes (`schedule.spec.ts`, no role claim) | schedule leak |
| M8 | anyone may list teams | no | **team list leak** |
| M9 | signed-in user may create the pointer | no | **a user without a role could set it whenever an edition exists without a pointer** |
| M10 | `createdAt` not checked | no | wrong audit time |
| M11 | M3 + M4 | yes | past editions editable |

M1-M3 are missed because each check has a second one behind it. That is good protection, but the suite
can't tell when one layer goes.

Cells with no test at all (inspected: the three specs in `apps/firestore-rules-tests/src/`):

- **Lists** of teams, tasks, editions and config, for any actor. Schedule lists by signed-out and
  unknown-role users.
- **Collection-group queries.** Denied by reading, since no rule matches them.
- **Writes by signed-out, no-role and unknown-role users** to `editions/**` or the pointer.
- **Reads of the current edition's** document and content. The test titled "current and past" reads the
  pointer and the past edition only (`competition.spec.ts:95-97`).
- **The first import**, when no pointer exists. Both the rules suite and the e2e always seed one. This is
  the state production was in after the 22 December deploy.
- **A malformed `role`** claim (list, number) against the rules.
- **An edit after another import moved the pointer.**

Existing negatives that pass for a weaker reason than their name says:

- `schedule.spec.ts:97` (no role writes a run): the edition is missing, so it would pass without any role
  check.
- `competition.spec.ts:148-149` (past edition update, delete): no `revision` is raised, so the current
  edition would refuse them too.

### C. Losing a role

- **Only path today:** `tools/seed-judges/seed-judges.ts`. `role: null` removes the claim (166-169). A
  judge missing from the file is untouched (158). Nothing in `apps`, `libs` or `tools` disables, deletes
  or revokes.
- **Server:** the ID token is stateless and [lasts one hour](https://firebase.google.com/docs/auth/admin/manage-sessions).
  New claims arrive [with a new token](https://firebase.google.com/docs/auth/admin/custom-claims). The
  rules can't tell that the role was removed in between.
- **Online client:** the role is re-read when the token changes (`auth-session.ts:75-77`). Nothing forces
  a refresh (`auth-gateway.ts:32-35`). Guards run on navigation only (`auth.guards.ts:6-50`).
- **Offline client:** the role falls back to `localStorage` with no expiry (`auth-session.ts:191-199`).
  Accepted earlier: `lessons.md`, "Cached role is a UI hint".
- **After sign-out:** the role key is removed (`auth-session.ts:139-149`), but the Firestore cache isn't
  cleared, so the schedule, with judges' names and emails, stays in the browser profile. That another
  user would see it on screen is inferred, not tested.
- **Contradiction in earlier plans:** `judge-sign-in/plan-brief.md:59` accepts the delay "until S-10 adds
  a forced refresh", but S-10 in `roadmap.md:227-238` doesn't mention refresh, removal or revocation.

What rules tests can prove: a token without the role, or with the new role, is refused. They can't prove
how fast a real token changes. The rules would need a stored revocation time or role for that.

### D. Event size

| Measure | Value | Source |
| --- | --- | --- |
| Teams, tasks, items, runs in the 2026 import file | 124, 12, 158, 0 | counted in `context/private/`; test data, no runs yet |
| Most items in one task; longest description | 24; 519 characters | same |
| App's cap on teams + tasks + runs | 490 | `competition.ts:246` |
| Runs that fit beside 124 teams and 12 tasks | 354 | derived: 490 - 136 |
| On-site runs, rough estimate | about 200 | about 25 finalists x 8 tasks, from the PRD |

- **Biggest edits:** renaming a task or changing a judge rewrites every run that carries the copy
  (`competition-edit.ts:409-429`). For a real event that is about 25 runs for a task. The cap of 354 is
  the worst case.
- **Cap risk:** one run per team for all 124 teams in 3 qualification stages would be 372 runs and would
  not fit. Whether qualification is ever scheduled is unknown.

**Scratch run** with the real gateways, `runTransaction`, the production rules file and the emulator:

| Operation | Result | Time |
| --- | --- | --- |
| Import 124 / 12 / 354 | all stored, pointer moved | 2.6-2.9 s |
| Rename a task used by 354 runs | saved, all 354 runs updated | 1.3 s |
| Change a judge on 354 runs | saved, all 354 runs updated | 1.0 s |
| The same import as `judge` | `permission-denied`, nothing stored, no pointer | 0.8 s |
| The same rename as `judge` | `permission-denied`, `maybeStored` false, nothing stored | 0.6 s |
| One task over 1 MiB | `invalid-argument`, nothing stored, pointer unmoved | 0.2 s |
| 24 tasks x 100 items x 5,000 characters (about 12 MB) | **accepted** | 0.5 s |

The last two rows show that the parser's limits don't guarantee a storable file:

- 100 items with 5,000 two-byte characters and 300-character titles exceed one document, although the
  comment at `competition.ts:247` says the item cap prevents that.
- About 20 full tasks exceed 10 MiB.

The 2026 file is far below both: its largest task holds 4,557 bytes of text.

### E. Production limits compared with the emulator

Official pages, checked 2026-12-27:

| Limit | Production | Emulator |
| --- | --- | --- |
| Writes per commit | [no limit since March 2023](https://docs.cloud.google.com/firestore/docs/release-notes); was 500 | none seen |
| Rule lookups per commit | [20; over it is a permission error](https://firebase.google.com/docs/firestore/quotas). "Some" may be cached | enforces 20 for different documents, caches repeats (`competition-editing/reviews/plan-review.md:85-86`) |
| Rule expressions | 1,000 per request; not stated whether per document or commit | reported as enforced; not checked here |
| Transaction size | [10 MiB on Standard edition](https://firebase.google.com/docs/firestore/manage-data/transactions), index entries included; the quotas page says 18 MiB per request | accepted about 12 MB |
| Document size | 1 MiB | enforced |
| Transaction time | 270 s, 60 s idle | not checked |

- Google says the emulator ["does not enforce all limits"](https://firebase.google.com/docs/emulator-suite/connect_firestore)
  and names oversized transactions.
- **Lookup caching is the main unknown.** An edit looks up only two documents, the pointer and the
  edition, but does so for every write: three lookups per team or run (`firestore.rules:43-53`). Without any
  caching across the commit, 20 lookups would run out after about 6 documents, so even renaming a team
  with 8 runs would fail.
- No competition had been imported in production by the last entry in `deploy-plan.md`, so there is no
  production evidence.

### F. All or nothing, and says so

- **Storage:** import and edit are each one transaction (`competition-gateway.ts:58`,
  `competition-edit-gateway.ts:204`), so a refusal stores nothing. Confirmed above for refused and
  oversized writes.
- **Edit messages:** the gateway separates "nothing was saved" from "couldn't be confirmed"
  (`competition-edit-gateway.ts:70-77, 166-175`), and gives up after 20 s (line 80).
- **Import messages:** every failure is retried under the same edition id, so it can't import twice
  (`competition-import.ts:122-127`). The import has **no timeout**; a stalled connection may leave it on
  "importing".
- **Misleading cause:** `permission-denied` always reads as an account problem
  (`competition-import.ts:157-158`, `failureMessage` in `competition-edit.ts`). After a lookup limit,
  "sign in again and retry" can't help.
- **SDK:** it doesn't retry `permission-denied` or `invalid-argument`, and does retry
  `resource-exhausted`, `unavailable` and `aborted` (installed `@firebase/firestore` 4.21.0).
- **Existing atomicity checks:** the offline-import e2e checks edition ids only
  (`competition-import.spec.ts:86`). No rules test reads data back after a refusal. Lost answers are
  tested only against a mock.

## Adding the tests here

- **Rules tests** go in `apps/firestore-rules-tests/src/`, run by `npx nx test firestore-rules-tests`.
- **The real gateways can run in that kind of suite.** The scratch run needed four things:
  `import '@angular/compiler'`, two aliases for `@erc-mission-control/data-access` and `/firestore`, an
  `Injector` that provides `FIRESTORE` from `authenticatedContext(...).firestore()`, and a longer timeout.
  No browser and no app build were needed.
- **Nx cache trap:** the target lists only four library files as inputs
  (`apps/firestore-rules-tests/project.json`). The gateways, `competition-edit.ts` and
  `stored-competition.ts` must be added, or a change to them returns a stale pass.
- **Ports:** the suite uses the default ports from `firebase.json`, like the development emulators, so both
  can't run at once.
- **Generated runs must not cross midnight**, or the parser refuses the edit. My first fixture did this.
- **`assertFails` accepts any permission error.** Pair each refusal with an allowed request that differs
  in one factor, and read the data back.

## Code References

- `firestore.rules:21-95` - all access to existing competition data
- `apps/erc-mission-control/src/app/competition/competition-gateway.ts:56-77` - import transaction
- `apps/erc-mission-control/src/app/competition/competition-edit-gateway.ts:139-235` - save and commit
- `libs/data-access/src/lib/competition.ts:245-250, 478-493` - size caps
- `apps/firestore-rules-tests/src/competition.spec.ts:119-126, 278-299` - current large-write tests

## Historical Context

- `context/changes/competition-editing/reviews/plan-review.md:79-90` (F6) raised the lookup-caching
  question. Still open.
- `context/deployment/deploy-plan.md`, S-09 rollout step 2, already asks for one real rename and rename back. That is the cheapest production check. Not yet run.
- `tools/seed-schedule/seed-schedule.ts:262` says "One batch holds 500 writes". Outdated, harmless.

## Input for the plan

Settled:

- Rules tests cover #3: fill the gaps in B, then re-run the weakened rules M5, M8, M9 and M10 as the
  acceptance check.
- One suite with the real gateways covers the emulator half of #6, using realistic documents and
  reading everything back.
- Production limits stay with Phase 4 and the S-09 rollout step. An emulator pass must not be reported
  as proof of them.

Decisions for the owner:

1. **Is about an hour of access after a role is removed acceptable?** If not, S-10 needs forced refresh or
   a revocation check in the rules. Either way, S-10 should state it.
2. **Should the messages change** so that a refused large save doesn't blame the account, and should the
   import get a timeout? This is app code, beyond a test-only change.
3. **Should the parser refuse files over the byte limits?** Also app code; the 2026 file is nowhere near.
4. **Should sign-out clear the cached schedule?** It holds judges' names and emails on shared devices.

## Open Questions

- Does production cache rule lookups across a whole commit, and does the 1,000-expression limit apply per
  document or per commit? Undocumented; needs production or a staging project.
- Does an open listener stop when its token expires or the role is removed? Undocumented and untested.
- How many runs will the 2027 schedule have, and will qualification be scheduled?
