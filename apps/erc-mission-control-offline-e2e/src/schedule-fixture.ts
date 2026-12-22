import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { SCHEDULE_COLLECTION } from '../../../libs/data-access/src/lib/schedule';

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

export async function clearSchedule(firestore: Firestore): Promise<void> {
  const snapshot = await firestore.collection(SCHEDULE_COLLECTION).get();
  await Promise.all(snapshot.docs.map((d) => d.ref.delete()));
}

/** Writes (or overwrites) one slot, its times relative to now. */
export async function writeSlot(
  firestore: Firestore,
  id: string,
  slot: FixtureSlot,
): Promise<void> {
  const start = Date.now() + slot.startsInMinutes * MINUTE_MS;
  await firestore
    .collection(SCHEDULE_COLLECTION)
    .doc(id)
    .set({
      startsAt: Timestamp.fromMillis(start),
      endsAt: Timestamp.fromMillis(start + slot.durationMinutes * MINUTE_MS),
      taskName: slot.taskName,
      teamName: slot.teamName,
      teamOrigin: slot.teamOrigin,
      judges: slot.judges,
    });
}

/**
 * The shared day, written once by global-setup: Jo Judge has a finished run and a next run with
 * Gina Google; Hanna Head and Gina Google have a run Jo only sees in the list. Tom Taskmain's
 * slot belongs to the schedule spec's slip test, which writes it itself.
 */
export async function seedSchedule(): Promise<void> {
  await withFirestore(async (firestore) => {
    await clearSchedule(firestore);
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
