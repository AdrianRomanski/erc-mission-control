// Seeds one day of the judging schedule, for local data and tests. A real competition comes from the
// head judge's import (S-08). Writes into a "seed" edition, and refuses once a real competition is
// imported: the Admin SDK bypasses the rules that keep imported editions unchanged.
//
//   node tools/seed-schedule/seed-schedule.ts --file <path> --emulator [--date YYYY-MM-DD]
//   node tools/seed-schedule/seed-schedule.ts --file <path> --project erc-mission-control --date YYYY-MM-DD
//
// Times in the file are wall-clock `HH:MM` on `--date` (default: today) in the time zone of the
// machine running the script, or of `TZ` if set (e.g. TZ=Europe/Warsaw for the venue).
// The day is replaced: every slot that starts on that day is deleted before the new ones are
// written, so a re-run with the same file yields the same schedule.
//
// Runs on Node's built-in type stripping: erasable TypeScript only, and local
// imports need an explicit `.ts` extension (tsconfig path aliases are ignored).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { applicationDefault, deleteApp, initializeApp } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
} from '../../libs/data-access/src/lib/editions.ts';
import {
  SCHEDULE_SUBCOLLECTION,
  localDayKey,
  localDayRange,
  type ScheduleJudge,
  type StoredSlot,
} from '../../libs/data-access/src/lib/schedule.ts';

export const DEMO_PROJECT_ID = 'demo-erc-mission-control';
export const PRODUCTION_PROJECT_ID = 'erc-mission-control';
export const DEFAULT_FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

export interface SlotSeedEntry {
  /** `HH:MM`, 24-hour. */
  start: string;
  end: string;
  task: string;
  team: string;
  origin: string;
  judges: ScheduleJudge[];
}

export interface SeedOptions {
  file: string;
  projectId: string;
  emulator: boolean;
  /** `YYYY-MM-DD`. */
  date: string;
}

export interface SeedResult {
  date: string;
  deleted: number;
  written: number;
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_JUDGES_PER_SLOT = 2;
export const SEED_EDITION_ID = 'seed';

/**
 * Parses CLI flags. Without `--emulator` it refuses to run unless `--project erc-mission-control`
 * and an explicit `--date` are passed, so a production run never lands on an unintended day.
 */
export function parseSeedArgs(argv: readonly string[], today = new Date()): SeedOptions {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    allowPositionals: false,
    options: {
      file: { type: 'string' },
      project: { type: 'string' },
      date: { type: 'string' },
      emulator: { type: 'boolean', default: false },
    },
  });

  if (!values.file) {
    throw new Error('Missing --file <path to schedule JSON>.');
  }
  if (!values.emulator && values.project !== PRODUCTION_PROJECT_ID) {
    throw new Error(
      `Refusing to seed a real project. Pass --emulator, or --project ${PRODUCTION_PROJECT_ID} explicitly.`,
    );
  }
  if (!values.emulator && !values.date) {
    throw new Error('A production seed needs an explicit --date YYYY-MM-DD.');
  }
  const date = values.date ?? localDayKey(today);
  if (!parseDate(date)) {
    throw new Error(`Invalid --date ${date}; expected YYYY-MM-DD.`);
  }

  return {
    file: values.file,
    projectId: values.project ?? DEMO_PROJECT_ID,
    emulator: values.emulator,
    date,
  };
}

/** Validates every entry before anything is written. Throws one error listing all problems. */
export function validateEntries(input: unknown): SlotSeedEntry[] {
  if (!Array.isArray(input)) {
    throw new Error('Seed file must contain a JSON array of slot entries.');
  }

  const errors: string[] = [];
  const entries: SlotSeedEntry[] = [];

  input.forEach((raw: unknown, index) => {
    const at = `entry ${index}`;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      errors.push(`${at}: must be an object`);
      return;
    }
    const { start, end, task, team, origin, judges } = raw as Record<string, unknown>;
    const entryErrors: string[] = [];

    if (typeof start !== 'string' || !TIME.test(start)) {
      entryErrors.push(`${at}: start must be HH:MM`);
    }
    if (typeof end !== 'string' || !TIME.test(end)) {
      entryErrors.push(`${at}: end must be HH:MM`);
    }
    if (typeof start === 'string' && typeof end === 'string' && TIME.test(start) && end <= start) {
      entryErrors.push(`${at}: end must be after start`);
    }
    for (const [name, value] of [
      ['task', task],
      ['team', team],
      ['origin', origin],
    ] as const) {
      if (typeof value !== 'string' || value.trim() === '') {
        entryErrors.push(`${at}: ${name} must be a non-empty string`);
      }
    }
    const judgeList = validateJudges(judges, at, entryErrors);

    if (entryErrors.length > 0) {
      errors.push(...entryErrors);
      return;
    }
    entries.push({
      start: start as string,
      end: end as string,
      task: (task as string).trim(),
      team: (team as string).trim(),
      origin: (origin as string).trim(),
      judges: judgeList,
    });
  });

  const runs = new Set<string>();
  for (const { start, task, team } of entries) {
    const run = `${start} ${slug(task)} ${slug(team)}`;
    if (runs.has(run)) {
      errors.push(`${team} has ${task} at ${start} twice`);
    }
    runs.add(run);
  }

  if (errors.length > 0) {
    throw new Error(`Invalid seed input, nothing was written:\n  ${errors.join('\n  ')}`);
  }
  return entries;
}

function validateJudges(value: unknown, at: string, errors: string[]): ScheduleJudge[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_JUDGES_PER_SLOT) {
    errors.push(`${at}: judges must list 1 to ${MAX_JUDGES_PER_SLOT} judges`);
    return [];
  }
  const judges: ScheduleJudge[] = [];
  const seen = new Set<string>();
  value.forEach((judge: unknown, i) => {
    const { email, name } = (typeof judge === 'object' && judge !== null ? judge : {}) as Record<
      string,
      unknown
    >;
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(email)) {
      errors.push(`${at}: judges[${i}] has an invalid email`);
      return;
    }
    if (typeof name !== 'string' || name.trim() === '') {
      errors.push(`${at}: judges[${i}] needs a non-empty name`);
      return;
    }
    const normalised = email.trim().toLowerCase();
    if (seen.has(normalised)) {
      errors.push(`${at}: judges[${i}] repeats ${email}`);
      return;
    }
    seen.add(normalised);
    judges.push({ email: normalised, name: name.trim() });
  });
  return judges;
}

function parseDate(date: string): Date | null {
  const match = DATE.exec(date);
  if (!match) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const parsed = new Date(year, month, day);
  // Rejects overflow such as 2027-02-30.
  return parsed.getMonth() === month && parsed.getDate() === day ? parsed : null;
}

/** `HH:MM` on `day`, in local time. */
function atTime(day: Date, time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
}

/** "Rover Team Alpha" → "rover-team-alpha"; keeps letters such as ł, so names stay distinct. */
function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Replaces the schedule of `date` with `input`: deletes every slot that starts on that day,
 * then writes the new ones, in one batch. Idempotent for the same input.
 */
export async function seedSchedule(
  input: unknown,
  firestore: Firestore,
  date: string,
  log: (line: string) => void = console.log,
): Promise<SeedResult> {
  const entries = validateEntries(input);
  const day = parseDate(date);
  if (!day) {
    throw new Error(`Invalid date ${date}; expected YYYY-MM-DD.`);
  }
  const { start, end } = localDayRange(day);
  const current = firestore.doc(CURRENT_EDITION_PATH);
  const currentId: unknown = (await current.get()).data()?.['editionId'];
  if (typeof currentId === 'string' && currentId !== SEED_EDITION_ID) {
    throw new Error(
      `The current edition "${currentId}" was imported in the app; seeding would replace its runs. Nothing was written.`,
    );
  }
  const editionId = SEED_EDITION_ID;
  const edition = firestore.collection(EDITIONS_COLLECTION).doc(editionId);
  const slots = edition.collection(SCHEDULE_SUBCOLLECTION);

  const existing = await slots
    .where('startsAt', '>=', Timestamp.fromDate(start))
    .where('startsAt', '<', Timestamp.fromDate(end))
    .get();

  // One batch holds 500 writes: far above one day of runs.
  const batch = firestore.batch();
  if (typeof currentId !== 'string') {
    const name = 'Seeded schedule';
    batch.set(edition, { name, createdAt: Timestamp.now(), createdBy: 'seed-schedule' });
    batch.set(current, { editionId, name });
  }
  existing.docs.forEach((d) => batch.delete(d.ref));
  for (const entry of entries) {
    const taskId = slug(entry.task);
    const teamId = slug(entry.team);
    const slot: StoredSlot<Timestamp> = {
      startsAt: Timestamp.fromDate(atTime(day, entry.start)),
      endsAt: Timestamp.fromDate(atTime(day, entry.end)),
      taskId,
      taskName: entry.task,
      teamId,
      teamName: entry.team,
      teamOrigin: entry.origin,
      judges: entry.judges,
      judgeEmails: entry.judges.map((judge) => judge.email),
    };
    // The same run keeps its id across re-seeds, as in an import.
    batch.set(slots.doc(`${date}-${entry.start.replace(':', '')}-${taskId}-${teamId}`), slot);
  }
  await batch.commit();

  log(`${date}: deleted ${existing.size} slot(s), wrote ${entries.length} slot(s)`);
  return { date, deleted: existing.size, written: entries.length };
}

async function main(argv: readonly string[]): Promise<void> {
  const options = parseSeedArgs(argv);
  const input: unknown = JSON.parse(readFileSync(resolve(options.file), 'utf8'));
  // Validate before touching Firebase at all.
  validateEntries(input);

  if (options.emulator) {
    process.env['FIRESTORE_EMULATOR_HOST'] ||= DEFAULT_FIRESTORE_EMULATOR_HOST;
    console.log(
      `Seeding Firestore emulator ${process.env['FIRESTORE_EMULATOR_HOST']} (project ${options.projectId})`,
    );
  } else {
    // firebase-admin silently honours this variable, which would point a "production"
    // run at an emulator. Refuse instead of printing a misleading target.
    if (process.env['FIRESTORE_EMULATOR_HOST']) {
      throw new Error(
        'FIRESTORE_EMULATOR_HOST is set; unset it for a production seed, or pass --emulator.',
      );
    }
    console.log(`Seeding PRODUCTION Firestore (project ${options.projectId})`);
  }

  const app = initializeApp(
    options.emulator
      ? { projectId: options.projectId }
      : { projectId: options.projectId, credential: applicationDefault() },
    'seed-schedule',
  );
  try {
    await seedSchedule(input, getFirestore(app), options.date);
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
