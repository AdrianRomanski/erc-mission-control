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
- `src/app/nx-welcome.ts` is generator boilerplate; replace it rather than extending it.

## Build, Test, and Development Commands

- `npx nx serve erc-mission-control` — dev server on port 4200.
- `npx nx test erc-mission-control` — unit tests (Angular `unit-test` builder on Vitest, non-watch).
- `npx nx lint erc-mission-control` — oxlint (inferred target).
- `npx nx build erc-mission-control` — production build to `dist/apps/erc-mission-control`.
- `npx nx e2e erc-mission-control-e2e` — Playwright e2e.
- `npx nx test firestore-rules-tests` — Firestore security-rules suite; runs Vitest inside a short-lived Firestore emulator (`firebase emulators:exec`). Needs Java 21+ (`java -version`).
- `npx nx build functions` — esbuild bundle plus generated `package.json` in `dist/apps/functions`.
- `npx nx test functions` — unit tests, then an emulator smoke test of the built bundle (Functions emulator on port 5101, @firebase.functions-test.json). Needs Java 21+.
- `npx firebase deploy --only functions --project erc-mission-control --non-interactive` — production deploy of Cloud Functions. Manual and requires explicit owner approval; record each deploy in @context/deployment/deploy-plan.md.
- `npx nx run-many -t lint test build e2e` — the exact CI gate (@.github/workflows/ci.yml, Node 24).

## Coding Style & Naming

- Follow the new Angular file convention seen in `src/app/`: `app.ts` / `app.html` / `app.scss` / `app.spec.ts`, class `App` — no `.component` suffix, no `Component` class suffix.
- Standalone components only; selector prefix `app-`; styles in SCSS.
- Generate new apps/libs with `@nx/angular` generators; defaults in @nx.json (Vitest, Playwright, oxlint, SCSS).
- `tsconfig.base.json` has `strict: false`; strictness lives in @apps/erc-mission-control/tsconfig.json (`strict`, `strictTemplates`). Copy those flags into any new project's tsconfig.
- Format with oxfmt (single quotes, @.oxfmtrc.json); 2-space indent per @.editorconfig.
- Component styles fail the production build above 8 kB (@apps/erc-mission-control/project.json budgets).

## Testing Guidelines

- Unit specs sit next to the source as `<name>.spec.ts`, using `TestBed` with the standalone component in `imports` (pattern: @apps/erc-mission-control/src/app/app.spec.ts).
- Every new component or service ships with a co-located spec.
- New or changed security rules in `firestore.rules` ship with tests in `apps/firestore-rules-tests/src/`.

## Commit & Pull Request Guidelines

- Conventional Commits with optional scope: `feat:`, `fix(ci):`, `refactor:`, `docs:`, `chore:`. Imperative, lowercase summary.
- PRs target `main` on GitHub; CI must pass lint, test, build, and e2e.
