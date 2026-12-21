import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth, type UserRecord } from 'firebase-admin/auth';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEMO_PROJECT_ID,
  parseSeedArgs,
  seedJudges,
  validateEntries,
  type JudgeSeedEntry,
} from './seed-judges.ts';

// Host comes from FIREBASE_AUTH_EMULATOR_HOST, set by `firebase emulators:exec`
// (port 9299, firebase.seed-test.json).
const EMULATOR_HOST = process.env['FIREBASE_AUTH_EMULATOR_HOST'];
const SCRIPT = resolve(import.meta.dirname, 'seed-judges.ts');
const FIXTURE = resolve(import.meta.dirname, 'judges.emulator.json');
const fixture: JudgeSeedEntry[] = JSON.parse(readFileSync(FIXTURE, 'utf8'));

let app: App;
let auth: Auth;
let tempDir: string;

async function listAllUsers(): Promise<UserRecord[]> {
  return (await auth.listUsers(1000)).users;
}

function providerIds(user: UserRecord): string[] {
  return user.providerData.map((p) => p.providerId).sort();
}

/** Password sign-in through the emulator's REST API; true when it succeeds. */
async function canSignInWithPassword(email: string, password: string): Promise<boolean> {
  const response = await fetch(
    `http://${EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  return response.ok;
}

function runCli(args: string[]) {
  return spawnSync(
    process.execPath,
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', SCRIPT, ...args],
    { encoding: 'utf8', env: process.env },
  );
}

beforeAll(() => {
  if (!EMULATOR_HOST) {
    throw new Error('FIREBASE_AUTH_EMULATOR_HOST is not set; run via `npx nx test seed-judges`.');
  }
  app = initializeApp({ projectId: DEMO_PROJECT_ID }, 'seed-judges-spec');
  auth = getAuth(app);
  tempDir = mkdtempSync(join(tmpdir(), 'seed-judges-'));
});

beforeEach(async () => {
  const response = await fetch(
    `http://${EMULATOR_HOST}/emulator/v1/projects/${DEMO_PROJECT_ID}/accounts`,
    { method: 'DELETE' },
  );
  expect(response.ok).toBe(true);
});

afterAll(async () => {
  await deleteApp(app);
  rmSync(tempDir, { recursive: true, force: true });
});

describe('seedJudges against the Auth emulator', () => {
  it('is idempotent and writes the role claim from the input', async () => {
    const silent = () => undefined;

    const first = await seedJudges(fixture, auth, silent);
    expect(first.map((r) => r.action)).toEqual(fixture.map(() => 'created'));
    const countAfterFirst = (await listAllUsers()).length;

    const second = await seedJudges(fixture, auth, silent);
    expect(second.map((r) => r.action)).toEqual(fixture.map(() => 'updated'));
    expect(second.map((r) => r.uid)).toEqual(first.map((r) => r.uid));

    const users = await listAllUsers();
    expect(users).toHaveLength(countAfterFirst);
    expect(users).toHaveLength(fixture.length);

    for (const entry of fixture) {
      const user = await auth.getUserByEmail(entry.email);
      expect(user.displayName).toBe(entry.displayName);
      expect(user.emailVerified).toBe(true);
      if (entry.role === null) {
        expect(user.customClaims?.['role']).toBeUndefined();
      } else {
        expect(user.customClaims?.['role']).toBe(entry.role);
      }
    }
  });

  it('creates a password-less Google judge without a password provider', async () => {
    const google = fixture.find((e) => e.password === null)!;
    await seedJudges(fixture, auth, () => undefined);
    await seedJudges(fixture, auth, () => undefined);

    const user = await auth.getUserByEmail(google.email);
    expect(user.emailVerified).toBe(true);
    expect(user.customClaims?.['role']).toBe(google.role);
    expect(providerIds(user)).not.toContain('password');
    expect(user.passwordHash).toBeUndefined();
  });

  it('keeps an existing password when the judge is re-seeded with password null', async () => {
    const [judge] = fixture.filter((e) => e.password !== null);
    await seedJudges([judge], auth, () => undefined);
    const { uid } = await auth.getUserByEmail(judge.email);

    await seedJudges([{ ...judge, password: null }], auth, () => undefined);

    const user = await auth.getUserByEmail(judge.email);
    expect(user.uid).toBe(uid);
    expect(providerIds(user)).toContain('password');
    expect(await canSignInWithPassword(judge.email, judge.password!)).toBe(true);
  });

  it('marks an existing unverified account verified on re-seed', async () => {
    const [judge] = fixture.filter((e) => e.password !== null);
    await auth.createUser({ email: judge.email, password: judge.password!, emailVerified: false });

    await seedJudges([judge], auth, () => undefined);

    expect((await auth.getUserByEmail(judge.email)).emailVerified).toBe(true);
  });

  it('clears the role claim when a judge is re-seeded with role null', async () => {
    const [judge] = fixture.filter((e) => e.role !== null);
    await seedJudges([judge], auth, () => undefined);
    await seedJudges([{ ...judge, role: null }], auth, () => undefined);

    const user = await auth.getUserByEmail(judge.email);
    expect(user.customClaims?.['role']).toBeUndefined();
  });

  it('keeps claims it does not own when re-seeding, with or without a role', async () => {
    const [judge] = fixture.filter((e) => e.role !== null);
    await seedJudges([judge], auth, () => undefined);
    const { uid } = await auth.getUserByEmail(judge.email);
    await auth.setCustomUserClaims(uid, { role: judge.role, task: 't1' });

    await seedJudges([judge], auth, () => undefined);
    expect((await auth.getUser(uid)).customClaims).toEqual({ role: judge.role, task: 't1' });

    await seedJudges([{ ...judge, role: null }], auth, () => undefined);
    expect((await auth.getUser(uid)).customClaims).toEqual({ task: 't1' });
  });

  it('prints one line per user and the sign-in-again reminder, never the password', async () => {
    const lines: string[] = [];
    await seedJudges(fixture, auth, (line) => lines.push(line));

    expect(lines.slice(0, fixture.length)).toEqual(
      fixture.map((e) => `created ${e.email} role=${e.role ?? 'null'}`),
    );
    expect(lines.at(-1)).toMatch(/signs in again/);
    expect(lines.join('\n')).not.toContain(fixture[0].password!);
  });

  it('rejects an invalid role before writing any user', async () => {
    const input = [...fixture, { ...fixture[0], email: 'bad@example.test', role: 'admin' }];

    await expect(seedJudges(input, auth, () => undefined)).rejects.toThrow(/role must be one of/);
    expect(await listAllUsers()).toHaveLength(0);
  });
});

describe('seed-judges CLI', () => {
  it('seeds the emulator from a file', async () => {
    const result = runCli(['--file', FIXTURE, '--emulator']);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('created jo.judge@example.test role=judge');
    expect(result.stdout).not.toContain(fixture[0].password!);
    expect(await listAllUsers()).toHaveLength(fixture.length);
  });

  it('exits non-zero and creates no users on an invalid role', async () => {
    const file = join(tempDir, 'invalid.local.json');
    writeFileSync(file, JSON.stringify([fixture[0], { ...fixture[1], role: 'superJudge' }]));

    const result = runCli(['--file', file, '--emulator']);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/role must be one of/);
    expect(result.stderr).not.toContain(fixture[0].password!);
    expect(await listAllUsers()).toHaveLength(0);
  });

  it('refuses a production run while FIREBASE_AUTH_EMULATOR_HOST is set', async () => {
    // The spec runs under emulators:exec, so the variable is set here.
    const result = runCli(['--file', FIXTURE, '--project', 'erc-mission-control']);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/FIREBASE_AUTH_EMULATOR_HOST is set/);
    expect(result.stdout).not.toContain('PRODUCTION');
    expect(await listAllUsers()).toHaveLength(0);
  });
});

describe('validateEntries', () => {
  it('accepts the committed emulator fixture', () => {
    expect(validateEntries(fixture)).toEqual(fixture);
  });

  it('collects every problem without echoing passwords', () => {
    const secret = 'super-secret-password';
    const run = () =>
      validateEntries([
        { email: 'not-an-email', displayName: '', role: 'judge', password: secret },
        { email: 'a@example.test', displayName: 'A', role: 'judge', password: '123' },
        { email: 'a@example.test', displayName: 'A', role: 'judge', password: secret },
        'nope',
      ]);

    expect(run).toThrow(/entry 0: invalid email/);
    expect(run).toThrow(/entry 0: displayName/);
    expect(run).toThrow(/entry 1: password/);
    expect(run).toThrow(/entry 2: duplicate email/);
    expect(run).toThrow(/entry 3: must be an object/);
    expect(run).not.toThrow(new RegExp(secret));
  });

  it('accepts a null password and rejects other non-string passwords', () => {
    const base = { email: 'g@example.test', displayName: 'G', role: 'judge' };

    expect(validateEntries([{ ...base, password: null }])).toEqual([{ ...base, password: null }]);
    expect(() => validateEntries([{ ...base, password: 123456 }])).toThrow(/entry 0: password/);
    expect(() => validateEntries([{ ...base }])).toThrow(/entry 0: password/);
  });

  it('rejects a non-array input', () => {
    expect(() => validateEntries({ email: 'a@example.test' })).toThrow(/JSON array/);
  });
});

describe('parseSeedArgs', () => {
  it('defaults to the demo project in emulator mode', () => {
    expect(parseSeedArgs(['--file', 'x.json', '--emulator'])).toEqual({
      file: 'x.json',
      projectId: DEMO_PROJECT_ID,
      emulator: true,
    });
  });

  it('refuses a real run without --project erc-mission-control', () => {
    expect(() => parseSeedArgs(['--file', 'x.json'])).toThrow(/Refusing/);
    expect(() => parseSeedArgs(['--file', 'x.json', '--project', 'other'])).toThrow(/Refusing/);
  });

  it('accepts an explicit production project', () => {
    expect(parseSeedArgs(['--file=x.json', '--project=erc-mission-control']).projectId).toBe(
      'erc-mission-control',
    );
  });

  it('requires --file', () => {
    expect(() => parseSeedArgs(['--emulator'])).toThrow(/--file/);
  });
});
