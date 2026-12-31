// Contract between the app and the Cloud Functions that manage judge accounts (S-10, FR-003).
// Pure: no Angular, no Firebase. Erasable TypeScript only, like roles.ts.
//
// Role and tasks travel as the `role` and `tasks` custom claims of the account.
import { type JudgeRole, isJudgeRole } from './roles';

/** All claims of an account together may take 1000 bytes, and a task ID has up to 40 characters. */
export const MAX_JUDGE_TASKS = 20;
const MAX_NAME = 200;
const MAX_EMAIL = 254;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TASK_ID = /^[A-Za-z0-9_-]{1,40}$/;

export interface JudgeAccount {
  uid: string;
  email: string;
  name: string;
  /** Null for an account without access. */
  role: JudgeRole | null;
  /** IDs of the tasks this judge is responsible for. Who scores a run is decided by the schedule. */
  tasks: string[];
  /** ISO time, or null while the judge has never signed in. */
  lastSignInAt: string | null;
}

export interface JudgeList {
  judges: JudgeAccount[];
}

/** `link`: the judge sets a password from an email. `password`: the head judge passes one on. */
export type InviteAccess = 'link' | 'password';

export interface InviteJudge {
  email: string;
  name: string;
  role: JudgeRole;
  tasks: string[];
  access: InviteAccess;
}

export interface InvitedJudge {
  judge: JudgeAccount;
  /** Only for access by password. The server doesn't keep it. */
  password: string | null;
}

export interface UpdateJudge {
  uid: string;
  name: string;
  /** Null takes the access away. */
  role: JudgeRole | null;
  tasks: string[];
}

export interface UpdatedJudge {
  judge: JudgeAccount;
}

export interface ResetJudgeAccess {
  uid: string;
}

export interface JudgePassword {
  password: string;
}

export type JudgeField = 'email' | 'name' | 'role' | 'tasks' | 'access' | 'uid';
export type JudgeProblems = Partial<Record<JudgeField, string>>;
export type ParsedJudge<T> = { ok: true; value: T } | { ok: false; problems: JudgeProblems };

/** Whether tasks mean anything for this role: the head judge is responsible for all of them. */
export function hasTasks(role: JudgeRole | null): boolean {
  return role === 'judge' || role === 'taskMainJudge';
}

export function parseInvite(input: unknown): ParsedJudge<InviteJudge> {
  const data = record(input);
  const problems: JudgeProblems = {};
  const email = text(data['email']).toLowerCase();
  if (!EMAIL.test(email) || email.length > MAX_EMAIL) {
    problems.email = 'Enter a valid email.';
  }
  const name = parseName(data['name'], problems);
  const role = data['role'];
  if (!isJudgeRole(role)) {
    problems.role = 'Choose a role.';
  }
  const access = data['access'];
  if (access !== 'link' && access !== 'password') {
    problems.access = 'Choose how the judge gets in.';
  }
  const tasks = parseTasks(data['tasks'], isJudgeRole(role) ? role : null, problems);
  return Object.keys(problems).length > 0
    ? { ok: false, problems }
    : {
        ok: true,
        value: { email, name, role: role as JudgeRole, tasks, access: access as InviteAccess },
      };
}

export function parseUpdate(input: unknown): ParsedJudge<UpdateJudge> {
  const data = record(input);
  const problems: JudgeProblems = {};
  const uid = parseUid(data['uid'], problems);
  const name = parseName(data['name'], problems);
  const role = data['role'];
  if (role !== null && !isJudgeRole(role)) {
    problems.role = 'Choose a role.';
  }
  const tasks = parseTasks(data['tasks'], isJudgeRole(role) ? role : null, problems);
  return Object.keys(problems).length > 0
    ? { ok: false, problems }
    : { ok: true, value: { uid, name, role: role as JudgeRole | null, tasks } };
}

export function parseReset(input: unknown): ParsedJudge<ResetJudgeAccess> {
  const problems: JudgeProblems = {};
  const uid = parseUid(record(input)['uid'], problems);
  return problems.uid ? { ok: false, problems } : { ok: true, value: { uid } };
}

/** The `tasks` claim as stored; anything unreadable counts as no tasks. */
export function tasksOfClaim(claim: unknown): string[] {
  return Array.isArray(claim) ? claim.filter((id): id is string => typeof id === 'string') : [];
}

function record(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseUid(value: unknown, problems: JudgeProblems): string {
  const uid = text(value);
  if (uid === '' || uid.length > 128) {
    problems.uid = 'Choose a judge.';
  }
  return uid;
}

function parseName(value: unknown, problems: JudgeProblems): string {
  const name = text(value);
  if (name === '') {
    problems.name = 'Enter a name.';
  } else if (name.length > MAX_NAME) {
    problems.name = `Use at most ${MAX_NAME} characters.`;
  }
  return name;
}

function parseTasks(value: unknown, role: JudgeRole | null, problems: JudgeProblems): string[] {
  if (!hasTasks(role)) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((id) => typeof id === 'string' && TASK_ID.test(id))) {
    problems.tasks = 'Choose tasks from the list.';
    return [];
  }
  const tasks = [...new Set(value as string[])];
  if (tasks.length > MAX_JUDGE_TASKS) {
    problems.tasks = `Choose at most ${MAX_JUDGE_TASKS} tasks.`;
  }
  return tasks;
}
