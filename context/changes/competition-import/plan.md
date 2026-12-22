# Competition Import Implementation Plan

## Overview

Roadmap S-08 (issue #7, FR-001): the head judge downloads the app's Excel template, fills it in,
checks a preview and imports it as a new edition. Past editions are never changed.

## Current State Analysis

- `schedule/{slotId}` is a flat collection written by `tools/seed-schedule`, read by
  `schedule-gateway.ts`. There are no teams, tasks or editions, and clients write nothing.
- Slot ids are random, so every re-seed changes them. S-02 will key scores by run.
- The S-07 production rollout is recorded as "prepared, not yet run" in the deploy plan, so moving
  the schedule needs no data migration.

## Desired End State

A head judge opens "Import competition" from home, downloads the template, picks the filled-in file
and either sees every problem with its sheet and row, or a preview. After importing, home shows the
new edition's schedule. Verified by an emulator e2e that uploads a real `.xlsx`.

## What We're NOT Doing

- Editing imported data (S-09), a list of past editions or switching back to one.
- Calculating points (S-02), or formula types for science and navigation tasks (S-04, S-05).
- Creating judge accounts (S-10). The preview lists the judges so typos are visible.
- Reading the legacy scoring workbook (PRD non-goal). No production deploy.

## Implementation Approach

A pure contract and parser first, then storage and rules, then the view, then review.

## Phase 1: Template contract, parser and Excel files

### Changes Required:

#### 1. Contract and parser

**File**: `libs/data-access/src/lib/competition.ts`

**Intent**: Types for teams, tasks, items and runs; the template's sheets and columns; a pure
parser that reports every problem at once.

**Contract**: `parseCompetition(sheets) → { ok: true, competition } | { ok: false, problems: { sheet,
row, message }[] }`. Items: `perUnit | yesNo | penalty | manual`. Tasks: `timeDeductions`.
Run ids are derived from date, start, task and team.

#### 2. Excel reader and writer

**File**: `apps/erc-mission-control/src/app/competition/xlsx.ts`, `template.ts`

**Intent**: Read cell values of an `.xlsx`, and generate the template from the same column list the
parser uses, so the two can't drift apart.

### Success Criteria:

#### Automated Verification:

- Library and app unit tests pass: `npx nx run-many -t test -p data-access erc-mission-control`
- A template re-saved by LibreOffice parses to the same competition

---

## Phase 2: Editions in Firestore

### Changes Required:

#### 1. Rules

**File**: `firestore.rules`, `firestore.e2e.rules`, `apps/firestore-rules-tests/src/`

**Intent**: Role holders read editions. Only the head judge creates one, and its teams, tasks and
runs can be created only together with it. Nothing in an edition can be updated or deleted.

#### 2. Gateways and seed

**File**: `competition-gateway.ts`, `schedule-gateway.ts`, `tools/seed-schedule`, e2e fixtures

**Intent**: Import in one transaction that can be retried safely; read the schedule from the current
edition; seed into a `seed` edition, never into an imported one.

### Success Criteria:

#### Automated Verification:

- Rules tests pass: `npx nx test firestore-rules-tests`
- Seed tests pass: `npx nx test seed-schedule`
- Schedule e2e still passes: `npx nx e2e erc-mission-control-offline-e2e -- src/schedule.spec.ts`

---

## Phase 3: Import view

### Changes Required:

#### 1. View, route and home link

**File**: `apps/erc-mission-control/src/app/competition/`, `app.routes.ts`, `home.html`

**Intent**: `/competition/import`, head judge only: template download, file choice, problem list,
preview, import, and clear failure messages.

#### 2. States and e2e

**File**: `kitchen-sink/`, `apps/erc-mission-control-offline-e2e/src/`

**Intent**: Every state in the kitchen sink; an e2e that uploads a real file, sees the new schedule
and finds the previous edition unchanged.

### Success Criteria:

#### Automated Verification:

- App unit tests and lint pass: `npx nx run-many -t test lint -p erc-mission-control`
- Emulator e2e passes: `npx nx e2e erc-mission-control-offline-e2e`

#### Manual Verification:

- Owner fills in the template in Excel and imports it on a laptop

---

## Phase 4: Reviews and docs

### Changes Required:

#### 1. Code review, UI audit, runbook

**File**: `context/changes/competition-import/reviews/`, `context/deployment/deploy-plan.md`,
`AGENTS.md`

**Intent**: Run the code review and the UI audit, fix what they find, and document the rollout.

### Success Criteria:

#### Automated Verification:

- Full CI gate passes: `npx nx run-many -t lint test build e2e`

#### Manual Verification:

- Owner reviews the new screenshots
- Owner runs the production rollout

---

## Testing Strategy

Parser and Excel files are unit-tested; rules run against the emulator; the e2e covers the whole
path in both phone engines.

## Migration Notes

The flat `schedule` collection is no longer read. Nothing is recorded as seeded there in production.

## References

- Issue: https://github.com/AdrianRomanski/erc-mission-control/issues/7
- Rule types: `context/changes/probing-run-scoring/plan.md`
- Lesson applied: "Cached role is a UI hint, never authorization"

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Template contract, parser and Excel files

#### Automated

- [x] 1.1 Library and app unit tests pass — 6a3df1c
- [x] 1.2 A template re-saved by LibreOffice parses to the same competition — 6a3df1c

### Phase 2: Editions in Firestore

#### Automated

- [x] 2.1 Rules tests pass — ee827be
- [x] 2.2 Seed tests pass — ee827be
- [x] 2.3 Schedule e2e still passes — ee827be

### Phase 3: Import view

#### Automated

- [x] 3.1 App unit tests and lint pass — d5b079c
- [x] 3.2 Emulator e2e passes — d5b079c

#### Manual

- [ ] 3.3 Owner fills in the template in Excel and imports it on a laptop

### Phase 4: Reviews and docs

#### Automated

- [x] 4.1 Full CI gate passes — 3081ff0

#### Manual

- [ ] 4.2 Owner reviews the new screenshots
- [ ] 4.3 Owner runs the production rollout
