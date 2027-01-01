// Pipes payloads into the Claude Code hooks of .claude/settings.json and checks what Claude gets back:
// stderr with exit code 2 reaches it, anything else doesn't.
//
// Git, oxlint and the colour check are real. tsc, ngc and nx are stubs that log their call and fail
// when a file of the checkout holds BADTYPE or BADTEST.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const WORKSPACE = resolve(import.meta.dirname, '../..');
const HOOKS = join(WORKSPACE, '.claude/hooks');
const SETTINGS = JSON.parse(readFileSync(join(WORKSPACE, '.claude/settings.json'), 'utf8'));

// As in the registered commands: check-ui-literals.ts has no package.json with a `type`.
const NO_WARNING = '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON';

const CLEAN = 'export const one = 1;\n';
const UNUSED = 'export function f() {\n  const leftover = 1;\n}\n';
const SOURCE = 'libs/data-access/src/lib/a.ts';
const STYLES = 'apps/erc-mission-control/src/app/home/home.scss';

let base: string;
let repo: string;

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'agent-hooks-')));
  mkdirSync(join(base, 'tmp'));
  repo = createRepository('repo');
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]) {
  const identity = ['-c', 'user.name=Test', '-c', 'user.email=test@example.test'];
  execFileSync('git', ['-C', cwd, ...identity, ...args], { stdio: 'pipe' });
}

function write(dir: string, file: string, content: string) {
  const path = join(dir, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return path;
}

function createRepository(name: string) {
  const dir = join(base, name);
  write(dir, '.gitignore', 'node_modules\ndist\n');
  write(dir, SOURCE, CLEAN);
  write(dir, 'README.md', 'Read me\n');
  write(
    dir,
    'libs/data-access/tsconfig.json',
    '{ "angularCompilerOptions": {}, "references": [] }',
  );
  write(dir, 'libs/data-access/tsconfig.lib.json', '{}');
  write(dir, 'libs/data-access/tsconfig.lib.prod.json', '{}');
  write(dir, 'tools/seed-judges/tsconfig.json', '{}');
  cpSync(join(WORKSPACE, '.oxlintrc.json'), join(dir, '.oxlintrc.json'));

  const bin = join(dir, 'node_modules/.bin');
  mkdirSync(bin, { recursive: true });
  symlinkSync(realpathSync(join(WORKSPACE, 'node_modules/.bin/oxlint')), join(bin, 'oxlint'));
  for (const [tool, marker] of [
    ['tsc', 'BADTYPE'],
    ['ngc', 'BADTYPE'],
    ['nx', 'BADTEST'],
  ]) {
    writeFileSync(
      join(bin, tool),
      `#!/bin/sh\necho "${tool} $*" >> "${base}/calls.log"\nif grep -rn ${marker} libs; then printf '\\033[91mred\\033[0m'; exit 1; fi\n`,
    );
    chmodSync(join(bin, tool), 0o755);
  }

  git(base, 'init', '-q', dir);
  git(dir, 'add', '.');
  git(dir, 'commit', '-qm', 'base');
  return dir;
}

function addWorktree(name: string) {
  const dir = join(base, name);
  git(repo, 'worktree', 'add', '-q', dir);
  symlinkSync(join(repo, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}

function environment(extra: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, TMPDIR: join(base, 'tmp'), ...extra };
  // Nx sets FORCE_COLOR, and Node warns on stderr when NO_COLOR is set as well.
  delete env['NO_COLOR'];
  return env;
}

function run(script: string, payload: unknown, env?: Record<string, string>) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [NO_WARNING, join(HOOKS, script)],
    {
      cwd: base,
      env: environment(env),
      input: typeof payload === 'string' ? payload : JSON.stringify(payload),
      encoding: 'utf8',
    },
  );
  return { status, stdout, stderr };
}

const edited = (file: string, cwd = repo) =>
  run('check-edited-file.mjs', {
    session_id: 's1',
    cwd,
    tool_name: 'Edit',
    tool_input: { file_path: file },
  });

const endOfTurn = (extra: object = {}, env?: Record<string, string>) =>
  run('end-of-turn.mjs', { session_id: 's1', cwd: repo, stop_hook_active: false, ...extra }, env);

const calls = () =>
  existsSync(join(base, 'calls.log')) ? readFileSync(join(base, 'calls.log'), 'utf8') : '';

const PASSED = { status: 0, stdout: '', stderr: '' };

describe('after an edit', () => {
  it('reports a lint error in the edited file', () => {
    const result = edited(write(repo, SOURCE, UNUSED));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`${SOURCE}:2`);
    expect(result.stderr).toContain('leftover');
  });

  it('reports a literal colour in a style of the app', () => {
    const result = edited(write(repo, STYLES, ':host {\n  color: #f00;\n}\n'));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`${STYLES}:2: #f00`);
  });

  it('passes a clean file and checks no other file', () => {
    write(repo, 'libs/data-access/src/lib/other.ts', UNUSED);
    expect(edited(write(repo, SOURCE, CLEAN))).toEqual(PASSED);
    expect(edited(write(repo, STYLES, ':host {\n  color: var(--color-text);\n}\n'))).toEqual(
      PASSED,
    );
    expect(calls()).toBe('');
  });

  it('skips files it does not cover, ignored files and files that are gone', () => {
    expect(edited(join(repo, 'README.md'))).toEqual(PASSED);
    expect(edited(write(repo, 'dist/main.js', UNUSED))).toEqual(PASSED);
    expect(edited(join(repo, 'libs/none/gone.ts'))).toEqual(PASSED);
  });

  it.each(['{}', '', 'not json', 'null', '{"tool_input":{}}'])(
    'passes the payload %j',
    (payload) => {
      expect(run('check-edited-file.mjs', payload)).toEqual(PASSED);
    },
  );

  it('resolves a relative path against the cwd of the session', () => {
    write(repo, SOURCE, UNUSED);
    expect(edited('src/lib/a.ts', join(repo, 'libs/data-access')).status).toBe(2);
  });

  it('skips a file of another repository', () => {
    const other = createRepository('other');
    expect(edited(write(other, SOURCE, UNUSED))).toEqual(PASSED);
  });

  it('fails when the linter is not installed', () => {
    rmSync(join(repo, 'node_modules/.bin/oxlint'));
    const result = edited(join(repo, SOURCE));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('oxlint is not installed');
  });
});

describe('at the end of a turn', () => {
  it('runs nothing when nothing changed', () => {
    expect(endOfTurn()).toEqual(PASSED);
    expect(calls()).toBe('');
  });

  it('reports errors in a file changed without the edit tools', () => {
    write(repo, SOURCE, UNUSED);
    write(repo, STYLES, 'a { color: #f00; }\n');
    const result = endOfTurn();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`${SOURCE}:2`);
    expect(result.stderr).toContain(`${STYLES}:1: #f00`);
  });

  it('reports type errors and failing tests', () => {
    write(repo, SOURCE, `${CLEAN}// BADTYPE BADTEST\n`);
    const result = endOfTurn();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('typecheck of libs/data-access/tsconfig.lib.json failed');
    expect(result.stderr).toContain('unit tests failed (npx nx run data-access:test)');
    expect(result.stderr).toContain('red');
    expect(result.stderr).not.toContain('\u001b');
    expect(result.stderr).toContain(SOURCE);
  });

  it('checks every project once, Angular ones with ngc, and runs the unit tests', () => {
    write(repo, SOURCE, 'export const two = 2;\n');
    expect(endOfTurn()).toEqual(PASSED);
    const lines = calls().trim().split('\n').sort();
    expect(lines).toEqual([
      'ngc -p libs/data-access/tsconfig.lib.json --noEmit --pretty false',
      'nx run agent-hooks:test --output-style=static',
      'nx run data-access:test --output-style=static',
      'nx run erc-mission-control:test --output-style=static',
      'nx run functions:unit-test --output-style=static',
      'nx run ui-literals:test --output-style=static',
      'tsc -p tools/seed-judges/tsconfig.json --noEmit --pretty false',
    ]);
  });

  it('runs no typecheck or tests for documentation', () => {
    write(repo, 'README.md', 'Changed\n');
    write(repo, 'context/notes.md', 'New\n');
    expect(endOfTurn()).toEqual(PASSED);
    expect(calls()).toBe('');
  });

  it('does not repeat checks that passed until something changes', () => {
    write(repo, SOURCE, 'export const two = 2;\n');
    endOfTurn();
    const first = calls();
    expect(endOfTurn()).toEqual(PASSED);
    expect(calls()).toBe(first);

    write(repo, SOURCE, `${CLEAN}// BADTYPE\n`);
    expect(endOfTurn().stderr).toContain('typecheck of');
    expect(endOfTurn().status).toBe(2);
  });

  it('sends Claude back only once', () => {
    write(repo, SOURCE, UNUSED);
    expect(endOfTurn({ stop_hook_active: true })).toEqual(PASSED);
  });

  it('checks the checkout of the session, not the one it started in', () => {
    const worktree = addWorktree('worktree');
    write(repo, SOURCE, UNUSED);
    expect(endOfTurn({ cwd: worktree }, { CLAUDE_PROJECT_DIR: repo })).toEqual(PASSED);
  });

  it('also checks a worktree where Claude edited a file', () => {
    const worktree = addWorktree('worktree');
    edited(write(worktree, SOURCE, UNUSED));
    const result = endOfTurn();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`In ${worktree}:`);
  });

  it.each(['oxlint', 'ngc', 'tsc', 'nx'])('fails when %s is not installed', (tool) => {
    write(repo, SOURCE, 'export const two = 2;\n');
    rmSync(join(repo, 'node_modules/.bin', tool));
    const result = endOfTurn();
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`${tool} is not installed`);
  });

  it('tells the user when it is outside a checkout', () => {
    const result = endOfTurn({ cwd: base, session_id: 's2' });
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout).systemMessage).toContain('nothing was checked');
  });
});

describe('the registered commands', () => {
  const commands: [string, { command: string; timeout: number }][] = Object.entries(
    SETTINGS.hooks as Record<string, { hooks: { command: string; timeout: number }[] }[]>,
  ).flatMap(([event, groups]) =>
    groups.flatMap((group) =>
      group.hooks.map((hook): [string, { command: string; timeout: number }] => [event, hook]),
    ),
  );

  it.each(commands)('%s finds its script from a subfolder of a worktree', (_event, hook) => {
    const worktree = addWorktree('worktree');
    cpSync(HOOKS, join(worktree, '.claude/hooks'), { recursive: true });
    const result = spawnSync('sh', ['-c', hook.command], {
      cwd: join(worktree, 'libs/data-access'),
      env: environment({ CLAUDE_PROJECT_DIR: '/nonexistent' }),
      input: JSON.stringify({ cwd: worktree, stop_hook_active: true }),
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(hook.command).toContain(NO_WARNING);
    // Seconds, not milliseconds.
    expect(hook.timeout).toBeLessThanOrEqual(180);
  });
});
