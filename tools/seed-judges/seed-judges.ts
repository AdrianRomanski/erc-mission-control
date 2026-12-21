// Seeds judge accounts and their `role` custom claim into Firebase Auth.
//
//   node tools/seed-judges/seed-judges.ts --file <path> --emulator
//   node tools/seed-judges/seed-judges.ts --file <path> --project erc-mission-control
//
// Runs on Node's built-in type stripping: erasable TypeScript only, and local
// imports need an explicit `.ts` extension (tsconfig path aliases are ignored).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth, type UserRecord } from 'firebase-admin/auth';
import { isJudgeRole, JUDGE_ROLES, type JudgeRole } from '../../libs/data-access/src/lib/roles.ts';

export const DEMO_PROJECT_ID = 'demo-erc-mission-control';
export const PRODUCTION_PROJECT_ID = 'erc-mission-control';
export const DEFAULT_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

export interface JudgeSeedEntry {
  email: string;
  displayName: string;
  role: JudgeRole | null;
  /** `null` for a Google-only judge: created without a password, and never given one. */
  password: string | null;
}

export interface SeedResult {
  email: string;
  uid: string;
  action: 'created' | 'updated';
  role: JudgeRole | null;
}

export interface SeedOptions {
  file: string;
  projectId: string;
  emulator: boolean;
}

/**
 * Parses CLI flags. Without `--emulator` it refuses to run unless
 * `--project erc-mission-control` is passed explicitly.
 */
export function parseSeedArgs(argv: readonly string[]): SeedOptions {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    allowPositionals: false,
    options: {
      file: { type: 'string' },
      project: { type: 'string' },
      emulator: { type: 'boolean', default: false },
    },
  });

  if (!values.file) {
    throw new Error('Missing --file <path to judges JSON>.');
  }
  if (!values.emulator && values.project !== PRODUCTION_PROJECT_ID) {
    throw new Error(
      `Refusing to seed a real project. Pass --emulator, or --project ${PRODUCTION_PROJECT_ID} explicitly.`,
    );
  }

  return {
    file: values.file,
    projectId: values.project ?? DEMO_PROJECT_ID,
    emulator: values.emulator,
  };
}

/**
 * Validates every entry before anything is written. Throws one error listing
 * all problems. Error messages never contain passwords.
 */
export function validateEntries(input: unknown): JudgeSeedEntry[] {
  if (!Array.isArray(input)) {
    throw new Error('Seed file must contain a JSON array of judge entries.');
  }

  const errors: string[] = [];
  const seen = new Set<string>();
  const entries: JudgeSeedEntry[] = [];

  input.forEach((raw: unknown, index) => {
    const at = `entry ${index}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    const { email, displayName, role, password } = raw as Record<string, unknown>;
    const entryErrors: string[] = [];

    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email)) {
      entryErrors.push(`${at}: invalid email`);
    } else if (seen.has(email.toLowerCase())) {
      entryErrors.push(`${at}: duplicate email ${email}`);
    } else {
      seen.add(email.toLowerCase());
    }
    if (typeof displayName !== 'string' || displayName.trim() === '') {
      entryErrors.push(`${at}: displayName must be a non-empty string`);
    }
    if (role !== null && !isJudgeRole(role)) {
      entryErrors.push(`${at}: role must be one of ${JUDGE_ROLES.join(', ')} or null`);
    }
    // Firebase Auth rejects passwords shorter than 6 characters.
    if (password !== null && (typeof password !== 'string' || password.length < 6)) {
      entryErrors.push(`${at}: password must be null or a string of at least 6 characters`);
    }

    if (entryErrors.length > 0) {
      errors.push(...entryErrors);
      return;
    }
    entries.push({
      email: email as string,
      displayName: displayName as string,
      role: role as JudgeRole | null,
      password: password as string | null,
    });
  });

  if (errors.length > 0) {
    throw new Error(`Invalid seed input, nothing was written:\n  ${errors.join('\n  ')}`);
  }
  return entries;
}

async function findUserByEmail(auth: Auth, email: string): Promise<UserRecord | undefined> {
  try {
    return await auth.getUserByEmail(email);
  } catch (error) {
    if ((error as { code?: unknown }).code === 'auth/user-not-found') {
      return undefined;
    }
    throw error;
  }
}

/**
 * Creates or updates each judge and sets its `role` claim. Idempotent: running
 * it twice with the same input yields the same Auth state.
 *
 * Every email is marked verified (the head judge vouches for it): with an unverified
 * email, a first Google sign-in would replace the judge's password provider. A `null`
 * password neither adds nor removes a password on an existing account.
 */
export async function seedJudges(
  input: unknown,
  auth: Auth,
  log: (line: string) => void = console.log,
): Promise<SeedResult[]> {
  const entries = validateEntries(input);
  const results: SeedResult[] = [];

  for (const { email, displayName, role, password } of entries) {
    const existing = await findUserByEmail(auth, email);
    const passwordField = password === null ? {} : { password };
    const user = existing
      ? await auth.updateUser(existing.uid, { displayName, emailVerified: true, ...passwordField })
      : await auth.createUser({ email, displayName, emailVerified: true, ...passwordField });
    // Merge, so claims added by other slices survive a re-seed; only `role` is owned here.
    const claims: Record<string, unknown> = { ...existing?.customClaims };
    delete claims['role'];
    if (role) {
      claims['role'] = role;
    }
    await auth.setCustomUserClaims(user.uid, claims);

    const action = existing ? 'updated' : 'created';
    results.push({ email, uid: user.uid, action, role });
    log(`${action} ${email} role=${role ?? 'null'}`);
  }

  log('Claim changes apply after the user signs in again (or their ID token refreshes).');
  return results;
}

async function main(argv: readonly string[]): Promise<void> {
  const options = parseSeedArgs(argv);
  const input: unknown = JSON.parse(readFileSync(resolve(options.file), 'utf8'));
  // Validate before touching Firebase at all.
  validateEntries(input);

  if (options.emulator) {
    process.env['FIREBASE_AUTH_EMULATOR_HOST'] ||= DEFAULT_AUTH_EMULATOR_HOST;
    console.log(
      `Seeding Auth emulator ${process.env['FIREBASE_AUTH_EMULATOR_HOST']} (project ${options.projectId})`,
    );
  } else {
    // firebase-admin silently honours this variable, which would point a "production"
    // run at an emulator. Refuse instead of printing a misleading target.
    if (process.env['FIREBASE_AUTH_EMULATOR_HOST']) {
      throw new Error(
        'FIREBASE_AUTH_EMULATOR_HOST is set; unset it for a production seed, or pass --emulator.',
      );
    }
    console.log(`Seeding PRODUCTION Auth (project ${options.projectId})`);
  }

  const app = initializeApp(
    options.emulator
      ? { projectId: options.projectId }
      : { projectId: options.projectId, credential: applicationDefault() },
    'seed-judges',
  );
  try {
    await seedJudges(input, getAuth(app));
  } finally {
    await deleteApp(app);
  }
}

const entryPoint = process.argv[1];
if (entryPoint && import.meta.url === pathToFileURL(resolve(entryPoint)).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
