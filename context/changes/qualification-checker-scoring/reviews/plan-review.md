<!-- PLAN-REVIEW-REPORT -->
# Plan Review: Qualification Checker Scoring

- **Plan**: `context/changes/qualification-checker-scoring/plan.md`
- **Mode**: Deep
- **Date**: 2026-12-28
- **Verdict**: REVISE -> SOUND (all findings fixed in plan)
- **Findings**: 2 critical, 1 warning, 0 observations

## Verdicts

| Dimension | Verdict |
|---|---|
| End-State Alignment | PASS |
| Lean Execution | PASS |
| Architectural Fitness | PASS |
| Blind Spots | FAIL -> PASS (after fixes) |
| Plan Completeness | WARNING -> PASS (after fixes) |

## Grounding

Grounding: 6/6 paths ✓, 6/6 symbols ✓, brief↔plan ✓

## Findings

### F1 — 3rd checker silently dropped on `/competition/edit` round-trip

- **Severity**: ❌ CRITICAL
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Blind Spots
- **Location**: Phase 1 — `competition.ts` & `competition-edit.ts`
- **Detail**: `runCells`, `toSheets`, `readJudges`, `replaceJudge`, and `runRefusal` only handle Judges 1 and 2. Any edit to a team, task name, or judge on a 3-judge qualification run would silently overwrite `judges`/`judgeEmails` in Firestore and delete Judge 3.
- **Fix**: Add optional `Judge 3 email` and `Judge 3 name` columns to `TEMPLATE.schedule.columns` and flat `ADDED_LATER`, and extend `readJudges`, `runCells`, `replaceJudge`, `runRefusal`, and `judgeProblem` to loop `[1, 2, 3]`.
- **Decision**: FIXED

### F2 — `competitionChanges` ignores `qualification` changes and `ADDED_LATER` shape

- **Severity**: ❌ CRITICAL
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Completeness
- **Location**: Phase 1 & Phase 3 — `competition-edit.ts`, `competition.ts`, `edit-fields.ts`
- **Detail**: `competition-edit.ts:450` only emits task updates when `rulesChanged || old.name !== task.name`, so toggling `qualification` would report "Nothing to change". Also `ADDED_LATER` is a flat `readonly TemplateColumn[]` array, not an object with `.tasks`.
- **Fix**: Check `old.qualification !== task.qualification` in `competitionChanges`, append `'qualification'` (and `'judge3Email'`, `'judge3Name'`) to the flat `ADDED_LATER` array, and add a `tasks.qualification` field/help entry in `edit-fields.ts`.
- **Decision**: FIXED

### F3 — Qualification runs dated today duplicate in `TodaySchedule` and "Your next team"

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Blind Spots
- **Location**: Phase 3 — `schedule.ts`, `today-schedule.ts`, `qualification-assignments.ts`
- **Detail**: `ScheduleGateway.watchSlots` returns all schedule slots starting today regardless of task type, so a qualification run with today's date would appear in both `TodaySchedule` (and "Your next team" countdown) and `<app-qualification-assignments>`.
- **Fix**: Store `qualification: boolean` on `StoredSlot` (`toStoredSlot`), filter out `slot.qualification` in `TodaySchedule`, and ensure `<app-qualification-assignments>` renders nothing with zero layout gap when empty (keeping `home.png` untouched).
- **Decision**: FIXED
