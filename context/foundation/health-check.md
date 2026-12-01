---
project: erc-mission-control
checked_at: 2026-12-01T08:41:47Z
health_status: healthy
context_type: greenfield
language_family: js
stack_assessment_available: false
checks_run:
  - lockfile
  - dependency_audit
  - outdated_deps
  - test_runner
  - ci_cd
  - configuration
audit_findings:
  critical: 0
  high: 0
  moderate: 0
  low: 0
test_runner_detected: true
ci_provider: GitHub Actions
recommended_fixes: 10
---

# ERC Mission Control — Health Check

## Dependency Health

### Lockfile

Status: present (`package-lock.json`)
Package manager: npm (`packageManager: npm@11.6.1`)

### Security Audit

Tool: `npm audit --json`
Summary: 0 CRITICAL, 0 HIGH, 0 MODERATE, 0 LOW
Direct vs transitive: no findings in either.

The audit ran after SSR was removed, so `express`, `@angular/ssr` and `@angular/platform-server` are no longer in the tree.

### Outdated Dependencies

Packages with major version gaps: 4

- **@types/node**: 22.20.7 → 26.6.11 (4 major versions behind). CI and the local machine both run Node 24, so the typings don't match the runtime. Align with Node 24 rather than jumping to latest.
- **jsdom**: 27.4.0 → 31.0.1 (4 major versions behind). Unit-test DOM environment.
- **vitest**: 4.1.12 → 5.1.2 (1 major version behind). Driven by `@angular/build:unit-test`; upgrade only when Angular supports it.
- **typescript**: 6.0.3 → 7.0.2 (1 major version behind). Angular 22.2 pins its supported TypeScript range, so do not bump independently; let `nx migrate` move it.

All `@angular/*` packages are one minor behind (22.2.x → 22.3.0). `oxlint` and `oxfmt` have minor/patch updates. None of these are urgent.

## Test Suite

Test runner: Vitest (via `@angular/build:unit-test`) for unit tests; Playwright for e2e
Tests found: 1 unit test, 1 e2e test (×3 browsers = 3 runs)
Test execution: passing (unit, run with `nx run-many -t test`); e2e enumerated with `playwright test --list`, not executed

Configuration: `apps/erc-mission-control/project.json` (`test` target), `apps/erc-mission-control-e2e/playwright.config.mts`
Framework: Vitest 4.1.12, Playwright `^1.37.0`

Both suites test only the Nx scaffold (the `NxWelcome` component and the page title). The runners work, so an agent can verify its changes, but there is no real coverage yet.

## CI/CD

Provider: GitHub Actions (with Nx Cloud configured; task distribution commented out)
Configuration: `.github/workflows/ci.yml`, `.nx/pipelines/ci.yaml`

| Stage      | Status | Notes                                                                       |
|------------|--------|-----------------------------------------------------------------------------|
| Lint       | ✓      | oxlint via `nx run-many -t lint`; only the `correctness` rule category on    |
| Test       | ✓      | Vitest unit tests + Playwright e2e (`-t test e2e`)                          |
| Build      | ✓      | `@angular/build:application` (`-t build`)                                   |
| Type check | ✓      | Implicit in the Angular build (strict + strictTemplates); e2e code is not type-checked |
| Security   | ✗      | No `npm audit`, Dependabot or CodeQL                                         |

Formatting is not checked in CI: `oxfmt` is installed and configured but no step runs it.

## Configuration

### High severity

No gaps.

- `.gitignore` present and covers `dist`, `node_modules`, `.nx/cache`, `.angular`, `.claude/settings.local.json`.
- App and e2e tsconfigs set `strict: true`; the app also enables `strictTemplates`, `strictInjectionParameters` and `strictInputAccessModifiers`.

### Medium severity

- **Formatter not enforced** — `.oxfmtrc.json` exists, but `oxfmt --check .` reports drift in 38 files, including `apps/erc-mission-control/src/app/app.config.ts`, `README.md`, `CLAUDE.md` and the `context/` docs. Without a check, agent output and hand edits drift apart. Fix: run `npx oxfmt .` once and add a format check to CI.
- **Narrow lint rule set** — `.oxlintrc.json` turns on only the `correctness` category. Agents get no feedback on suspicious patterns or performance pitfalls, and there are no Angular-specific lint rules (oxlint has no angular-eslint equivalent). Fix: also turn on the `suspicious` category (and optionally `perf`).

### Low severity

- **`tsconfig.base.json` has `strict: false`** — every current project overrides it with `strict: true`. A new Nx library whose tsconfig doesn't set `strict` would silently inherit the loose setting. Fix: set `"strict": true` in the base config.
- **`.env.example` missing** — no environment variables are used yet, but the backend you still need to choose (auth, database, email) will add some. Fix: create `.env.example` when the first variable appears.
- `.editorconfig` present. `CLAUDE.md` present (course content plus git rules); `AGENTS.md` absent (see Category B).

## Stack Assessment Cross-Reference

No stack-assessment.md found. Run /10x-stack-assess for quality-gate analysis.

(This is a greenfield project; the stack choice is recorded in `context/foundation/tech-stack.md`. There, Angular passed all four agent-friendly quality gates, and nothing in this health check contradicts that.)

## Recommended Fixes

### Fix before agent work (Category A)

### 1. Formatting drift and no format check

**Impact**: Without one enforced format, agent edits produce noisy diffs, and reviews mix style changes with logic changes.
**Severity**: medium
**Effort**: quick (< 5 min)
**Fix**:

```bash
npx oxfmt .
# then add this to .github/workflows/ci.yml, before the nx run-many step:
#   - run: npx oxfmt --check .
```

### 2. Lint covers only correctness rules

**Impact**: The lint gate is the agent's fastest feedback loop. With only `correctness` on, likely bugs flagged by the `suspicious` category pass silently.
**Severity**: medium
**Effort**: quick (< 5 min)
**Fix**: In `.oxlintrc.json`:

```json
"categories": { "correctness": "error", "suspicious": "warn", "perf": "warn" }
```

Then run `npx nx run-many -t lint` and fix or tune what appears.

### 3. Scaffold-only tests

**Impact**: The test runners work, but the only tests cover the Nx welcome page. Once that page is removed, the agent has nothing that checks real behaviour, and the PRD's scoring formulas are exactly the logic that needs unit tests.
**Severity**: medium
**Effort**: moderate (15–30 min) to replace the placeholders; ongoing after that
**Fix**: Delete `nx-welcome.ts`, update `app.spec.ts` and `apps/erc-mission-control-e2e/src/example.spec.ts` to match the real shell, and write unit tests for each scoring formula as you build it.

### 4. `@types/node` doesn't match the Node runtime

**Impact**: Typings for Node 22 while the code runs on Node 24 can make the agent miss APIs that exist or use ones typed differently.
**Severity**: low
**Effort**: quick (< 5 min)
**Fix**:

```bash
npm i -D @types/node@^24
```

### 5. Loose `strict` default in `tsconfig.base.json`

**Impact**: New libraries generated later could inherit `strict: false`, quietly weakening the type checks the agent relies on.
**Severity**: low
**Effort**: quick (< 5 min)
**Fix**: Set `"strict": true` in `tsconfig.base.json` `compilerOptions`, then run `npx nx run-many -t build test`.

### 6. Outdated test tooling majors (jsdom, vitest, typescript)

**Impact**: Low today. These versions are tied to Angular's supported matrix, and bumping them independently risks breaking the unit-test builder.
**Severity**: low
**Effort**: moderate (15–30 min)
**Fix**: Don't bump them by hand. Run `npx nx migrate latest`, then `npm install` and `npx nx migrate --run-migrations`, so Angular and its tooling move together.

### 7. No `.env.example`

**Impact**: Once a backend is added, an agent can't tell which environment variables the app expects.
**Severity**: low
**Effort**: quick (< 5 min)
**Fix**: Create `.env.example` listing every variable (no values) when the backend is introduced.

### Addressed in upcoming lessons (Category B)

### No security scanning in CI

**Lesson**: [Sprint Zero z Agentem: infrastruktura, walking skeleton i pierwszy deploy (M1L5)](https://platforma.przeprogramowani.pl/external/10xdevs-3/m1-l5)
**What you'll do there**: Extend the CI pipeline. Adding an `npm audit --audit-level=high` step or Dependabot belongs with that work.

### No deployment configuration (self-host)

**Lesson**: [Sprint Zero z Agentem: infrastruktura, walking skeleton i pierwszy deploy (M1L5)](https://platforma.przeprogramowani.pl/external/10xdevs-3/m1-l5)
**What you'll do there**: Set up the walking skeleton and the first deploy to your chosen self-hosted target.

### No project-specific agent instructions (AGENTS.md / CLAUDE.md content)

**Lesson**: [Agent Onboarding: Agents.md, AI Rules i feedback loops (M1L4)](https://platforma.przeprogramowani.pl/external/10xdevs-3/m1-l4)
**What you'll do there**: Build the agent instruction files with Angular/Nx conventions and the project's feedback loops. `CLAUDE.md` currently holds only course content and git rules.

## Summary

Health status: healthy

The workspace is in good shape for agent-assisted work: a lockfile is present, the dependency audit is clean, TypeScript is strict with Angular strict templates, and lint, unit tests and build all pass and run in GitHub Actions. The gaps are small: formatting isn't enforced, the lint rule set is narrow, the tests are scaffold placeholders, and a few tooling versions lag behind and should move through `nx migrate`, not by hand.

Next step: run the quick formatting and lint fixes above, then proceed to agent onboarding.
