# Repository Guidelines

ERC Mission Control is a judging/scoring web app for the European Rover Challenge (see @context/foundation/prd.md). It is a client-side Angular 22 app (no SSR) in an Nx 24 workspace, using npm.

## Hard Rules

- Never add AI co-author (`Co-Authored-By`) or attribution lines to commits, pushes, or PRs.
- Never write to `context/archive/` — archived changes are immutable. Start new work under `context/changes/`.
- Do not reintroduce SSR (removed in `4937578`); the app ships as a browser build only.
- `package.json` has no scripts — run everything through `npx nx`, not `npm run`.
- Backend is Firebase only (Firestore, Auth, Cloud Functions) — see @context/foundation/infrastructure.md. Do not add NestJS, PostgreSQL, or another server/database; use the modular `firebase` SDK, not AngularFire.

## Project Structure

- `apps/erc-mission-control/` — the Angular app; source in `src/app/`, static assets in `public/`.
- `apps/erc-mission-control-e2e/` — Playwright tests (`src/*.spec.ts`, @apps/erc-mission-control-e2e/playwright.config.mts).
- `apps/functions/` — Cloud Functions (2nd gen, `europe-central2`), bundled by esbuild into `dist/apps/functions`, which is the folder `firebase deploy` ships (@firebase.json `functions`).
- `context/foundation/` — PRD, tech stack, health check; read these before planning features.
- `context/private/` — real competition data (gitignored). Read it for rules and formulas; never commit it or copy names from it. The repository is public, so no team's real measurements or points either, not even in a test.
- Competition data lives in `editions/{id}` (`teams`, `tasks`, `schedule`) with `config/currentEdition` pointing at the live one. The template, item types and parser are in `libs/data-access/src/lib/competition.ts`; change the template only there. Edits (S-09) go through `applyEdit` in `competition-edit.ts`, which runs the same parser, and are saved by `CompetitionEditGateway`, which raises the edition's `revision`; never write to an edition directly.
- Read an error's `code` with `errorCode` (`libs/data-access`); ask with the `CONFIRM` token (`src/app/ui/confirm.ts`).
- Points are calculated only in `libs/data-access/src/lib/scoring.ts` (S-02). A score is `editions/{id}/scores/{uid}~{runId}`, written by `ScoreGateway` and readable only by its judge. It keeps the rules it was given under and is never rewritten: the head judge's answer to a rule change is stored in `tasks/{id}/ruleChanges/{version}` and applied when a score is read (`effectiveScore`).
- Points by a measurement are `bands` items (S-04). The limits are data from the import file, never code. An item with `compareWith` goes by the difference from another item's entry, so whatever drops or converts an entry has to look at the items compared with it (`entriesAfter`).
- Distance and mass are `formula` items (S-05). Exactly one line fits each measurement, and the import refuses anything else (`checkFormula`). A 0 counts only with a line `>=0` (`countsZero`); empty is never 0. An item that can be worth less or more than 0 needs a choice of side, because `appNumberInput` drops a minus.
- A new template column goes into `ADDED_LATER` in `competition.ts`, or files made from an earlier template are refused.
- Judge accounts (S-10) live only in Firebase Auth: `role` and `tasks` are claims, changed by the callables in `apps/functions/src/judges.ts`, which check the caller's account, not only the token. `libs/data-access/src/lib/judge-access.ts` is the contract. Tasks say who is responsible (for S-11); the schedule decides who scores a run.
- A function imports from `libs/` only pure files, by relative path under `// nx-ignore-next-line`, and names them in `namedInputs.contract` (`apps/functions/project.json`). Otherwise Nx deploys Angular with the functions; a smoke test checks it.
- A run's two judges score it independently (S-03): show a judge nothing of the other's score, not even that it exists. Judges may share a device, so whatever a scoring view holds belongs to one judge (`key` of `injectScore`).
- Everything a judge enters goes to `LocalScores` (this device) first, because Firestore forgets a write the server refuses. Show where a score is with `injectScore`; never wait for a submit's promise.
- The production and emulator builds register a service worker (`apps/erc-mission-control/ngsw-config.json`). Playwright blocks it by default; only `cold-start.spec.ts` allows it.
- `src/app/nx-welcome.ts` is generator boilerplate; replace it rather than extending it.

## Build, Test, and Development Commands

- `npx nx serve erc-mission-control` — dev server on port 4200. The development build talks to local emulators (Auth 9099, Firestore 8080, Functions 5001): start them with `npx nx build functions && npx firebase emulators:start --only auth,firestore,functions --project demo-erc-mission-control`, then seed test judges with `npx nx run seed-judges:seed -- --file=tools/seed-judges/judges.emulator.json --emulator` and today's schedule with `npx nx run seed-schedule:seed -- --file=tools/seed-schedule/schedule.emulator.json --emulator`.
- `npx nx test erc-mission-control` — unit tests (Angular `unit-test` builder on Vitest, non-watch).
- `npx nx lint erc-mission-control` — oxlint (inferred target).
- `npx nx build erc-mission-control` — production build to `dist/apps/erc-mission-control`.
- `npx nx e2e erc-mission-control-e2e` — Playwright e2e.
- `npx nx test firestore-rules-tests` — Firestore security-rules suite; runs Vitest inside a short-lived Firestore emulator (`firebase emulators:exec`). Needs Java 21+ (`java -version`).
- `npx nx build functions` — esbuild bundle plus generated `package.json` in `dist/apps/functions`.
- `npx nx test functions` — unit tests, then an emulator smoke test of the built bundle (Functions emulator on port 5101, Auth on 9390, @firebase.functions-test.json). Needs Java 21+.
- `npx nx test seed-judges` — seed script tests inside a short-lived Auth emulator (port 9299, @firebase.seed-test.json). The offline e2e uses Auth 9190 / Firestore 8180 / Functions 5190 (@firebase.e2e.json); each emulator config pins its own hub/logging ports so suites can run in parallel.
- `npx nx test seed-schedule` — schedule seed tests inside a short-lived Firestore emulator (port 8290, @firebase.seed-schedule-test.json).
- `npx nx run seed-schedule:seed -- --file=<file> [--emulator [--date=YYYY-MM-DD] | --project=erc-mission-control --date=YYYY-MM-DD]` — replace one day of the `seed` edition's schedule (S-07), for local data; it refuses once a competition was imported (S-08, `/competition/import`). Times are `HH:MM` local to the machine (set `TZ=Europe/Warsaw` for the venue); real files are `tools/seed-schedule/*.local.json` (gitignored). Production needs owner approval, like every production write.
- `npx nx run seed-judges:seed -- --file=<file> [--emulator | --project=erc-mission-control]` — create/update judge accounts and their `role` claim (`judge` | `taskMainJudge` | `headJudge`). Flags go after `--` (a bare `--project` is taken by Nx). Production needs ADC with quota project `erc-mission-control`; real seed files are `tools/seed-judges/*.local.json` (gitignored, GDPR) and production sign-up is disabled, so accounts come from this script or, once there is a head judge, from the app (`/judges`, S-10). Seed the first head judge; let the head judge invite the rest.
- `npx firebase deploy --only functions --project erc-mission-control --non-interactive` — production deploy of Cloud Functions. Manual and requires explicit owner approval; record each deploy in @context/deployment/deploy-plan.md.
- `npx firebase deploy --only hosting,firestore:rules --project erc-mission-control --non-interactive` — production deploy of the app (predeploy builds it) and the rules. Same approval and record-keeping rule as Functions.
- Claude Code hooks (`.claude/hooks/`, registered in `.claude/settings.json`) check each edited file and, at the end of a turn, lint, types and unit tests of everything uncommitted. They leave out whatever needs an emulator or a browser. After changing one, run `npx nx test agent-hooks`. A new project with emulator-free unit tests goes into `UNIT_TESTS` in `end-of-turn.mjs`.
- `npx nx run-many -t lint test build e2e` — the exact CI gate (@.github/workflows/ci.yml, Node 24).

## Coding Style & Naming

- Follow the new Angular file convention seen in `src/app/`: `app.ts` / `app.html` / `app.scss` / `app.spec.ts`, class `App` — no `.component` suffix, no `Component` class suffix.
- Standalone components only; selector prefix `app-`; styles in SCSS.
- Generate new apps/libs with `@nx/angular` generators; defaults in @nx.json (Vitest, Playwright, oxlint, SCSS).
- `tsconfig.base.json` has `strict: false`; strictness lives in @apps/erc-mission-control/tsconfig.json (`strict`, `strictTemplates`). Copy those flags into any new project's tsconfig.
- Format with oxfmt (single quotes, @.oxfmtrc.json); 2-space indent per @.editorconfig.
- Component styles fail the production build above 8 kB (@apps/erc-mission-control/project.json budgets).

## UI

- Tokens live in `apps/erc-mission-control/src/styles.scss` (`:root`, role names such as `--color-text`); values and rationale in @context/foundation/ui-tokens.md. Add a token there rather than a colour in a component.
- No literal colours (`#hex`, `rgb[a](`, `hsl[a](`, `oklch(`) in `src/app/**` styles, `style` bindings (templates and `host:`) or `styles:` — `ui-literals:check` runs before `lint` and fails it.
- Shared components live in `apps/erc-mission-control/src/app/ui/`. Check there before creating a component; add new shared pieces there as attribute-selector components on native elements (`button[appButton]`, `a[appButton]`, `main[appPage]`).
- Every shared component gets a row in the kitchen sink, `/__kitchen-sink` (development and emulator builds only). A view's non-happy states (loading, empty, error, offline) go there too, fed by a fake data source and a fixed clock (pattern: `kitchen-sink/schedule-state.ts`).
- Text uses only characters of the bundled Noto Sans (the `unicode-range`s in `styles.scss`): others, such as ≥, look different on each device and fail the screenshot gate in CI.
- Focus-visible, disabled and error states come from tokens, never per-view overrides.
- A bar stuck to the bottom gets the class `app-bottom-bar`, or the focused control hides behind it. A button that disappears when used hands the focus to what replaces it.
- Screenshot gate: `apps/erc-mission-control-offline-e2e/src/visual.spec.ts`. Update a baseline only with an explained visual delta.

## Testing Guidelines

- Unit specs sit next to the source as `<name>.spec.ts`, using `TestBed` with the standalone component in `imports` (pattern: @apps/erc-mission-control/src/app/app.spec.ts).
- Every new component or service ships with a co-located spec.
- New or changed security rules in `firestore.rules` ship with tests in `apps/firestore-rules-tests/src/`. Rules the offline e2e needs are copied into `firestore.e2e.rules`; a rules test checks that the copy matches.

## Commit & Pull Request Guidelines

- Conventional Commits with optional scope: `feat:`, `fix(ci):`, `refactor:`, `docs:`, `chore:`. Imperative, lowercase summary.
- PRs target `main` on GitHub; CI must pass lint, test, build, and e2e.
