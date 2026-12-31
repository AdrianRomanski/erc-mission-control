import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type App, deleteApp, initializeApp } from 'firebase-admin/app';
import { type Auth, getAuth } from 'firebase-admin/auth';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The built bundle in the Functions emulator, with real tokens from the Auth emulator
// (firebase.functions-test.json, demo project).
const PROJECT = 'demo-erc-mission-control';
const FUNCTIONS_URL = `http://127.0.0.1:5101/${PROJECT}/europe-central2`;
const AUTH_HOST = '127.0.0.1:9390';
const PASSWORD = 'test-password-1';

interface Answer {
  status: number;
  result?: any;
  error?: { status: string; message: string; details?: unknown };
}

let app: App;
let auth: Auth;

async function call(name: string, data: unknown, token?: string): Promise<Answer> {
  const response = await fetch(`${FUNCTIONS_URL}/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ data }),
  });
  return { status: response.status, ...((await response.json()) as object) };
}

/** The ID token, or null when the password is refused. */
async function signIn(email: string, password = PASSWORD): Promise<string | null> {
  const response = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  return response.ok ? ((await response.json()) as { idToken: string }).idToken : null;
}

async function account(name: string, claims: object | null): Promise<string> {
  const { uid } = await auth.createUser({
    email: `${name}@example.test`,
    displayName: name,
    emailVerified: true,
    password: PASSWORD,
  });
  await auth.setCustomUserClaims(uid, claims);
  return uid;
}

async function headToken(): Promise<string> {
  return (await signIn('hanna@example.test'))!;
}

/** Auth keeps the revocation time in whole seconds, and a token of the same second stays valid. */
const nextSecond = () => new Promise((resolve) => setTimeout(resolve, 1100));

beforeAll(() => {
  process.env['FIREBASE_AUTH_EMULATOR_HOST'] = AUTH_HOST;
  app = initializeApp({ projectId: PROJECT }, 'judges-smoke');
  auth = getAuth(app);
});

afterAll(() => deleteApp(app));

let hanna: string;

beforeEach(async () => {
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer owner' },
  });
  hanna = await account('hanna', { role: 'headJudge' });
});

const INVITE = {
  email: 'New.Judge@example.test',
  name: 'New Judge',
  role: 'judge',
  tasks: ['probing'],
  access: 'password',
};

describe('who may call', () => {
  const calls: [string, unknown][] = [
    ['listJudges', {}],
    ['inviteJudge', INVITE],
    ['updateJudge', { uid: 'x', name: 'x', role: 'headJudge', tasks: [] }],
    ['resetJudgeAccess', { uid: 'x' }],
  ];

  it.each(calls)('%s refuses a visitor and everyone but the head judge', async (name, data) => {
    await account('jo', { role: 'judge' });
    await account('tom', { role: 'taskMainJudge' });
    await account('nora', null);

    expect((await call(name, data)).error?.status).toBe('UNAUTHENTICATED');
    for (const user of ['jo', 'tom', 'nora']) {
      const token = (await signIn(`${user}@example.test`))!;
      expect((await call(name, data, token)).error?.status).toBe('PERMISSION_DENIED');
    }
    expect((await auth.listUsers()).users).toHaveLength(4);
  });

  it('refuses a head judge who lost the role, although the token still names it', async () => {
    const token = await headToken();
    await auth.setCustomUserClaims(hanna, { role: 'judge' });

    expect((await call('listJudges', {}, token)).error?.status).toBe('PERMISSION_DENIED');
  });

  it('refuses a token from before the sessions were revoked', async () => {
    const token = await headToken();
    await nextSecond();
    await auth.revokeRefreshTokens(hanna);

    expect((await call('listJudges', {}, token)).error?.status).toBe('UNAUTHENTICATED');
  });
});

describe('inviteJudge', () => {
  it('creates a verified account with role and tasks, and a password that works', async () => {
    const { result } = await call('inviteJudge', INVITE, await headToken());

    expect(result.judge).toEqual({
      uid: expect.any(String),
      email: 'new.judge@example.test',
      name: 'New Judge',
      role: 'judge',
      tasks: ['probing'],
      // The emulator counts creating an account as a sign-in; judges.spec.ts covers "never".
      lastSignInAt: expect.any(String),
    });
    const user = await auth.getUser(result.judge.uid);
    expect(user.emailVerified).toBe(true);
    expect(user.customClaims).toEqual({ role: 'judge', tasks: ['probing'] });
    expect(await signIn('new.judge@example.test', result.password)).not.toBeNull();
  });

  it('returns no password when the judge gets a link', async () => {
    const { result } = await call('inviteJudge', { ...INVITE, access: 'link' }, await headToken());

    expect(result.password).toBeNull();
  });

  it('leaves an account that has access as it is', async () => {
    await account('jo', { role: 'taskMainJudge' });

    const { error } = await call(
      'inviteJudge',
      { ...INVITE, email: 'JO@example.test' },
      await headToken(),
    );

    expect(error?.status).toBe('ALREADY_EXISTS');
    const jo = await auth.getUserByEmail('jo@example.test');
    expect(jo.customClaims).toEqual({ role: 'taskMainJudge' });
    expect(await signIn('jo@example.test')).not.toBeNull();
  });

  it('gives access again to an account without a role, and ends its old password', async () => {
    const uid = await account('nora', { other: 1 });

    const { result } = await call(
      'inviteJudge',
      { ...INVITE, email: 'nora@example.test' },
      await headToken(),
    );

    expect(result.judge.uid).toBe(uid);
    expect((await auth.getUser(uid)).customClaims).toEqual({
      other: 1,
      role: 'judge',
      tasks: ['probing'],
    });
    expect(await signIn('nora@example.test')).toBeNull();
  });

  it('unlinks the Google account of whoever used the account before', async () => {
    const uid = await account('nora', null);
    await auth.updateUser(uid, {
      providerToLink: { providerId: 'google.com', uid: 'g1', email: 'other@example.test' },
    });

    await call('inviteJudge', { ...INVITE, email: 'nora@example.test' }, await headToken());

    const { providerData } = await auth.getUser(uid);
    expect(providerData.map(({ providerId }) => providerId)).toEqual(['password']);
  });

  it('creates nothing from a request that is not valid', async () => {
    const { error } = await call('inviteJudge', { ...INVITE, role: 'admin' }, await headToken());

    expect(error?.status).toBe('INVALID_ARGUMENT');
    expect(error?.details).toEqual({ role: 'Choose a role.' });
    expect((await auth.listUsers()).users).toHaveLength(1);
  });
});

describe('updateJudge', () => {
  it('changes name, role and tasks, and keeps claims of other features', async () => {
    const uid = await account('jo', { role: 'judge', tasks: ['probing'], other: 1 });

    const { result } = await call(
      'updateJudge',
      { uid, name: 'Jo Judge', role: 'taskMainJudge', tasks: ['traverse'] },
      await headToken(),
    );

    expect(result.judge).toMatchObject({
      name: 'Jo Judge',
      role: 'taskMainJudge',
      tasks: ['traverse'],
    });
    expect((await auth.getUser(uid)).customClaims).toEqual({
      other: 1,
      role: 'taskMainJudge',
      tasks: ['traverse'],
    });
  });

  it('takes the access away and ends the sessions', async () => {
    const uid = await account('jo', { role: 'judge', tasks: ['probing'] });
    const token = (await signIn('jo@example.test'))!;
    await nextSecond();

    await call('updateJudge', { uid, name: 'Jo', role: null, tasks: [] }, await headToken());

    expect((await auth.getUser(uid)).customClaims ?? {}).toEqual({});
    await expect(auth.verifyIdToken(token, true)).rejects.toMatchObject({
      code: 'auth/id-token-revoked',
    });
  });

  it("keeps the head judge's own role, but lets them change their name", async () => {
    const token = await headToken();
    const own = { uid: hanna, name: 'Hanna Head', tasks: [] };

    for (const role of ['judge', null]) {
      const { error } = await call('updateJudge', { ...own, role }, token);
      expect(error?.status).toBe('FAILED_PRECONDITION');
    }
    const { result } = await call('updateJudge', { ...own, role: 'headJudge' }, token);
    expect(result.judge).toMatchObject({ name: 'Hanna Head', role: 'headJudge' });
  });

  it('gives no access to an account without it: that takes an invite, with a new password', async () => {
    const uid = await account('nora', null);

    const { error } = await call(
      'updateJudge',
      { uid, name: 'Nora', role: 'judge', tasks: [] },
      await headToken(),
    );

    expect(error?.status).toBe('FAILED_PRECONDITION');
    expect((await auth.getUser(uid)).customClaims ?? {}).toEqual({});
  });

  it('says when the account is gone', async () => {
    const { error } = await call(
      'updateJudge',
      { uid: 'gone', name: 'x', role: 'judge', tasks: [] },
      await headToken(),
    );

    expect(error?.status).toBe('NOT_FOUND');
  });
});

describe('resetJudgeAccess', () => {
  it('replaces the password, ends the sessions, and keeps role and tasks', async () => {
    const claims = { role: 'judge', tasks: ['probing'] };
    const uid = await account('jo', claims);
    const token = (await signIn('jo@example.test'))!;
    await nextSecond();

    const { result } = await call('resetJudgeAccess', { uid }, await headToken());

    expect(await signIn('jo@example.test')).toBeNull();
    expect(await signIn('jo@example.test', result.password)).not.toBeNull();
    expect((await auth.getUser(uid)).customClaims).toEqual(claims);
    await expect(auth.verifyIdToken(token, true)).rejects.toMatchObject({
      code: 'auth/id-token-revoked',
    });
  });

  it("refuses the head judge's own account and one without access", async () => {
    const nora = await account('nora', null);
    const token = await headToken();

    for (const uid of [hanna, nora]) {
      const { error } = await call('resetJudgeAccess', { uid }, token);
      expect(error?.status).toBe('FAILED_PRECONDITION');
    }
    expect(await signIn('hanna@example.test')).not.toBeNull();
  });
});

describe('resetJudgeAccess for a changed email', () => {
  it('does not vouch for an email that nobody verified', async () => {
    const uid = await account('jo', { role: 'judge' });
    await auth.updateUser(uid, { email: 'colleague@example.test', emailVerified: false });

    const { error } = await call('resetJudgeAccess', { uid }, await headToken());

    expect(error?.status).toBe('FAILED_PRECONDITION');
    expect((await auth.getUser(uid)).emailVerified).toBe(false);
  });
});

describe('the deployed package', () => {
  it('has only what the functions use, not the packages of the shared library', () => {
    const file = resolve(import.meta.dirname, '../../../dist/apps/functions/package.json');
    const { dependencies } = JSON.parse(readFileSync(file, 'utf8'));

    expect(Object.keys(dependencies).sort()).toEqual(['firebase-admin', 'firebase-functions']);
  });
});

describe('listJudges', () => {
  it('lists every account, also seeded ones and those without access', async () => {
    await account('jo', { role: 'judge', tasks: ['probing'] });
    await account('nora', null);

    const { result } = await call('listJudges', {}, await headToken());

    const byName = Object.fromEntries(result.judges.map((j: { name: string }) => [j.name, j]));
    expect(Object.keys(byName).sort()).toEqual(['hanna', 'jo', 'nora']);
    expect(byName['jo']).toMatchObject({ role: 'judge', tasks: ['probing'] });
    expect(byName['hanna'].lastSignInAt).toEqual(expect.any(String));
    expect(byName['nora'].role).toBeNull();
  });
});
