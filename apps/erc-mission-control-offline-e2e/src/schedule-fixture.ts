import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  type CellValue,
  TEMPLATE,
  parseCompetition,
} from '../../../libs/data-access/src/lib/competition';
import { type SampleRows, sampleRows } from '../../../libs/data-access/src/lib/competition.sample';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
  TASKS_SUBCOLLECTION,
  TEAMS_SUBCOLLECTION,
} from '../../../libs/data-access/src/lib/editions';
import { SCHEDULE_SUBCOLLECTION } from '../../../libs/data-access/src/lib/schedule';
import { toStoredSlot } from '../../../libs/data-access/src/lib/stored-competition';

// Must match firebase.e2e.json and environment.emulator.ts.
const FIRESTORE_EMULATOR_HOST = '127.0.0.1:8180';
const PROJECT_ID = 'demo-erc-mission-control';
const MINUTE_MS = 60_000;

export const JUDGES = {
  jo: { email: 'jo.judge@example.test', name: 'Jo Judge' },
  tom: { email: 'tom.taskmain@example.test', name: 'Tom Taskmain' },
  hanna: { email: 'hanna.head@example.test', name: 'Hanna Head' },
  gina: { email: 'gina.google@example.test', name: 'Gina Google' },
} as const;

export interface FixtureSlot {
  /** Minutes from now; negative for a run that already happened. */
  startsInMinutes: number;
  durationMinutes: number;
  taskName: string;
  teamName: string;
  teamOrigin: string;
  judges: { email: string; name: string }[];
}

/**
 * Runs `use` with an Admin SDK Firestore on the e2e emulator; the Admin SDK bypasses security
 * rules, as the seed and the import do.
 */
export async function withFirestore<T>(use: (firestore: Firestore) => Promise<T>): Promise<T> {
  process.env['FIRESTORE_EMULATOR_HOST'] = FIRESTORE_EMULATOR_HOST;
  const app: App = initializeApp(
    { projectId: PROJECT_ID },
    `schedule-fixture-${Date.now()}-${Math.random()}`,
  );
  try {
    return await use(getFirestore(app));
  } finally {
    await deleteApp(app);
  }
}

/** The edition every spec reads, except the import spec, which adds its own. */
export const E2E_EDITION = { id: 'e2e', name: 'E2E edition' } as const;

/** Deletes every edition and starts again with an empty, current E2E_EDITION. */
export async function resetEditions(firestore: Firestore): Promise<void> {
  await firestore.recursiveDelete(firestore.collection(EDITIONS_COLLECTION));
  const { id: editionId, name } = E2E_EDITION;
  await firestore.collection(EDITIONS_COLLECTION).doc(editionId).set({ name });
  await firestore.doc(CURRENT_EDITION_PATH).set({ editionId, name });
}

/** The day of the sample competition's two runs; in the past, as VISUAL_NOW explains. */
export const COMPETITION_DAY = '2026-09-10';

/** Starts again with E2E_EDITION holding a whole competition, stored as the import stores it. */
export async function seedCompetition(
  firestore: Firestore,
  change: (rows: SampleRows) => void = () => undefined,
): Promise<void> {
  await resetEditions(firestore);
  const rows = sampleRows();
  change(rows);
  rows.schedule.forEach((row) => (row[0] = COMPETITION_DAY));
  // Enough teams that finding one matters.
  for (let n = 3; n <= 40; n++) {
    rows.teams.push([`T${String(n).padStart(2, '0')}`, `Crater Crew ${n}`, 'Italy, Turin']);
  }
  const sheets = Object.fromEntries(
    (Object.keys(TEMPLATE) as (keyof typeof rows)[]).map((key) => {
      const header = Object.values(TEMPLATE[key].columns).map((c): CellValue => c.header);
      return [TEMPLATE[key].name, [header, ...rows[key]]];
    }),
  );
  const result = parseCompetition(sheets);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.problems));
  }
  const { teams, tasks, runs } = result.competition;
  const edition = firestore.collection(EDITIONS_COLLECTION).doc(E2E_EDITION.id);
  const batch = firestore.batch();
  teams.forEach(({ id, ...team }) =>
    batch.set(edition.collection(TEAMS_SUBCOLLECTION).doc(id), team),
  );
  tasks.forEach(({ id, ...task }, order) =>
    batch.set(edition.collection(TASKS_SUBCOLLECTION).doc(id), { ...task, order }),
  );
  runs.forEach((run) =>
    batch.set(
      edition.collection(SCHEDULE_SUBCOLLECTION).doc(run.id),
      toStoredSlot(run, (date) => Timestamp.fromDate(date)),
    ),
  );
  await batch.commit();
}

/** Writes (or overwrites) one slot, its times relative to now. */
export async function writeSlot(
  firestore: Firestore,
  id: string,
  slot: FixtureSlot,
): Promise<void> {
  const start = Date.now() + slot.startsInMinutes * MINUTE_MS;
  const { startsInMinutes: _start, durationMinutes, ...rest } = slot;
  await writeSlotAt(firestore, id, {
    ...rest,
    startsAt: new Date(start),
    endsAt: new Date(start + durationMinutes * MINUTE_MS),
  });
}

export interface FixedSlot {
  startsAt: Date;
  endsAt: Date;
  taskName: string;
  teamName: string;
  teamOrigin: string;
  judges: { email: string; name: string }[];
}

/** Writes (or overwrites) one slot at fixed instants. */
export async function writeSlotAt(
  firestore: Firestore,
  id: string,
  slot: FixedSlot,
): Promise<void> {
  await firestore
    .collection(EDITIONS_COLLECTION)
    .doc(E2E_EDITION.id)
    .collection(SCHEDULE_SUBCOLLECTION)
    .doc(id)
    .set({
      startsAt: Timestamp.fromDate(slot.startsAt),
      endsAt: Timestamp.fromDate(slot.endsAt),
      taskName: slot.taskName,
      teamName: slot.teamName,
      teamOrigin: slot.teamOrigin,
      judges: slot.judges,
    });
}

/**
 * A frozen day for the screenshot gate: a fixed date in the past, in Europe/Warsaw, so the
 * screenshot never changes. The date is in the past on purpose: the browser clock is frozen at
 * `VISUAL_NOW`, and an Auth ID token minted at real time then never looks expired. Other specs
 * run on the real today, so these slots never show up there. Fixed ids make the write
 * idempotent when both projects run it at once.
 */
export const VISUAL_TIMEZONE = 'Europe/Warsaw';
/** 2026-06-15 10:48 in Warsaw (CEST, UTC+2): 12 minutes before Jo Judge's next run. */
export const VISUAL_NOW = new Date('2026-06-15T08:48:00Z');

export async function seedVisualDay(): Promise<void> {
  const warsaw = (time: string) => new Date(`2026-06-15T${time}:00+02:00`);
  await withFirestore(async (firestore) => {
    await writeSlotAt(firestore, 'visual-done', {
      startsAt: warsaw('08:00'),
      endsAt: warsaw('08:30'),
      taskName: 'Probing',
      teamName: 'Dust Devils',
      teamOrigin: 'Italy, Turin',
      judges: [JUDGES.jo, JUDGES.gina],
    });
    await writeSlotAt(firestore, 'visual-next', {
      startsAt: warsaw('11:00'),
      endsAt: warsaw('11:30'),
      taskName: 'Probing',
      teamName: 'Rover Team Alpha',
      teamOrigin: 'Poland, Wrocław',
      judges: [JUDGES.jo, JUDGES.gina],
    });
    await writeSlotAt(firestore, 'visual-others', {
      startsAt: warsaw('11:30'),
      endsAt: warsaw('12:15'),
      taskName: 'Presentation',
      teamName: 'Red Planet Robotics',
      teamOrigin: 'Spain, Madrid',
      judges: [JUDGES.hanna, JUDGES.gina],
    });
    await writeSlotAt(firestore, 'visual-later', {
      startsAt: warsaw('15:00'),
      endsAt: warsaw('15:30'),
      taskName: 'Maintenance',
      teamName: 'Olympus Mons Crew',
      teamOrigin: 'India, Bengaluru',
      judges: [JUDGES.jo, JUDGES.tom],
    });
  });
}

/**
 * The shared day, written once by global-setup: Jo Judge has a finished run and a next run with
 * Gina Google; Hanna Head and Gina Google have a run Jo only sees in the list. Tom Taskmain's
 * slot belongs to the schedule spec's slip test, which writes it itself.
 */
export async function seedSchedule(): Promise<void> {
  await withFirestore(async (firestore) => {
    await resetEditions(firestore);
    await writeSlot(firestore, 'e2e-jo-done', {
      startsInMinutes: -90,
      durationMinutes: 30,
      taskName: 'Probing',
      teamName: 'Dust Devils',
      teamOrigin: 'Italy, Turin',
      judges: [JUDGES.jo, JUDGES.gina],
    });
    await writeSlot(firestore, 'e2e-jo-next', {
      startsInMinutes: 45,
      durationMinutes: 30,
      taskName: 'Probing',
      teamName: 'Rover Team Alpha',
      teamOrigin: 'Poland, Wrocław',
      judges: [JUDGES.jo, JUDGES.gina],
    });
    await writeSlot(firestore, 'e2e-others', {
      startsInMinutes: 60,
      durationMinutes: 45,
      taskName: 'Presentation',
      teamName: 'Red Planet Robotics',
      teamOrigin: 'Spain, Madrid',
      judges: [JUDGES.hanna, JUDGES.gina],
    });
  });
}
