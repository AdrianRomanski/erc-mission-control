import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CURRENT_EDITION_PATH,
  EDITIONS_COLLECTION,
} from '../../libs/data-access/src/lib/competition.ts';
import { SCHEDULE_SUBCOLLECTION } from '../../libs/data-access/src/lib/schedule.ts';
import {
  DEMO_PROJECT_ID,
  SEED_EDITION_ID,
  parseSeedArgs,
  seedSchedule,
  validateEntries,
  type SlotSeedEntry,
} from './seed-schedule.ts';

// Host comes from FIRESTORE_EMULATOR_HOST, set by `firebase emulators:exec`
// (port 8290, firebase.seed-schedule-test.json).
const EMULATOR_HOST = process.env['FIRESTORE_EMULATOR_HOST'];
const SCRIPT = resolve(import.meta.dirname, 'seed-schedule.ts');
const FIXTURE = resolve(import.meta.dirname, 'schedule.emulator.json');
const fixture: SlotSeedEntry[] = JSON.parse(readFileSync(FIXTURE, 'utf8'));

const JO = { email: 'jo.judge@example.test', name: 'Jo Judge' };
const TOM = { email: 'tom.taskmain@example.test', name: 'Tom Taskmain' };

function entry(overrides: Partial<Record<keyof SlotSeedEntry, unknown>> = {}) {
  return {
    start: '09:00',
    end: '09:30',
    task: 'Probing',
    team: 'Rover Team',
    origin: 'Poland',
    judges: [JO, TOM],
    ...overrides,
  };
}

let app: App;
let firestore: Firestore;
let tempDir: string;

function slotsOf(editionId: string) {
  return firestore
    .collection(EDITIONS_COLLECTION)
    .doc(editionId)
    .collection(SCHEDULE_SUBCOLLECTION)
    .orderBy('startsAt')
    .get();
}

async function allSlots(editionId = SEED_EDITION_ID) {
  return (await slotsOf(editionId)).docs.map((d) => d.data());
}

async function clearSlots(): Promise<void> {
  await firestore.recursiveDelete(firestore.collection(EDITIONS_COLLECTION));
  await firestore.doc(CURRENT_EDITION_PATH).delete();
}

function runCli(args: string[], env: NodeJS.ProcessEnv = process.env) {
  return spawnSync(
    process.execPath,
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', SCRIPT, ...args],
    { encoding: 'utf8', env },
  );
}

const quiet = () => undefined;

beforeAll(() => {
  if (!EMULATOR_HOST) {
    throw new Error('FIRESTORE_EMULATOR_HOST is not set; run via `npx nx test seed-schedule`.');
  }
  app = initializeApp({ projectId: DEMO_PROJECT_ID }, 'seed-schedule-spec');
  firestore = getFirestore(app);
  tempDir = mkdtempSync(join(tmpdir(), 'seed-schedule-'));
});

beforeEach(async () => {
  await clearSlots();
});

afterAll(async () => {
  rmSync(tempDir, { recursive: true, force: true });
  await deleteApp(app);
});

describe('parseSeedArgs', () => {
  const today = new Date(2027, 8, 10, 15, 0);

  it('defaults the date to today for the emulator', () => {
    expect(parseSeedArgs(['--file', 'a.json', '--emulator'], today)).toEqual({
      file: 'a.json',
      projectId: DEMO_PROJECT_ID,
      emulator: true,
      date: '2027-09-10',
    });
  });

  it('refuses a real project unless it is named explicitly', () => {
    expect(() => parseSeedArgs(['--file', 'a.json', '--date', '2027-09-10'])).toThrow(
      /Refusing to seed a real project/,
    );
  });

  it('refuses a production seed without an explicit date', () => {
    expect(() => parseSeedArgs(['--file', 'a.json', '--project', 'erc-mission-control'])).toThrow(
      /explicit --date/,
    );
  });

  it.each(['2027-9-10', '2027-02-30', 'tomorrow'])('rejects the date %s', (date) => {
    expect(() => parseSeedArgs(['--file', 'a.json', '--emulator', '--date', date])).toThrow(
      /Invalid --date/,
    );
  });

  it('requires --file', () => {
    expect(() => parseSeedArgs(['--emulator'])).toThrow(/Missing --file/);
  });
});

describe('validateEntries', () => {
  it('accepts the emulator fixture', () => {
    expect(validateEntries(fixture)).toHaveLength(fixture.length);
  });

  it('trims text and lowercases judge emails', () => {
    const [slot] = validateEntries([
      entry({ team: '  Rover Team ', judges: [{ email: 'Jo.Judge@Example.test', name: ' Jo ' }] }),
    ]);
    expect(slot.team).toBe('Rover Team');
    expect(slot.judges).toEqual([{ email: 'jo.judge@example.test', name: 'Jo' }]);
  });

  it('rejects a non-array', () => {
    expect(() => validateEntries({})).toThrow(/JSON array/);
  });

  it('lists every problem at once', () => {
    const run = () =>
      validateEntries([
        entry({ start: '9:00' }),
        entry({ start: '10:00', end: '10:00' }),
        entry({ team: ' ' }),
        entry({ judges: [] }),
        entry({ judges: [JO, TOM, { email: 'third@example.test', name: 'Third' }] }),
        entry({ judges: [JO, { ...JO, email: 'JO.judge@example.test' }] }),
        entry({ judges: [{ email: 'not-an-email', name: 'X' }] }),
        'not an object',
      ]);

    expect(run).toThrow(/nothing was written/);
    try {
      run();
    } catch (error) {
      const message = (error as Error).message;
      expect(message).toContain('entry 0: start must be HH:MM');
      expect(message).toContain('entry 1: end must be after start');
      expect(message).toContain('entry 2: team must be a non-empty string');
      expect(message).toContain('entry 3: judges must list 1 to 2 judges');
      expect(message).toContain('entry 4: judges must list 1 to 2 judges');
      expect(message).toContain('entry 5: judges[1] repeats');
      expect(message).toContain('entry 6: judges[0] has an invalid email');
      expect(message).toContain('entry 7: must be an object');
    }
  });
});

describe('seedSchedule', () => {
  it('writes each slot at its local time on the given day', async () => {
    const result = await seedSchedule([entry()], firestore, '2027-09-10', quiet);

    expect(result).toEqual({ date: '2027-09-10', deleted: 0, written: 1 });
    const [slot] = await allSlots();
    expect((slot['startsAt'] as Timestamp).toDate()).toEqual(new Date(2027, 8, 10, 9, 0));
    expect((slot['endsAt'] as Timestamp).toDate()).toEqual(new Date(2027, 8, 10, 9, 30));
    expect(slot).toMatchObject({
      taskName: 'Probing',
      teamName: 'Rover Team',
      teamOrigin: 'Poland',
      judges: [JO, TOM],
      judgeEmails: [JO.email, TOM.email],
    });
  });

  it('creates a seed edition when there is none, and makes it current', async () => {
    await seedSchedule([entry()], firestore, '2027-09-10', quiet);

    const current = await firestore.doc(CURRENT_EDITION_PATH).get();
    expect(current.data()).toEqual({ editionId: SEED_EDITION_ID, name: 'Seeded schedule' });
  });

  it('writes into the current edition and leaves the pointer alone', async () => {
    await firestore.doc(CURRENT_EDITION_PATH).set({ editionId: 'erc-2027', name: 'ERC 2027' });

    await seedSchedule([entry()], firestore, '2027-09-10', quiet);

    expect(await allSlots('erc-2027')).toHaveLength(1);
    expect(await allSlots()).toHaveLength(0);
    const current = await firestore.doc(CURRENT_EDITION_PATH).get();
    expect(current.data()).toEqual({ editionId: 'erc-2027', name: 'ERC 2027' });
  });

  it('keeps the id of a run across re-seeds', async () => {
    const ids = async () => (await slotsOf(SEED_EDITION_ID)).docs.map((d) => d.id);
    await seedSchedule([entry()], firestore, '2027-09-10', quiet);
    const first = await ids();
    await seedSchedule([entry()], firestore, '2027-09-10', quiet);

    expect(first).toEqual(['2027-09-10-0900-probing-rover-team']);
    expect(await ids()).toEqual(first);
  });

  it('replaces the day and is idempotent, leaving other days alone', async () => {
    await seedSchedule([entry({ team: 'Other day' })], firestore, '2027-09-11', quiet);
    await seedSchedule(fixture, firestore, '2027-09-10', quiet);

    const again = await seedSchedule(fixture, firestore, '2027-09-10', quiet);

    expect(again).toEqual({ date: '2027-09-10', deleted: fixture.length, written: fixture.length });
    const slots = await allSlots();
    expect(slots).toHaveLength(fixture.length + 1);
    expect(slots.at(-1)?.['teamName']).toBe('Other day');
  });

  it('writes nothing when the input is invalid', async () => {
    await seedSchedule([entry()], firestore, '2027-09-10', quiet);

    await expect(
      seedSchedule([entry({ end: 'x' })], firestore, '2027-09-10', quiet),
    ).rejects.toThrow(/nothing was written/);
    expect(await allSlots()).toHaveLength(1);
  });
});

describe('CLI', () => {
  it('seeds today on the emulator', async () => {
    const file = join(tempDir, 'today.json');
    writeFileSync(file, JSON.stringify([entry()]));

    const result = runCli(['--file', file, '--emulator']);

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('wrote 1 slot(s)');
    expect(await allSlots()).toHaveLength(1);
  });

  it('refuses a production seed while FIRESTORE_EMULATOR_HOST is set', () => {
    const file = join(tempDir, 'prod.json');
    writeFileSync(file, JSON.stringify([entry()]));

    const result = runCli([
      '--file',
      file,
      '--project',
      'erc-mission-control',
      '--date',
      '2027-09-10',
    ]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('FIRESTORE_EMULATOR_HOST is set');
  });

  it('fails on invalid input before connecting', () => {
    const file = join(tempDir, 'bad.json');
    writeFileSync(file, JSON.stringify([entry({ start: 'noon' })]));

    const result = runCli(['--file', file, '--emulator']);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('entry 0: start must be HH:MM');
  });
});
