# Large Edits and Current Access Tests Implementation Plan

## Overview

Rollout Phase 1 of `context/foundation/test-plan.md`: prove that existing competition data refuses the
wrong user (risk #3), and that an event-sized import or edit saves completely or changes nothing
(risk #6). Tests only: the app and `firestore.rules` don't change.

## Current State Analysis

- The rules suite has 62 passing tests, but 8 of 11 deliberately weakened rules were caught by no access
  test (`research.md`, section B).
- Untested: writes by signed-out, no-role and unknown-role users; most lists; collection-group queries;
  reads of the current edition; the first import with no pointer; edits after another import.
- The large tests write 492 and 491 tiny documents with a batch
  (`apps/firestore-rules-tests/src/competition.spec.ts:119-126, 278-299`). None uses the app's own
  transaction or reads the data back.

## Desired End State

A weakened access rule that has an effect on its own makes an access test fail. A competition of 124
teams, 12 tasks and 354 runs goes through the app's real import and edit code on the emulator, and every
document is read back. `test-plan.md` §6.1 and §6.2 say how to add more such tests.

### Key Discoveries:

- The real gateways run in Vitest without a browser: `import '@angular/compiler'`, two aliases, and an
  `Injector` that provides `FIRESTORE`. Proven in a scratch run (`research.md`, "Adding the tests here").
- `tsconfig.base.json` already maps the `@erc-mission-control/data-access` paths, so only the Vitest
  config needs aliases.
- The Nx target lists four library files as cache inputs (`apps/firestore-rules-tests/project.json`). New
  imports must be added, or a changed file returns an old pass.
- `assertFails` accepts any permission error, so a refusal can pass for the wrong reason.

## What We're NOT Doing

- Proving production limits (20 rule lookups per commit, 10 MiB). That stays with the S-09 rollout rename
  (`context/deployment/deploy-plan.md`) and test-plan Phase 4.
- Score access: test-plan Phase 3.
- App changes: the misleading "not allowed" message, an import timeout, byte limits in the parser, and
  clearing the cached schedule at sign-out. Each is a separate change.
- Shortening the time a removed role keeps working. Up to about an hour is accepted for now; S-10 owns it.
- Catching weakened rules M1-M3 (`research.md`, section B). A second check blocks each of them, so no
  request can show the difference.
- New CI gates, or an automated mutation-testing tool.

## Implementation Approach

Extend the existing rules suite, the cheapest layer that runs the real rules. Pair each refusal with an
allowed request that differs in one factor. Size tests use the app's gateways instead of copying their
writes, so a change to the app's transaction is tested too.

## Critical Implementation Details

- **Isolation:** spec files share one emulator and clear it, so the new file must keep
  `fileParallelism: false` and seed its own data.
- **Fixture:** generated runs must not cross midnight, or `applyEdit` refuses the edit. Teams, tasks and
  judges use made-up names and `example.test` emails.
- **Weakened-rule checks:** run them only in a scratch copy, on other emulator ports, never by editing the
  repo's rules. Ignore the `firestore.e2e.rules` copy test, which fails on any one-sided change.
- **Long checks:** split independent ones into parallel runs with separate ports.

## Phase 1: Refuse the wrong user

### Overview

Close the access gaps for existing competition data.

### Changes Required:

#### 1. Competition rules tests

**File**: `apps/firestore-rules-tests/src/competition.spec.ts`

**Intent**: Cover every outsider, lists, and the wrong time, and make weak refusals meaningful.

**Contract**:

- Outsiders are: signed out, no role, unknown role (`admin`), and a malformed role (a list and a number).
- Outsiders can't get, list, create, update or delete the edition, teams, tasks, runs or pointer. The three
  judge roles can get and list them, in the current and the past edition.
- Collection-group queries on `teams`, `tasks` and `schedule` are refused for every role.
- Raising `revision` alone is refused for everyone but the head judge, and refused for the head judge on
  a past edition. The head judge raising it on the current edition is the allowed twin.
- With no pointer, an outsider can't create one to an existing edition; the head judge's first import
  succeeds.
- A client-supplied `createdAt` is refused.
- After another import moves the pointer, an edit to the previous edition with the right next revision is
  refused.
- The past-edition update and delete tests raise `revision`, so only the edition being past can refuse
  them.

#### 2. Schedule rules tests

**File**: `apps/firestore-rules-tests/src/schedule.spec.ts`

**Intent**: Refuse the day query for signed-out and unknown-role users. Make the write refusals depend on
the role, not on missing data.

**Contract**: The write test seeds an edition and the pointer, sends the next `revision` with each write,
and expects refusal for `judge` and `taskMainJudge` with the head judge as the allowed twin. The
`firestore.e2e.rules` copy test stays as it is.

### Success Criteria:

#### Automated Verification:

- The rules suite passes uncached: `npx nx test firestore-rules-tests --skip-nx-cache`
- The specs type-check: `npx tsc --noEmit -p apps/firestore-rules-tests/tsconfig.json`
- Weakened rules M4, M5, M8, M9 and M10 each fail an access test in a scratch copy
- Lint passes: `npx nx lint firestore-rules-tests`

---

## Phase 2: Save an event-sized competition

### Overview

Run the app's import and edit code at event size against the real rules.

### Changes Required:

#### 1. Suite setup

**Files**: `apps/firestore-rules-tests/vitest.config.mts`, `apps/firestore-rules-tests/project.json`

**Intent**: Let the suite import the gateways, and re-run it when they or their library change.

**Contract**: Vitest aliases for `@erc-mission-control/data-access/firestore` (listed first) and
`@erc-mission-control/data-access`. Cache inputs gain `libs/data-access/src/**/*`,
`libs/data-access/firestore/src/**/*`, and `competition-gateway.ts` and `competition-edit-gateway.ts` in
`apps/erc-mission-control/src/app/competition/`.

#### 2. Event-size tests

**File**: `apps/firestore-rules-tests/src/competition-size.spec.ts` (new)

**Intent**: Prove that large writes are complete or absent.

**Contract**:

- A generator builds a valid `Competition`: 124 teams, 12 tasks, 354 runs with two judges each. Item
  counts and description lengths match the real file's scale (up to 24 items, about 500 characters). The
  total equals `MAX_DOCUMENTS`, asserted so that a changed cap is noticed.
- Import: the stored teams, tasks and runs, read back through `CompetitionEditGateway.load()`, equal the
  generated competition, and the pointer names the edition.
- Renaming the task used by all runs, and changing a judge on all runs, each return `saved`, raise
  `revision` by one and appear in all 354 runs.
- As `judge`, the same import leaves no edition, content or pointer change. The same edit throws a
  `SaveError` with code `permission-denied` and `maybeStored` false, and leaves the data unchanged.
- An import with one task over 1 MiB is refused with `invalid-argument` and stores nothing. A comment says
  that this doesn't prove the 10 MiB limit, which the emulator ignores.
- Reads that check for absence bypass the rules. Large tests use a 30 s timeout, as the suite does today.

### Success Criteria:

#### Automated Verification:

- The rules suite passes uncached with the size tests: `npx nx test firestore-rules-tests --skip-nx-cache`
- The specs still type-check: `npx tsc --noEmit -p apps/firestore-rules-tests/tsconfig.json`
- Leaving runs out of the edit's commit in a scratch copy makes the size tests fail
- A changed gateway file invalidates the cached test result

---

## Phase 3: Write down how

### Overview

Turn both patterns into cookbook entries, and run the full gate.

### Changes Required:

#### 1. Cookbook

**File**: `context/foundation/test-plan.md`

**Intent**: Fill §6.1 and §6.2, and add this phase's notes to §6.6. Sections 1-5 stay as they are, except
the Phase 1 status, which `/10x-test-plan` owns.

**Contract**: Each entry gives location, naming, reference test and run command. §6.1 says what the
emulator can't prove. §6.2 requires an allowed twin for each refusal. §6.6 records that a removed role
keeps working for up to about an hour, for S-10.

### Success Criteria:

#### Automated Verification:

- The full CI gate passes: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- The owner has read §6.1 and §6.2 and could add a test from them

---

## Testing Strategy

The change is tests, so its own check is whether they fail when they should: weakened rules in Phase 1,
and a broken edit and a changed cache input in Phase 2. All scratch copies stay outside the repo.

## Performance Considerations

The size tests add roughly 10 seconds locally, and more on the CI runner. If they come near 30 s in CI,
raise that file's timeout; don't shrink the data.

## Addendum (2026-12-27, from the implementation review)

- Phase 1 says the judge roles can list the pointer. They can't, and needn't: the rules open only the
  document `config/currentEdition`, so listing `config` is refused for everyone. The tests now say so.
- Judges' edits are also tried without the next `revision`. With it, the edition's rule refuses the whole
  batch and hides a gap in the rule for teams, tasks or runs.

## References

- Research: `context/changes/testing-large-edits-and-access/research.md`
- Strategy: `context/foundation/test-plan.md` §2 (risks #3, #6), §3 Phase 1
- Existing pattern: `apps/firestore-rules-tests/src/competition.spec.ts:179-223`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Refuse the wrong user

#### Automated

- [x] 1.1 The rules suite passes uncached: `npx nx test firestore-rules-tests --skip-nx-cache` — dc05dbb
- [x] 1.2 The specs type-check: `npx tsc --noEmit -p apps/firestore-rules-tests/tsconfig.json` — dc05dbb
- [x] 1.3 Weakened rules M4, M5, M8, M9 and M10 each fail an access test in a scratch copy — dc05dbb
- [x] 1.4 Lint passes: `npx nx lint firestore-rules-tests` — dc05dbb

### Phase 2: Save an event-sized competition

#### Automated

- [x] 2.1 The rules suite passes uncached with the size tests: `npx nx test firestore-rules-tests --skip-nx-cache` — 1c08dc1
- [x] 2.2 The specs still type-check: `npx tsc --noEmit -p apps/firestore-rules-tests/tsconfig.json` — 1c08dc1
- [x] 2.3 Leaving runs out of the edit's commit in a scratch copy makes the size tests fail — 1c08dc1
- [x] 2.4 A changed gateway file invalidates the cached test result — 1c08dc1

### Phase 3: Write down how

#### Automated

- [x] 3.1 The full CI gate passes: `npx nx run-many -t lint test build e2e` — 1f81493

#### Manual

- [x] 3.2 The owner has read §6.1 and §6.2 and could add a test from them — 1f81493
