// Stop: checks everything that isn't committed yet before Claude hands back, and sends it back once.
// It also sees files changed through the shell, which the per-edit hook doesn't.
//
// Not here, because they need emulator ports or minutes: security rules, seed scripts, the functions
// smoke test, e2e and screenshots. CI runs them.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  checkFiles,
  checkoutOf,
  failureOf,
  git,
  registryFile,
  runHook,
  stateFile,
} from './shared.mjs';

// Shorter than the hook's timeout in .claude/settings.json, so that a slow check is reported.
const TIMEOUT = 150_000;
const PARALLEL_TYPECHECKS = 6;
// One Nx call each, so that every failing suite gets its own part of the message.
const UNIT_TESTS = [
  'erc-mission-control:test',
  'data-access:test',
  'functions:unit-test', // its `test` target needs emulators
  'ui-literals:test',
  'agent-hooks:test',
];

await runHook('end-of-turn.mjs', async ({ cwd = process.cwd(), session_id, stop_hook_active }) => {
  if (stop_hook_active) return;

  const registry = registryFile(session_id);
  const registered = registry && existsSync(registry) ? readFileSync(registry, 'utf8') : '';
  const checkouts = new Set(
    [checkoutOf(cwd), ...registered.split('\n')].filter((dir) => dir && existsSync(dir)),
  );
  if (checkouts.size === 0) {
    const systemMessage = `end-of-turn.mjs: ${cwd} is not in a git checkout, nothing was checked.`;
    console.log(JSON.stringify({ systemMessage }));
    return;
  }

  const problems = [];
  for (const checkout of checkouts) problems.push(...(await checkCheckout(checkout)));
  if (problems.length > 0) return `Fix these before you finish:\n\n${problems.join('\n\n')}`;
  if (registry) rmSync(registry, { force: true });
});

async function checkCheckout(checkout) {
  const changed = changedFiles(checkout);
  if (changed.length === 0) return [];

  // A turn that only answers a question doesn't repeat the checks of the turn before.
  const passed = stateFile(`${hash(checkout)}.passed`);
  const state = fingerprint(checkout, changed);
  if (existsSync(passed) && readFileSync(passed, 'utf8') === state) return [];

  const checks = [checkFiles(checkout, changed)];
  if (changed.some(isCode)) checks.push(typecheck(checkout), unitTests(checkout));
  const problems = (await Promise.all(checks)).flat();
  if (problems.length === 0) writeFileSync(passed, state);
  return problems.map((problem) => `In ${checkout}: ${problem}`);
}

function changedFiles(checkout) {
  const list = (...args) => git(checkout, ...args, '-z').split('\0');
  const files = [
    ...list('diff', '--name-only', '--no-renames', 'HEAD'),
    ...list('ls-files', '--others', '--exclude-standard'),
  ];
  return [...new Set(files.filter(Boolean))].sort();
}

/** Anything that isn't documentation can break types or tests. */
function isCode(file) {
  return !file.endsWith('.md') && !file.startsWith('context/');
}

function hash(text) {
  return createHash('sha256').update(text).digest('hex');
}

function fingerprint(checkout, files) {
  const all = createHash('sha256').update(git(checkout, 'rev-parse', 'HEAD'));
  for (const file of files) {
    const path = join(checkout, file);
    const content = existsSync(path) && statSync(path).isFile() ? readFileSync(path) : 'none';
    all.update(`\0${file}\0`).update(content);
  }
  return all.digest('hex');
}

/** Every project, found by its tsconfig. `ngc` also checks Angular templates. */
async function typecheck(checkout) {
  const configs = git(checkout, 'ls-files', '--cached', '--others', '--exclude-standard', '-z')
    .split('\0')
    .filter((file) => /^(apps|libs|tools)\/.*tsconfig[^/]*\.json$/.test(file))
    .filter((file) => !file.endsWith('.prod.json') && existsSync(join(checkout, file)))
    .filter((file) => !read(checkout, file).includes('"references"'));

  const problems = [];
  const next = async () => {
    for (let config = configs.shift(); config; config = configs.shift()) {
      const main = join(dirname(config), 'tsconfig.json');
      const angular =
        existsSync(join(checkout, main)) &&
        read(checkout, main).includes('"angularCompilerOptions"');
      const tool = angular ? 'ngc' : 'tsc';
      const args = ['-p', config, '--noEmit', '--pretty', 'false'];
      const errors = await failureOf(checkout, tool, args, { timeout: TIMEOUT });
      if (errors) problems.push(`typecheck of ${config} failed:\n${errors}`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_TYPECHECKS }, next));
  return problems;
}

function read(checkout, file) {
  return readFileSync(join(checkout, file), 'utf8');
}

/** Nx takes the suites that nothing changed for from its cache. */
async function unitTests(checkout) {
  const results = await Promise.all(
    UNIT_TESTS.map(async (target) => {
      // Without the output style Nx names the failed suite but not the failed test.
      const args = ['run', target, '--output-style=static'];
      const errors = await failureOf(checkout, 'nx', args, { timeout: TIMEOUT, keep: 'end' });
      return errors && `unit tests failed (npx nx run ${target}):\n${errors}`;
    }),
  );
  return results.filter(Boolean);
}
