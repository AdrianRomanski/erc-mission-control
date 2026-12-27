<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Large Edits and Current Access Tests

- **Plan**: context/changes/testing-large-edits-and-access/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-27
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 7 observations

All eight are fixed. F1-F4 were fixed during the review, F5-F8 in triage. None was a hole in
`firestore.rules` or the app.

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | PASS (after F1-F3) |
| Scope Discipline | PASS |
| Safety & Quality | PASS (after F1, F5-F8) |
| Architecture | PASS |
| Pattern Consistency | PASS |
| Success Criteria | PASS |

## Success criteria

| Step | Result |
|------|--------|
| 1.1, 2.1 Rules suite, uncached | PASS after triage, 112 tests |
| 1.2, 2.2 Type-check | PASS after triage |
| 1.3 Weakened rules M4, M5, M8, M9, M10 | PASS, re-run at `8cdde6f`: each fails at least one access test |
| 1.4 Lint | PASS after triage |
| 2.3 Runs left out of an edit | PASS during Phase 2; not repeated |
| 2.4 Changed gateway invalidates the cache | PASS during Phase 2; repeated in triage for the tsconfig files (F7) |
| 3.1 Full CI gate | PASS locally before `1f81493`, and on GitHub up to `2f74190`. Not re-run in full after triage |
| 3.2 Owner read §6.1 and §6.2 | Confirmed by the owner. §6.2 gained the revision note (F1) afterwards, at the owner's request |

## Findings

### F1 — Judges' edits were tried only with a revision raise

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/firestore-rules-tests/src/competition.spec.ts:310
- **Detail**: Only the head judge may raise the revision, so a judge's whole batch was refused whatever the team, task or run rule said. In scratch copies, rules that let a task main judge update teams, tasks or runs passed all access tests. The old schedule tests caught the one for runs, so Phase 1 had lost that check.
- **Fix**: Also try each edit without the revision raise, and warn about it in test-plan §6.2.
- **Decision**: FIXED (`1d58cb0`, `2f74190`). All three weakened rules now fail access tests.

### F2 — No test for an outsider adding or deleting one task

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: apps/firestore-rules-tests/src/competition.spec.ts:372
- **Detail**: The plan lists tasks among what outsiders can't create or delete. Only the head judge was tried.
- **Fix**: Try both writes as every other user, with and without the revision.
- **Decision**: FIXED (`3fe72cc`). A rule that lets a task main judge do it now fails a test.

### F3 — The plan says judges can list the pointer

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/testing-large-edits-and-access/plan.md (Phase 1, contract)
- **Detail**: The rules open only the document `config/currentEdition`, so nobody can list `config`. The plan was wrong, not the rules.
- **Fix**: Correct it in a plan addendum and test the refusal for judges too.
- **Decision**: FIXED (`3fe72cc`)

### F4 — Misleading test title

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: apps/firestore-rules-tests/src/competition.spec.ts:257
- **Detail**: "also with the next revision" described a test that tries only that case.
- **Fix**: Drop "also".
- **Decision**: FIXED (`3fe72cc`)

### F5 — A lost task order goes unnoticed at event size

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/firestore-rules-tests/src/competition-size.spec.ts:79
- **Detail**: The generated task ids sort in sheet order, which is also the order Firestore returns them in. In a scratch copy whose import stored no `order`, all 7 size tests passed, so "stores all of it" claims too much. The reviewer found unit specs that cover the order in both gateways.
- **Fix**: Number the generated task ids in reverse, and adjust `BUSY_TASK`.
- **Decision**: FIXED via Fix now. An import that stores no order now fails 3 size tests.

### F6 — Two pointer conditions have no test

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: firestore.rules:24, firestore.rules:49
- **Detail**: Two weakened rules passed every access test in scratch copies: a pointer with extra fields or a name that isn't text, and editing any edition while no pointer exists. Both concern only the head judge. Test-plan §6.2 step 4 names "no current edition" as a case to cover.
- **Fix**: Add a refused pointer write with an extra field, one with a number as the name, and a refused edit after `removePointer()`.
- **Decision**: FIXED via Fix now. Each weakened rule now fails an access test.

### F7 — TypeScript settings of the app and library aren't cache inputs

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: apps/firestore-rules-tests/project.json:11
- **Detail**: Vitest compiles the gateways and the library with their own tsconfig files. A changed `apps/erc-mission-control/tsconfig.app.json` or `libs/data-access/tsconfig.lib.json` still returned the cached pass in a scratch clone. `tsconfig.base.json` is covered: Nx re-ran the suite after a changed `target`.
- **Fix**: Add `apps/erc-mission-control/tsconfig*.json` and `libs/data-access/tsconfig*.json` as inputs, and name them in test-plan §6.1.
- **Decision**: FIXED via Fix now. A changed app or library tsconfig now re-runs the suite.

### F8 — Nobody sees CI getting close to the timeout

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md, §6.1 step 5
- **Detail**: The step says to raise the timeout if CI gets close to it, but the CI log hides the output of successful tasks, so the first sign would be a red build. The margin looks wide: locally an import takes about 3 s of 30 s, and an edit 1-3 s of the app's 20 s.
- **Fix**: Reword the step: if a size test times out in CI, raise the timeout; don't shrink the data.
- **Decision**: FIXED via Fix now.
