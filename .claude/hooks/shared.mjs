// Shared by the agent hooks (registered in .claude/settings.json, tested in tools/agent-hooks).
//
// Claude sees a hook's message only when it goes to stderr with exit code 2. Exit 0 means "checked
// and clean" or "nothing to check"; anything that could not run has to fail visibly.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const LINTED = new Set(['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs']);
const COLOUR_CHECKED = new Set(['.ts', '.html', '.scss']);
const APP_SOURCE = 'apps/erc-mission-control/src/app/';
const MAX_OUTPUT = 3000;

/** Runs a hook; a crash is reported to the agent instead of passing as a non-blocking error. */
export async function runHook(name, hook) {
  try {
    const problems = await hook(readPayload());
    if (problems) fail(problems);
  } catch (error) {
    fail(`The hook ${name} could not run its checks: ${error.message}`);
  }
}

function fail(message) {
  console.error(message);
  process.exitCode = 2;
}

function readPayload() {
  try {
    return JSON.parse(readFileSync(0, 'utf8')) ?? {};
  } catch {
    return {};
  }
}

export function git(cwd, ...args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** The checkout that holds `dir`, or undefined outside git. */
export function checkoutOf(dir) {
  try {
    return git(dir, 'rev-parse', '--show-toplevel').trim();
  } catch {
    return undefined;
  }
}

export function repositoryOf(checkout) {
  return git(checkout, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim();
}

export function isIgnored(checkout, file) {
  try {
    git(checkout, 'check-ignore', '-q', '--', file);
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

/** A file in the temp directory that the hooks of one session, or of one checkout, share. */
export function stateFile(name) {
  const dir = join(tmpdir(), 'erc-agent-hooks');
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

export function registryFile(sessionId) {
  const id = String(sessionId ?? '').replace(/[^\w-]/g, '');
  return id ? stateFile(`${id}.checkouts`) : undefined;
}

/** A tool of the checkout. A worktree inside the repository uses the repository's node_modules. */
function bin(checkout, tool) {
  for (let dir = checkout; ; dir = dirname(dir)) {
    const path = join(dir, 'node_modules', '.bin', tool);
    if (existsSync(path)) return path;
    if (dir === dirname(dir))
      throw new Error(`${tool} is not installed; run npm ci in ${checkout}`);
  }
}

const running = new Set();
function killAll() {
  for (const child of running) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      // It has just ended by itself.
    }
  }
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    killAll();
    process.exit(1);
  });
}

/** Runs a tool and returns its output if it fails or takes longer than `timeout`. */
export async function failureOf(checkout, tool, args, { timeout = 25_000, keep = 'start' } = {}) {
  const env = { ...process.env, NX_NO_CLOUD: 'true', NX_TUI: 'false' };
  // Nx sets FORCE_COLOR for its tasks, and Node warns when both are set. `plain` removes colours.
  delete env.NO_COLOR;
  delete env.FORCE_COLOR;
  // Its own process group, so that a timeout also ends the processes it started.
  const child = spawn(bin(checkout, tool), args, {
    cwd: checkout,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  running.add(child);
  let output = '';
  child.stdout.on('data', (data) => (output += data));
  child.stderr.on('data', (data) => (output += data));
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    killAll();
  }, timeout);
  try {
    const code = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('exit', resolve);
    });
    if (late) return `${tool} was stopped after ${timeout / 1000} s, so this check did not finish.`;
    return code === 0 ? undefined : clip(plain(output) || `${tool} ended with ${code}`, keep);
  } finally {
    clearTimeout(timer);
    running.delete(child);
  }
}

/** Without colours, which ngc and Nx print even when the output isn't a terminal. */
function plain(output) {
  return stripVTControlCharacters(output).trim();
}

function clip(text, keep) {
  if (text.length <= MAX_OUTPUT) return text;
  return keep === 'start'
    ? `${text.slice(0, MAX_OUTPUT)}\n[output cut here]`
    : `[output cut here]\n${text.slice(-MAX_OUTPUT)}`;
}

/** Lint and the literal-colour check for `files`, given relative to `checkout`. */
export async function checkFiles(checkout, files) {
  const existing = files.filter((file) => existsSync(join(checkout, file)));
  const problems = [];

  const linted = existing.filter((file) => LINTED.has(extname(file)));
  if (linted.length > 0) {
    const errors = await failureOf(checkout, 'oxlint', ['--quiet', ...linted]);
    if (errors) problems.push(`oxlint reported errors:\n${errors}`);
  }

  const styled = existing.filter(
    (file) => file.startsWith(APP_SOURCE) && COLOUR_CHECKED.has(extname(file)),
  );
  if (styled.length > 0) {
    const { findLiterals, formatHit } =
      await import('../../tools/ui-literals/check-ui-literals.ts');
    const hits = styled.flatMap((file) =>
      findLiterals(file, readFileSync(join(checkout, file), 'utf8')),
    );
    if (hits.length > 0) {
      problems.push(
        `Literal colours; use a token from apps/erc-mission-control/src/styles.scss:\n` +
          hits.map(formatHit).join('\n'),
      );
    }
  }
  return problems;
}

/** `file` relative to `checkout`, with symlinked directories resolved as git does. */
export function relativeTo(checkout, file) {
  return relative(checkout, join(realpathSync(dirname(file)), basename(file)));
}
