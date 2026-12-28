// Test data only (not exported from the library): a small, valid competition in template rows, used
// by the unit tests, the rules tests and the e2e. Teams and judges are invented.
import type { CellValue } from './competition';

export interface SampleRows {
  teams: CellValue[][];
  tasks: CellValue[][];
  items: CellValue[][];
  schedule: CellValue[][];
}

export function sampleRows(): SampleRows {
  return {
    teams: [
      ['T01', 'Rover Team Alpha', 'Poland, Wrocław'],
      ['T02', 'Mars Explorers', 'Germany, Munich'],
    ],
    tasks: [
      ['probing', 'Probing', '7:30 -10%; 12:30 -20%; 17:30 -30%; 22:30 -40%'],
      ['presentation', 'Presentation', null],
    ],
    // prettier-ignore
    items: [
      ['probing', 'O/PRB-010', 'Find probes', '40 pts per probe.', 'per unit', 40, 3, null, null],
      ['probing', 'O/PRB-020', 'Load probes', '20 pts per probe.', 'per unit', 20, 3, null, null],
      ['probing', 'O/PRB-050', 'Finish line', 'Only with 3 probes.', 'yes/no', 20, null, 'O/PRB-020', null],
      ['probing', 'O/PRB-110', 'Observer contact', '-20 pts each time.', 'penalty', -20, null, null, 3],
      ['presentation', 'O/PRS-010', 'Content', 'Up to 50 pts.', 'manual', 50, null, null, null],
    ],
    // prettier-ignore
    schedule: [
      ['2027-09-10', '09:00', '09:30', 'probing', 'T01', 'jo.judge@example.test', 'Jo Judge', 'gina.google@example.test', 'Gina Google'],
      ['2027-09-10', '10:00', '10:30', 'probing', 'T02', 'jo.judge@example.test', 'Jo Judge', null, null],
    ],
  };
}

const WEIGHT = '>0: 5; >25: 10; >50: 15; >75: 20; >100: 25';
const LENGTH = '>=5: 5; >=7: 10; >=10: 15; >=12: 20; >=15: 30';
const DEEP_WEIGHT = '>0: 10; >25: 15; >50: 20; >75: 30; >100: 50';
const DEPTH = '>0: 10; >=15: 40; >=30: 70';
const ERROR = '<1: 10; <10: 6; <50: 3; <500: 1';

/** Adds the Sampling task of the last edition (S-04), with one run for Jo and Gina. */
export function addSampling(rows: SampleRows): void {
  // prettier-ignore
  const bands = (rule: string, title: string, points: number, unit: string, steps: string) => [
    'sampling', rule, title, 'By bands.', 'bands', points, null, null, null, unit, steps, null,
  ];
  // prettier-ignore
  const reading = (rule: string, title: string, compareWith: string) => [
    'sampling', rule, title, 'What the rover weighed.', 'bands', 10, null, null, null, null, ERROR, compareWith,
  ];
  // prettier-ignore
  const other = (rule: string, title: string, type: string, points: number, max?: number) => [
    'sampling', rule, title, 'Full rule.', type, points, max ?? null, null, null, null, null, null,
  ];
  rows.tasks.push(['sampling', 'Sampling', null]);
  rows.items.push(
    bands('O/SCI-210-1', 'Regolith weight', 25, 'g', WEIGHT),
    other('O/SCI-210-2', 'Regolith autonomy', 'manual', 30),
    bands('O/SCI-210-3', 'Rock weight', 25, 'g', WEIGHT),
    bands('O/SCI-210-4', 'Rock length', 30, 'cm', LENGTH),
    other('O/SCI-210-5', 'Rock autonomy', 'manual', 30),
    other('O/SCI-220', 'Surface photos', 'manual', 20),
    reading('O/SCI-240-1', 'Regolith on the rover', 'O/SCI-210-1'),
    reading('O/SCI-240-2', 'Rock on the rover', 'O/SCI-210-3'),
    bands('O/SCI-310-1', 'Deep weight', 50, 'g', DEEP_WEIGHT),
    other('O/SCI-230', 'Samples in the container', 'per unit', 10, 2),
    bands('O/SCI-310-2', 'Depth', 70, 'cm', DEPTH),
    other('O/SCI-310-3', 'Deep autonomy', 'manual', 50),
    reading('O/SCI-340', 'Deep sample on the rover', 'O/SCI-310-1'),
    other('O/SCI-320', 'Deep photos and container', 'manual', 20),
    other('O/SCI-900', 'Rover change', 'penalty', -20),
    other('O/SCI-940', 'Late report', 'percent off', -100),
  );
  // prettier-ignore
  rows.schedule.push(
    ['2027-09-10', '08:40', '08:55', 'sampling', 'T01', 'jo.judge@example.test', 'Jo Judge', 'gina.google@example.test', 'Gina Google'],
  );
}

const ROVER_MASS = '<=75: 15 +1 per full 1; >75: 0 -1 per started 0.5';
const DRONE_MASS = '<=5: 20; >5: 0 -10 per full 0.5';
const WAYPOINT = '>=0: 30 -6 per 1 rounded';

/**
 * Adds Traverse, Droning and Additional Points of the last edition (S-05), with a run of the first and
 * the last for Jo. The time deduction is invented: that edition had none here.
 */
export function addNavigation(rows: SampleRows): void {
  // prettier-ignore
  const byFormula = (task: string, rule: string, title: string, points: number, unit: string, formula: string, lowest: number) => [
    task, rule, title, 'By formula.', 'formula', points, null, null, null, unit, null, null, formula, lowest,
  ];
  // prettier-ignore
  const other = (task: string, rule: string, title: string, type: string, points: number, max?: number) => [
    task, rule, title, 'Full rule.', type, points, max ?? null, null, null, null, null, null, null, null,
  ];
  rows.tasks.push(
    ['traverse', 'Traverse', '20:00 -10%'],
    ['droning', 'Droning', null],
    ['additional-points', 'Additional Points', null],
  );
  rows.items.push(
    ...[1, 2, 3, 4].map((n) =>
      byFormula('traverse', `O/NAV-010-${n}`, `Waypoint ${n}`, 30, 'm', WAYPOINT, 0),
    ),
    other('traverse', 'O/NAV-020', 'Waypoints reached autonomously', 'per unit', 25, 4),
    other('traverse', 'O/NAV-030', 'Back to start', 'yes/no', 25),
    other('traverse', 'O/NAV-060', 'Return to the last point', 'penalty', -5),
    // prettier-ignore
    ['droning', 'O/NAV-110', 'Missions', '45 / 110 / 195.', 'bands', 195, null, null, null, 'missions', '>=1: 45; >=2: 110; >=3: 195', null, null, null],
    byFormula('additional-points', 'O/ADP-TRV', 'Rover mass: Traverse', 30, 'kg', ROVER_MASS, -50),
    byFormula(
      'additional-points',
      'O/ADP-MNT',
      'Rover mass: Maintenance',
      30,
      'kg',
      ROVER_MASS,
      -50,
    ),
    byFormula('additional-points', 'O/ADP-DRN', 'Drone mass: Droning', 20, 'kg', DRONE_MASS, -50),
  );
  // prettier-ignore
  rows.schedule.push(
    ['2027-09-10', '08:40', '08:55', 'traverse', 'T01', 'jo.judge@example.test', 'Jo Judge', 'gina.google@example.test', 'Gina Google'],
    ['2027-09-10', '11:00', '11:10', 'additional-points', 'T01', 'jo.judge@example.test', 'Jo Judge', null, null],
  );
}

/**
 * Adds a qualification stage (Preliminary Report, S-06) with two runs for Jo and Gina.
 * Synthetic items only — no real team or checker data.
 */
export function addQualification(rows: SampleRows): void {
  rows.tasks.push(['preliminary-report', 'Preliminary Report', null, 'yes']);
  // prettier-ignore
  rows.items.push(
    ['preliminary-report', 'O/PRR-010', 'Compliance matrix', 'Up to 10 pts.', 'manual', 10, null, null, null, null, null, null, null, null],
    ['preliminary-report', 'O/PRR-020', 'Test plan', 'Up to 20 pts.', 'manual', 20, null, null, null, null, null, null, null, null],
    ['preliminary-report', 'O/PRR-070', 'Formatting penalty', '-10 pts if non-compliant.', 'penalty', -10, 1, null, null, null, null, null, null, null],
  );
  // prettier-ignore
  rows.schedule.push(
    ['2027-09-09', '09:00', '09:30', 'preliminary-report', 'T01', 'jo.judge@example.test', 'Jo Judge', 'gina.google@example.test', 'Gina Google', null, null],
    ['2027-09-09', '10:00', '10:30', 'preliminary-report', 'T02', 'jo.judge@example.test', 'Jo Judge', 'gina.google@example.test', 'Gina Google', null, null],
  );
}
