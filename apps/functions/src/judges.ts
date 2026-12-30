import { getApps, initializeApp } from 'firebase-admin/app';
import { type Auth, type UserRecord, getAuth } from 'firebase-admin/auth';
import { type CallableRequest, HttpsError, onCall } from 'firebase-functions/https';
import { logger } from 'firebase-functions';

// Hidden from Nx, or data-access's own packages (Angular, the client SDK) would be deployed with the
// functions; project.json names both files as inputs instead.
// nx-ignore-next-line
import {
  type InvitedJudge,
  type JudgeAccount,
  type JudgeList,
  type JudgePassword,
  type JudgeProblems,
  type ParsedJudge,
  type UpdatedJudge,
  hasTasks,
  parseInvite,
  parseReset,
  parseUpdate,
  tasksOfClaim,
} from '../../../libs/data-access/src/lib/judge-access';
// nx-ignore-next-line
import { type JudgeRole, isJudgeRole } from '../../../libs/data-access/src/lib/roles';
import { createPassword } from './password';

// Judge accounts (S-10, FR-003). Firebase Auth is the only store: role and tasks are claims of the
// account. Passwords and emails never go to the logs.

const PAGE = 1000;

/** Every account, also those without access. */
export const listJudges = callable('listJudges', async (request): Promise<JudgeList> => {
  const auth = adminAuth();
  await requireHeadJudge(auth, request);
  const judges: JudgeAccount[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(PAGE, pageToken);
    judges.push(...page.users.map(toJudge));
    pageToken = page.pageToken;
  } while (pageToken);
  return { judges };
});

/** Creates the account, or gives access again to one that lost it. The app sends the email. */
export const inviteJudge = callable('inviteJudge', async (request): Promise<InvitedJudge> => {
  const auth = adminAuth();
  await requireHeadJudge(auth, request);
  const { email, name, role, tasks, access } = valid(parseInvite(request.data));

  const existing = await findByEmail(auth, email);
  if (existing && roleOf(existing)) {
    throw new HttpsError('already-exists', 'This email already has access.');
  }
  // Always a new password and no linked Google account, so whoever used the account before is out.
  // Verified, because the head judge vouches for the email: the rules ask for it, and a Google
  // sign-in to an unverified account would delete its password. Google links again by itself.
  const password = createPassword();
  const profile = { displayName: name, emailVerified: true, password };
  let uid: string;
  try {
    if (existing) {
      uid = existing.uid;
      const providersToUnlink = existing.providerData
        .map(({ providerId }) => providerId)
        .filter((id) => id !== 'password');
      await auth.updateUser(uid, { ...profile, disabled: false, providersToUnlink });
      await auth.revokeRefreshTokens(uid);
    } else {
      uid = (await auth.createUser({ ...profile, email })).uid;
    }
  } catch (error) {
    // Two invites at the same time: the other one created the account.
    if (codeOf(error) === 'auth/email-already-exists') {
      throw new HttpsError('already-exists', 'This email already has access.');
    }
    throw error;
  }
  await setAccess(auth, uid, existing?.customClaims, role, tasks);
  return {
    judge: toJudge(await auth.getUser(uid)),
    password: access === 'password' ? password : null,
  };
});

/** Changes name, role and tasks. No role takes the access away; the account stays for its scores. */
export const updateJudge = callable('updateJudge', async (request): Promise<UpdatedJudge> => {
  const auth = adminAuth();
  const caller = await requireHeadJudge(auth, request);
  const { uid, name, role, tasks } = valid(parseUpdate(request.data));
  if (uid === caller.uid && role !== 'headJudge') {
    // Otherwise the last head judge could lock everybody out.
    throw new HttpsError('failed-precondition', "You can't change your own role.");
  }
  const user = await findByUid(auth, uid);
  if (!roleOf(user)) {
    // An invite also ends the old password, which an update wouldn't.
    throw new HttpsError('failed-precondition', 'This judge has no access. Invite them again.');
  }
  await auth.updateUser(uid, { displayName: name });
  await setAccess(auth, uid, user.customClaims, role, tasks);
  if (role === null) {
    await auth.revokeRefreshTokens(uid);
  }
  return { judge: toJudge(await auth.getUser(uid)) };
});

/** Sets a new password, which also signs the judge out everywhere. */
export const resetJudgeAccess = callable(
  'resetJudgeAccess',
  async (request): Promise<JudgePassword> => {
    const auth = adminAuth();
    const caller = await requireHeadJudge(auth, request);
    const { uid } = valid(parseReset(request.data));
    if (uid === caller.uid) {
      throw new HttpsError('failed-precondition', "You can't reset your own access.");
    }
    const user = await findByUid(auth, uid);
    if (!roleOf(user)) {
      throw new HttpsError('failed-precondition', 'This judge has no access. Invite them again.');
    }
    // Runs name their judges by email, and a user can change their own. Only an invite vouches for one.
    if (!user.emailVerified) {
      throw new HttpsError(
        'failed-precondition',
        "This account's email isn't verified. Take the access away, then invite the judge again.",
      );
    }
    const password = createPassword();
    await auth.updateUser(uid, { password });
    await auth.revokeRefreshTokens(uid);
    return { password };
  },
);

function callable<T>(name: string, handler: (request: CallableRequest) => Promise<T>) {
  return onCall((request) => handler(request).catch((error) => refuse(name, error)));
}

/**
 * Left to itself, `onCall` logs the whole error, and one of the Admin SDK can hold the request it
 * made, with the access token of the service account.
 */
export function refuse(name: string, error: unknown): never {
  if (error instanceof HttpsError) {
    throw error;
  }
  const code = codeOf(error);
  if (code === 'auth/invalid-email') {
    // Auth is stricter than the contract.
    const problems: JudgeProblems = { email: 'Enter a valid email.' };
    throw new HttpsError('invalid-argument', 'The request is not valid.', problems);
  }
  logger.error(`${name} failed`, { code: String(code) });
  throw new HttpsError('internal', 'INTERNAL');
}

function adminAuth(): Auth {
  return getAuth(getApps()[0] ?? initializeApp());
}

/**
 * A token stays valid for up to an hour after its role was taken away or its session revoked, so
 * the caller's account decides, not the token.
 */
async function requireHeadJudge(auth: Auth, request: CallableRequest): Promise<UserRecord> {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first.');
  }
  let caller: UserRecord;
  try {
    caller = await auth.getUser(request.auth.uid);
  } catch (error) {
    if (codeOf(error) === 'auth/user-not-found') {
      throw new HttpsError('unauthenticated', 'Sign in first.');
    }
    throw error;
  }
  const revokedAt = caller.tokensValidAfterTime ? Date.parse(caller.tokensValidAfterTime) : 0;
  if (caller.disabled || request.auth.token.auth_time * 1000 < revokedAt) {
    throw new HttpsError('unauthenticated', 'Sign in again.');
  }
  if (roleOf(caller) !== 'headJudge') {
    throw new HttpsError('permission-denied', 'Only the head judge manages access.');
  }
  return caller;
}

function valid<T>(parsed: ParsedJudge<T>): T {
  if (!parsed.ok) {
    throw new HttpsError('invalid-argument', 'The request is not valid.', parsed.problems);
  }
  return parsed.value;
}

/** Changes `role` and `tasks` only; claims of other features stay. */
async function setAccess(
  auth: Auth,
  uid: string,
  current: UserRecord['customClaims'],
  role: JudgeRole | null,
  tasks: string[],
): Promise<void> {
  const { role: _role, tasks: _tasks, ...others } = current ?? {};
  await auth.setCustomUserClaims(uid, {
    ...others,
    ...(role ? { role } : {}),
    ...(hasTasks(role) && tasks.length > 0 ? { tasks } : {}),
  });
}

async function findByEmail(auth: Auth, email: string): Promise<UserRecord | null> {
  try {
    return await auth.getUserByEmail(email);
  } catch (error) {
    if (codeOf(error) === 'auth/user-not-found') {
      return null;
    }
    throw error;
  }
}

async function findByUid(auth: Auth, uid: string): Promise<UserRecord> {
  try {
    return await auth.getUser(uid);
  } catch (error) {
    if (codeOf(error) === 'auth/user-not-found') {
      throw new HttpsError('not-found', 'This account no longer exists.');
    }
    throw error;
  }
}

function roleOf(user: UserRecord): JudgeRole | null {
  const role: unknown = user.customClaims?.['role'];
  return isJudgeRole(role) ? role : null;
}

export function toJudge(user: UserRecord): JudgeAccount {
  const lastSignIn = user.metadata.lastSignInTime;
  return {
    uid: user.uid,
    email: user.email ?? '',
    name: user.displayName ?? '',
    role: roleOf(user),
    tasks: tasksOfClaim(user.customClaims?.['tasks']),
    lastSignInAt: lastSignIn ? new Date(lastSignIn).toISOString() : null,
  };
}

function codeOf(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
}
