# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-27

## 1. Strategy

Tests follow three non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "the team
   is worried about X, and the failure would surface somewhere in <area>"
   carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents *what
   could fail* and *why we believe it's likely* — drawn from documents,
   interview, and codebase *signal* (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.

Hot-spot scope used for likelihood weighting: `apps/`, `libs/`, `tools/`, `firestore.rules`
(excluding docs, lockfiles and screenshots). Counts are file changes over 30 days. The history covers
only a few weeks and contains no scoring code.

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. The Source column cites the *evidence that surfaced
this risk*, never a file as "where the failure lives" (see §1 principle #3).

| # | Risk (failure scenario) | Impact | Likelihood | Source (evidence — not anchor) |
| --- | --- | --- | --- | --- |
| 1 | A score entered offline is lost, or refused on reconnect, and the judge isn't told | High | High | interview Q1, Q3; PRD Guardrails "No lost scores"; roadmap S-02; infrastructure.md Risk Register |
| 2 | Calculated points don't match the rulebook, and it surfaces after the ranking is out | High | High | interview Q1; PRD Guardrails and workbook evidence (`#VALUE!` totals); hot-spot dir `libs/data-access/src/lib` (20 changes/30d) |
| 3 | A signed-in user bypasses the screens to read or change a score they shouldn't, or keeps access after losing their role | High | High | interview Q3; PRD Access Control; lessons.md "Cached role is a UI hint" |
| 4 | A judge can't sign in or open their run when it starts, especially with no network | High | Medium | interview Q1; PRD FR-004 and offline NFR; S-02 plan |
| 5 | A mid-event change to a rule or judge silently alters or orphans existing scores | High | Medium | roadmap S-09 risk; S-02 plan, score contract; PRD FR-002 |
| 6 | An event-sized edit or import works on the emulator but fails on real Firestore | Medium | High | interview Q4; S-09 plan review; hot-spot dir `apps/erc-mission-control/src/app/competition` (32 changes/30d) |

Risk 3 is the abuse scenario. Approval, rankings and export (S-11 to S-14) carry risks of their own; add
them with `--refresh` once those slices are planned.

### Risk Response Guidance

| Risk | What would prove protection | Must challenge | Context `/10x-research` must ground | Likely cheapest layer | Anti-pattern to avoid |
| --- | --- | --- | --- | --- | --- |
| #1 | A score entered offline survives a reload and reaches the jury, or stays on the device and is shown as not accepted | "Saved on this device" means delivered | How a refused write reaches the screen; what survives a reload; what confirms delivery | offline e2e | Testing only a clean reconnect |
| #2 | Points equal the rulebook or real score-sheet values, including limits, time bands and dependent items | The code's current output is right | The independent source of expected values, usable without names or private data | unit | Expected values copied from the code under test |
| #3 | Direct requests by the wrong judge, the wrong role, or at the wrong time are refused | Hiding a button protects data; an old role stops working at once | Who may do what and when; how long a removed role stays valid | security-rules tests | Testing only allowed access |
| #4 | A judge who signed in earlier can reopen the app and their run with no network | Staying signed in means the app opens | What a cold start needs offline; how each phone engine keeps stored data | offline e2e, then real phones | Testing only a page that is already open |
| #5 | Existing scores change only as the head judge decided, including scores that sync after the change | Every score is already on the server | Rule versions, the stored decision, sync order, what happens when a judge is replaced | unit + security-rules tests | Testing a rule change with no existing scores |
| #6 | An edit the size of a real event saves completely, or changes nothing and says so | The emulator has the same limits as production | Documented production limits, realistic event size, security-rule cost per write | integration, then one real check | Tiny sample data |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| # | Phase name | Goal (one line) | Risks covered | Test types | Status | Change folder |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Large edits and current access | Prove event-sized edits are all or nothing, and existing data refuses the wrong user | #3, #6 | integration + security rules | change opened | context/changes/testing-large-edits-and-access/ |
| 2 | Correct points and rule changes | Prove points match the rulebook and rule changes touch scores only as decided | #2, #5 | unit + security rules | not started | — |
| 3 | Offline score delivery and score access | Prove no score is lost silently and only the assigned judge can write it | #1, #3, #4 | offline e2e + security rules | not started | — |
| 4 | Real-device and production check | Prove on venue devices and real Firestore what emulators can't | #1, #4, #6 | manual smoke checklist | not started | — |

Status vocabulary: `not started` → `change opened` → `researched` → `planned` → `implementing` → `complete`.

Prerequisites:

- **Phase 2** needs the S-02 formulas and score data shape.
- **Phase 3** needs the S-02 scoring screen and offline support.
- **Phase 4** runs before the event and needs owner approval. There is no staging project, so the real
  Firestore check either runs in production or needs a staging project first.

## 4. Stack

The suite is **meaningful**: about 46 test files across the app, shared library, security rules,
functions and offline e2e.

| Layer | Tool | Version | Notes |
| --- | --- | --- | --- |
| unit | Vitest (Angular `unit-test` builder for the app), jsdom | 4.1.12 / 27.4.0 | Specs sit next to the source |
| security rules | `@firebase/rules-unit-testing` on the Firestore emulator | 6.0.0 | Needs Java 21+ |
| emulators | firebase-tools | 15.39.0 | Don't assume production limits are enforced |
| offline e2e + screenshots | Playwright | 1.65.1 | Desktop Chromium and emulated iPhone WebKit; not a real iPhone |
| accessibility | none | — | No top risk needs it; no phase planned |
| AI-native | none | — | Skipped: classic tests cover all six risks more cheaply |

**Stack grounding tools (current session):**

- Docs: none — no docs MCP such as Context7 in the current session; versions read from installed packages; checked: 2026-12-27
- Search: WebSearch — available, not used; Phase 1 research should use it to confirm Firestore limits in the official docs; checked: 2026-12-27
- Runtime/browser: Claude in Chrome — available, not used; Playwright gives a repeatable signal; checked: 2026-12-27
- Provider/platform: GitHub through the `gh` CLI — used to confirm that CI on `main` is green; checked: 2026-12-27

## 5. Quality Gates

CI already runs every automated gate below; phases add tests to them, not new gates.

| Gate | Where | Required? | Catches |
| --- | --- | --- | --- |
| lint, including the literal-colour check | local + CI | required | syntax problems, colours outside the tokens |
| typecheck, as part of the build | local + CI | required | type drift in app code; e2e code isn't type-checked |
| unit + security rules | local + CI | required | logic and access regressions |
| offline e2e on critical flows | local + CI | required | broken sign-in, schedule, import, edit and sync flows |
| visual diff (deterministic) | local + CI | required | rendering regressions |
| real-device and production smoke | before the event | required after §3 Phase 4 | what emulators can't show |

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships.

### 6.1 Testing an event-sized edit or import

Use this when a change writes many documents at once. The test runs the app's own save code against the
real rules on the Firestore emulator, so it needs no browser.

- **Location:** `apps/firestore-rules-tests/src/`. Add imports and competition edits to
  `competition-size.spec.ts`.
- **Naming:** `<area>-size.spec.ts` for a new area. Test names say what is stored: "stores all of it and
  makes it current", "changes nothing for a judge".
- **Reference test:** `competition-size.spec.ts`, "renames a task in all of them" and its refused twin
  "changes nothing for a judge".
- **Run:** `npx nx test firestore-rules-tests`. It needs Java 21+ and port 8080, so stop the development
  emulators first.

To add a test:

1. Start from `EVENT`, a generated competition as large as the app accepts (`MAX_DOCUMENTS`). Use made-up
   names and `example.test` emails. Runs must not cross midnight, or the app refuses the edit.
2. Save through the app's gateway: `signedInAs('headJudge')` gives you the import and the edit gateway.
   Don't copy their writes into the test, or it won't notice when the app changes.
3. After a save, load everything back and compare all of it with the expected competition, not a sample.
4. Add a refused save. Compare `storedDocuments()` before and after: it reads past the rules, because a
   refused read would look like missing data.
5. Pass `LARGE_WRITE_TIMEOUT` (30 s) to the test, and to any `beforeEach` that imports. If a test times
   out in CI, raise the timeout; don't shrink the data. CI hides the output of passing suites, so you
   won't see it getting slower. An edit gives up by itself after 20 s.

For another gateway, start the spec with `import '@angular/compiler'` and create the gateway in an
`Injector` that provides `FIRESTORE`, as `signedInAs` does. Add every app file you import, and the app
files it imports, to `inputs` in `apps/firestore-rules-tests/project.json`. Otherwise Nx returns an old
pass after they change. The `tsconfig*.json` files of the app and of `data-access` are already there; add
those of any other project you import from. A new `@erc-mission-control/...` import also needs an alias
in `vitest.config.mts`.

**What a pass doesn't prove**, because the emulator doesn't enforce every production limit:

- **Transaction size:** production allows 10 MiB; the emulator accepted about 12 MB. The 1 MiB limit of
  one document is enforced.
- **Rule lookups:** production allows 20 per commit. An edit repeats the same few lookups for every
  document, so it fits only if production caches them across the commit, which the docs don't promise.

Only real Firestore can settle these: the task rename in the S-09 rollout
(`context/deployment/deploy-plan.md`) and §3 Phase 4.

### 6.2 Testing that the wrong user is refused

Use this for every new or changed rule in `firestore.rules`. The test sends requests straight to the
Firestore emulator, as someone bypassing the screens would. Scores are added in §3 Phase 3.

- **Location:** `apps/firestore-rules-tests/src/`. Editions, teams, tasks, runs and the current-edition
  pointer go in `competition.spec.ts`; the day query in `schedule.spec.ts`; collections that no rule
  opens in `deny-all.spec.ts`.
- **Naming:** `<collection>.spec.ts` for a new collection. Test names say who may do what: "lets only the
  head judge raise the revision".
- **Reference test:** `competition.spec.ts`, "lets only the head judge %s, with the next revision".
- **Run:** `npx nx test firestore-rules-tests`, with the same needs as in §6.1.

**Every refusal needs an allowed twin**: a request that succeeds and differs in one factor, such as the
role. `assertFails` accepts any permission error, so without the twin a test can pass for the wrong
reason, such as a missing edition. Put both in one test, or name the twin in a comment:

```ts
it('lets only the head judge raise the revision', async () => {
  for (const [, user] of NOT_HEAD_JUDGE) {
    await assertFails(updateDoc(doc(user.db(), LIVE), { revision: 1 }));
  }
  await assertSucceeds(updateDoc(doc(as('headJudge'), LIVE), { revision: 1 }));
});
```

To add a test:

1. Seed the data in `beforeEach` with `withSecurityRulesDisabled`, so that only the rule can refuse.
2. Pick the users from the tables in `competition.spec.ts`. `OUTSIDERS` may see and change
   nothing: signed out, no role, unknown role, malformed role. `NOT_HEAD_JUDGE` adds the two roles that
   may read but not write. The role is always the token's `role` claim; rules never trust what the app
   says about the user.
3. Cover get, list, create, update and delete. A rule can refuse a get and still allow the list. For a new
   kind of competition edit, add a row to `WRITES`. It then runs for every user in the current edition,
   and for the head judge in a past one.
   In a separate test, send each write by the wrong user twice: with the next revision and without it.
   Only the head judge may raise the revision, so with it the whole batch is refused for that reason,
   even if the rule for the team, task or run lets the user write.
4. Cover the wrong time too: a past edition, a revision someone else already used, no current edition.
5. Copy the changed rule to `firestore.e2e.rules`. A test in `schedule.spec.ts` fails if the two differ.

To check that a test protects a rule, weaken the rule and see the test fail. Do it in a copy of the
workspace outside the repo, with other emulator ports in its `firebase.json`, never in the repo's rules.
Ignore the `firestore.e2e.rules` comparison there: it fails on any one-sided change. If nothing else
fails, either a test is missing or a second rule still blocks the request.

### 6.3 Testing a scoring formula against the rulebook

- TBD — see §3 Phase 2.

### 6.4 Testing a rule change with existing scores

- TBD — see §3 Phase 2.

### 6.5 Testing an offline score, including a refused one

- TBD — see §3 Phase 3.

### 6.6 Per-rollout-phase notes

Each phase adds two or three lines on what it taught.

- **Phase 1 — a removed role keeps working for up to about an hour.** Rules read the role from the ID
  token, which stays valid until it is replaced or expires. Rules tests can prove that a token without the
  role is refused, not how soon a judge gets one. Accepted for now; S-10 must decide whether to keep it.
- **Phase 1 — a passing refusal proved little.** Of 11 deliberately weakened rules, the old access tests
  missed 8. Three of those have no effect alone, because a second rule blocks the request; the other five
  now fail a test.
- **Phase 1 — large saves are complete or absent on the emulator.** Production limits are still open
  (§6.1).

## 7. What We Deliberately Don't Test

- **Seed scripts** — no further test effort. Existing tests stay. Re-evaluate if they are used to load
  real event data. (Source: Phase 2 interview Q5.)
- **Kitchen sink pages** — no behaviour tests for the pages themselves; judges never see them. Their
  screenshots stay, because they are the gate for shared components. Re-evaluate if the pages reach
  production. (Source: Phase 2 interview Q5.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-12-27
- Stack versions last verified: 2026-12-27
- AI-native tool references last verified: 2026-12-27

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
