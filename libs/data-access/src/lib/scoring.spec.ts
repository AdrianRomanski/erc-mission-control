import { type Band, type CompetitionTask, TEMPLATE, parseCompetition } from './competition';
import { type SampleRows, addNavigation, addSampling, sampleRows } from './competition.sample';
import {
  type ItemEntry,
  type RuleChange,
  type ScoreEntries,
  type ScoringRules,
  type StoredScore,
  effectiveScore,
  entriesAfter,
  measuredDifference,
  pointsRange,
  roundPoints,
  rulesAfter,
  sameScoring,
  scoreId,
  scoreProblems,
  scoreQualification,
  scoreTask,
  scoringRules,
  timePercent,
} from './scoring';

const [FIND, LOAD, FINISH, HARDWARE, CONTACT] = [
  'O/PRB-010',
  'O/PRB-020',
  'O/PRB-050',
  'O/PRB-100',
  'O/PRB-110',
];

function importedTasks(rows: SampleRows): CompetitionTask[] {
  const sheets = Object.fromEntries(
    (Object.keys(TEMPLATE) as (keyof typeof rows)[]).map((key) => [
      TEMPLATE[key].name,
      [Object.values(TEMPLATE[key].columns).map(({ header }) => header), ...rows[key]],
    ]),
  );
  const result = parseCompetition(sheets);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.problems));
  }
  return result.competition.tasks;
}

/** The Probing task as an import reads it, with all five of its rules. */
function probing(): CompetitionTask {
  const rows = sampleRows();
  const hardware = ['probing', HARDWARE, 'Hardware change', '-20 pts.', 'penalty', -20];
  rows.items.splice(3, 0, [...hardware, null, null, null]);
  return importedTasks(rows)[0];
}

function sampling(): CompetitionTask {
  const rows = sampleRows();
  addSampling(rows);
  return importedTasks(rows)[2];
}

const TASK = probing();
const RULES = scoringRules(TASK, 1);

function entries(
  seconds: number | null,
  values: Record<string, number | Partial<ItemEntry>>,
): ScoreEntries {
  return {
    seconds,
    items: Object.entries(values).map(([ruleId, entry]) => ({
      ruleId,
      value: null,
      override: null,
      feedback: '',
      ...(typeof entry === 'number' ? { value: entry } : entry),
    })),
  };
}

const at = (time: string) => {
  const [minutes, seconds] = time.split(':').map(Number);
  return minutes * 60 + seconds;
};
const FULL = { [FIND]: 3, [LOAD]: 3, [FINISH]: 1 };
const total = (time: string, values: Parameters<typeof entries>[1]) =>
  scoreTask(RULES, entries(at(time), values)).total;

describe('Probing points', () => {
  // Points and times of real rows in the last edition's score sheet; the totals are the sheet's own.
  it.each([
    ['5:28', FULL, 200, 200],
    ['3:49', FULL, 200, 200],
    ['24:51', { ...FULL, [HARDWARE]: 2 }, 160, 96],
    ['24:37', FULL, 200, 120],
    ['30:00', { [FIND]: 1, [LOAD]: 1, [FINISH]: 0, [HARDWARE]: 2 }, 20, 12],
    ['30:00', { [FIND]: 0, [LOAD]: 0, [FINISH]: 0 }, 0, 0],
  ])('match the score sheet for a run of %s', (time, values, net, sum) => {
    const result = scoreTask(RULES, entries(at(time), values));
    expect(result.net).toBe(net);
    expect(result.total).toBe(sum);
  });

  it.each([
    ['7:30', 0],
    ['7:31', 10],
    ['12:30', 10],
    ['12:31', 20],
    ['17:31', 30],
    ['22:30', 30],
    ['22:31', 40],
    // The sheet forgets the hour and would give no cut.
    ['65:00', 40],
  ])('are cut for time: %s takes off %i%%', (time, percent) => {
    expect(timePercent(RULES.timeDeductions, at(time))).toBe(percent);
  });

  it('give the finish line only with all probes loaded, not only found', () => {
    expect(total('5:00', { [FIND]: 3, [LOAD]: 2, [FINISH]: 1 })).toBe(160);
    expect(total('5:00', { [FIND]: 2, [LOAD]: 3, [FINISH]: 1 })).toBe(160);
    const { items } = scoreTask(RULES, entries(0, { [LOAD]: 2, [FINISH]: 1 }));
    expect(items[2]).toMatchObject({ points: 0, requirementUnmet: true });
  });

  it('take off every penalty, without a cap, also below zero', () => {
    expect(total('5:00', { [CONTACT]: 3, [HARDWARE]: 2 })).toBe(-100);
    // (1 - 10%) x -40, as the sheet calculates it.
    expect(total('8:00', { [CONTACT]: 2 })).toBe(-36);
  });

  it('never exceed an item’s maximum', () => {
    expect(total('5:00', { [FIND]: 9 })).toBe(120);
  });

  it('are not cut while the time is missing', () => {
    expect(scoreTask(RULES, entries(null, FULL))).toMatchObject({ timePercent: 0, total: 200 });
  });
});

describe('an override', () => {
  it('replaces the calculated points, and both are kept', () => {
    const { items } = scoreTask(RULES, entries(0, { [FIND]: { value: 2, override: 100 } }));
    expect(items[0]).toMatchObject({ calculated: 80, points: 100, feedbackNeeded: true });
  });

  it('stays within the item’s range', () => {
    const points = (ruleId: string, override: number) =>
      scoreTask(RULES, entries(0, { [ruleId]: { override } })).net;
    expect(points(FIND, 500)).toBe(120);
    expect(points(FIND, -5)).toBe(0);
    expect(points(CONTACT, 10)).toBe(0);
    expect(points(CONTACT, -50)).toBe(-50);
  });

  it('counts for the items that require this one', () => {
    const loaded = (override: number) =>
      scoreTask(RULES, entries(0, { [LOAD]: { value: 3, override }, [FINISH]: 1 })).items[2].points;
    expect(loaded(60)).toBe(20);
    expect(loaded(50)).toBe(0);
  });
});

describe('other item types', () => {
  const item = { ruleId: 'R', title: 'R', requires: null, maxCount: null };
  const rules = (part: object): ScoringRules => ({
    version: 1,
    timeDeductions: [],
    items: [{ ...item, type: 'manual', points: 50, ...part }],
  });

  it('take manual points as entered, within their range', () => {
    expect(scoreTask(rules({}), entries(null, { R: 32.5 })).total).toBe(32.5);
    expect(scoreTask(rules({}), entries(null, { R: 60 })).total).toBe(50);
    expect(scoreTask(rules({ points: -30 }), entries(null, { R: -40 })).total).toBe(-30);
  });

  it('take a percentage of what can give points, not of a negative mark', () => {
    const [mark] = rules({}).items;
    const items = [
      { ...mark, ruleId: 'A' },
      { ...mark, ruleId: 'B', points: -20 },
      { ...mark, ruleId: 'C', type: 'percent' as const, points: -100 },
    ];
    const task = { ...rules({}), items };
    // 40 x (1 - 50%) - 20
    expect(scoreTask(task, entries(null, { A: 40, B: -20, C: 50 })).total).toBe(0);
  });

  it('cap a penalty that has a maximum count', () => {
    const capped = rules({ type: 'penalty', points: -20, maxCount: 1 });
    expect(scoreTask(capped, entries(null, { R: 3 })).total).toBe(-20);
    expect(pointsRange(capped.items[0])).toEqual({ min: -20, max: 0 });
  });

  it('leave no binary tails in a sum', () => {
    const three = { type: 'perUnit', points: 0.7, maxCount: 3 };
    expect(scoreTask(rules(three), entries(null, { R: 3 })).total).toBe(2.1);
  });
});

describe('Sampling points', () => {
  const SAMPLING = sampling();
  const rules = scoringRules(SAMPLING, 1);
  const LATE = 'O/SCI-940';
  // prettier-ignore
  const MEASURED = [
    'O/SCI-210-1', 'O/SCI-210-3', 'O/SCI-210-4', 'O/SCI-310-1', 'O/SCI-310-2',
    'O/SCI-240-1', 'O/SCI-240-2', 'O/SCI-340',
  ];
  // prettier-ignore
  const MARKED = [
    'O/SCI-210-2', 'O/SCI-210-5', 'O/SCI-220', 'O/SCI-230', 'O/SCI-310-3', 'O/SCI-320', 'O/SCI-900',
  ];
  const worth = (values: Parameters<typeof entries>[1], ruleId: string) =>
    scoreTask(rules, entries(null, values)).items.find((item) => item.ruleId === ruleId)!.points;

  // Invented runs, with points worked out by hand from the limits.
  // prettier-ignore
  it.each([
    { measured: [30, 120, 16, 60, 35, 35, 120.5, 100], marks: [0, 10, 20, 2, 50, 15, 1], points: [10, 25, 30, 20, 70, 6, 10, 3], sum: 269 },
    { measured: [60, 90, 11, 110, 20, 180, 400, 600], marks: [30, 0, 15, 1, 0, 20, 0], points: [15, 20, 15, 50, 40, 1, 1, 1], sum: 218 },
    { measured: [0, 20, 4, 0, 0, 5, 0, 0], marks: [0, 0, 10, 0, 0, 0, 0], points: [0, 5, 0, 0, 0, 0, 0, 0], sum: 15 },
    { measured: [80, 55, 13, 80, 10, 80, 65, 680], marks: [0, 0, 0, 1, 0, 5, 2], points: [20, 15, 20, 30, 10, 10, 3, 0], sum: 83 },
  ])('add up to $sum for a whole run', ({ measured, marks, points, sum }) => {
    const entered = [...measured, ...marks];
    const values = Object.fromEntries([...MEASURED, ...MARKED].map((id, i) => [id, entered[i]]));
    expect(MEASURED.map((ruleId) => worth(values, ruleId))).toEqual(points);
    expect(scoreTask(rules, entries(null, values)).total).toBe(sum);
  });

  // Both sides of each limit, as the sheet's formulas have them.
  it.each([
    [
      'O/SCI-210-1',
      [0, 0.1, 25, 25.5, 50, 50.1, 75, 75.1, 100, 100.1],
      [0, 5, 5, 10, 10, 15, 15, 20, 20, 25],
    ],
    [
      'O/SCI-210-4',
      [0, 4.9, 5, 6.9, 7, 9.9, 10, 11.9, 12, 14.9, 15],
      [0, 0, 5, 5, 10, 10, 15, 15, 20, 20, 30],
    ],
    [
      'O/SCI-310-1',
      [0, 1, 25, 26, 50, 51, 75, 76, 100, 101],
      [0, 10, 10, 15, 15, 20, 20, 30, 30, 50],
    ],
    ['O/SCI-310-2', [0, 0.5, 14.9, 15, 29.9, 30], [0, 10, 10, 40, 40, 70]],
  ])('of %s change exactly at the limits', (ruleId, measured, points) => {
    expect(measured.map((value) => worth({ [ruleId]: value }, ruleId))).toEqual(points);
  });

  it.each([
    [1000, 10],
    [1000.9, 10],
    [1001, 6],
    [990.1, 6],
    [990, 3],
    [1049.9, 3],
    [1050, 1],
    [500.1, 1],
    [500, 0],
  ])('go by the difference: %d g on the rover, 1000 g weighed', (reading, points) => {
    expect(worth({ 'O/SCI-210-1': 1000, 'O/SCI-240-1': reading }, 'O/SCI-240-1')).toBe(points);
  });

  it('leave no binary tails in a difference', () => {
    // 10.2 - 9.2 is 0.9999999999999991 in binary, which would be under 1 g.
    expect(measuredDifference(10.2, 9.2)).toBe(1);
    // A tail here would be under 1 g: 10 points instead of 6.
    expect(worth({ 'O/SCI-210-1': 1.4, 'O/SCI-240-1': 0.4 }, 'O/SCI-240-1')).toBe(6);
  });

  it.each([
    ['no sample', { 'O/SCI-210-1': 0, 'O/SCI-240-1': 0 }],
    ['no reading', { 'O/SCI-210-1': 5, 'O/SCI-240-1': 0 }],
    ['a reading of nothing', { 'O/SCI-210-1': 0, 'O/SCI-240-1': 5 }],
    ['a weight that is still missing', { 'O/SCI-240-1': 5 }],
  ])('are none for %s', (_case, values) => {
    expect(worth(values, 'O/SCI-240-1')).toBe(0);
  });

  it('lose a percentage of what was scored, before the penalties, as the sheet calculates it', () => {
    const values = { 'O/SCI-220': 20, 'O/SCI-310-2': 30, 'O/SCI-900': 1, [LATE]: 10 };
    // (20 + 70) x (1 - 10%) - 20
    expect(scoreTask(rules, entries(null, values)).total).toBe(61);
    expect(worth(values, LATE)).toBe(-9);
    expect(worth({ ...values, [LATE]: 100 }, LATE)).toBe(-90);
    // An override counts as the points it gives.
    expect(worth({ ...values, 'O/SCI-310-2': { value: 30, override: 40 } }, LATE)).toBe(-6);
  });

  it('need each measurement and a reason for a percentage, which is optional', () => {
    const messages = (values: Parameters<typeof entries>[1]) =>
      scoreProblems(rules, entries(null, values))
        .filter(({ ruleId }) => ['O/SCI-210-1', LATE].includes(ruleId!))
        .map(({ message }) => message);
    expect(messages({ 'O/SCI-220': 20 })).toEqual(['Enter the measurement, or 0 if there is none']);
    const full = { 'O/SCI-220': 20, 'O/SCI-210-1': 101 };
    expect(messages(full)).toEqual([]);
    expect(messages({ ...full, [LATE]: 5 })).toEqual(['Say what the penalty is for']);
    expect(messages({ ...full, [LATE]: 101 })).toEqual(['Must be from 0 to 100']);
  });

  it('need the weight even with points of the judge’s own, once a reading is compared with it', () => {
    const missing = (reading: number | Partial<ItemEntry>) =>
      scoreProblems(
        rules,
        entries(null, { 'O/SCI-210-1': { override: 25 }, 'O/SCI-240-1': reading }),
      ).filter(({ ruleId }) => ruleId === 'O/SCI-210-1').length;
    expect(missing(40)).toBe(1);
    expect(missing(0)).toBe(0);
    expect(missing({ value: 40, override: 10 })).toBe(0);
  });

  it('stay as they were when what they are compared with is gone or changed', () => {
    const [WEIGHT, READING] = ['O/SCI-210-1', 'O/SCI-240-1'];
    const given = entries(null, { [WEIGHT]: 30, [READING]: 37 });
    const pointsAfter = (change: object | null) => {
      const items = rules.items.flatMap((item) =>
        item.ruleId !== WEIGHT ? item : change ? { ...item, ...change } : [],
      );
      const to = { ...rules, version: 2, items };
      return scoreTask(to, entriesAfter(given, rules, to))
        .items.filter(({ ruleId }) => [WEIGHT, READING].includes(ruleId))
        .map(({ points }) => points);
    };
    expect(pointsAfter({})).toEqual([10, 6]);
    expect(pointsAfter(null)).toEqual([6]);
    expect(pointsAfter({ type: 'manual', unit: null, bands: null })).toEqual([10, 6]);
    // 30 g isn't 30 kg.
    expect(pointsAfter({ unit: 'kg', bands: [{ op: '>', limit: 1, points: 25 }] })).toEqual([
      10, 6,
    ]);
  });

  it('stay as they were when compared with something this score has no measurement of', () => {
    const [WEIGHT, READING, NEW] = ['O/SCI-210-1', 'O/SCI-240-1', 'O/SCI-211'];
    const given = entries(null, { [WEIGHT]: 30, [READING]: 37 });
    const weight = rules.items.find(({ ruleId }) => ruleId === WEIGHT)!;
    const compareWith = (items: typeof rules.items, ruleId: string) =>
      items.map((item) => (item.ruleId === READING ? { ...item, compareWith: ruleId } : item));
    // The only way to replace a weight: add the new one, compare with it, delete the old one.
    const added = [...rules.items, { ...weight, ruleId: NEW }];
    const compared = compareWith(added, NEW);
    const deleted = compared.filter(({ ruleId }) => ruleId !== WEIGHT);
    const changes = [added, compared, deleted].map((items, index) => ({
      version: index + 2,
      timeDeductions: [],
      items,
      decision: 'recalculate' as const,
    }));
    const stored = { rulesVersion: 1, rules, entries: given, result: scoreTask(rules, given) };
    const { items } = effectiveScore(stored, changes).result;
    expect(items.find(({ ruleId }) => ruleId === READING)?.points).toBe(6);
    // With a measurement of the other one, the difference is worked out again.
    const other = compareWith(rules.items, 'O/SCI-210-3');
    const both = entries(null, { [WEIGHT]: 30, [READING]: 37, 'O/SCI-210-3': 37.5 });
    expect(entriesAfter(both, rules, { ...rules, version: 2, items: other })).toBe(both);
  });

  it('are asked for again when a draft had a reading but not yet the weight', () => {
    const READING = 'O/SCI-240-1';
    const items = rules.items.map((item) =>
      ['O/SCI-210-1', READING].includes(item.ruleId) ? { ...item, unit: 'kg' } : item,
    );
    const after = (reading: Partial<ItemEntry>) =>
      entriesAfter(entries(null, { [READING]: reading }), rules, { ...rules, version: 2, items })
        .items[0];
    expect(after({ value: 37 })).toMatchObject({ value: null, override: null });
    expect(after({ value: 37, override: 6 })).toMatchObject({ value: null, override: 6 });
  });

  it('change with the rules only as decided', () => {
    const bands: Band[] = [{ op: '>', limit: 0, points: 25 }];
    const items = rules.items.map((item) =>
      item.ruleId === 'O/SCI-210-1' ? { ...item, bands } : item,
    );
    const given = entries(null, { 'O/SCI-210-1': 10 });
    const stored = { rulesVersion: 1, rules, entries: given, result: scoreTask(rules, given) };
    const after = (decision: RuleChange['decision']) =>
      effectiveScore(stored, [{ version: 2, timeDeductions: [], items, decision }]).result.total;
    expect(after('keep')).toBe(5);
    expect(after('recalculate')).toBe(25);
  });

  it('are asked about when a band, a unit or a comparison changes', () => {
    const change = (ruleId: string, part: object) => ({
      ...SAMPLING,
      items: SAMPLING.items.map((item) =>
        item.ruleId === ruleId ? ({ ...item, ...part } as typeof item) : item,
      ),
    });
    expect(sameScoring(SAMPLING, sampling())).toBe(true);
    const bands: Band[] = [{ op: '>=', limit: 0, points: 25 }];
    expect(sameScoring(SAMPLING, change('O/SCI-210-1', { bands }))).toBe(false);
    expect(sameScoring(SAMPLING, change('O/SCI-210-1', { unit: 'kg' }))).toBe(false);
    expect(sameScoring(SAMPLING, change('O/SCI-240-1', { compareWith: 'O/SCI-310-1' }))).toBe(
      false,
    );
  });

  it('leave scores alone that were stored without the new fields', () => {
    const [old] = RULES.items;
    expect(old).not.toHaveProperty('bands');
    const read = { ...old, unit: null, bands: null, compareWith: null };
    const items = [read, ...RULES.items.slice(1)];
    const change = { ...RULES, version: 2, items, decision: 'recalculate' as const };
    expect(rulesAfter(RULES, [change]).items[0]).toBe(old);
  });
});

describe('Points by a formula', () => {
  const rows = sampleRows();
  addNavigation(rows);
  const [TRAVERSE, DRONING, MASS] = importedTasks(rows)
    .slice(2)
    .map((task) => scoringRules(task, 1));
  const worth = (rules: ScoringRules, ruleId: string, entry: number | Partial<ItemEntry>) =>
    scoreTask(rules, entries(null, { [ruleId]: entry })).items.find((i) => i.ruleId === ruleId)!
      .points;

  // Worked out by hand from 30 - 6 × d, rounded, at least 0.
  it.each([
    [0, 30],
    [0.08, 30],
    [0.09, 29],
    [0.25, 29],
    [0.26, 28],
    [1, 24],
    [4.91, 1],
    [4.92, 0],
    [5, 0],
    [40, 0],
  ])('give a waypoint at %s m %s points', (distance, points) => {
    expect(worth(TRAVERSE, 'O/NAV-010-1', distance)).toBe(points);
  });

  // 15 and 1 for each full kg below 75, at most 30; above it 1 off for each half kg begun, at most 50.
  it.each([
    [0, 0],
    [40, 30],
    [60, 30],
    [60.1, 29],
    [74, 16],
    [74.1, 15],
    [75, 15],
    [75.1, -1],
    [75.5, -1],
    [75.6, -2],
    [76, -2],
    [99.5, -49],
    [100, -50],
    [140, -50],
  ])('give a rover of %s kg %s points', (mass, points) => {
    expect(worth(MASS, 'O/ADP-TRV', mass)).toBe(points);
  });

  // 20 up to 5 kg; above it 10 off for each full half kg, at most 50.
  it.each([
    [0, 0],
    [1.2, 20],
    [5, 20],
    [5.3, 0],
    [5.5, -10],
    [5.9, -10],
    [6, -20],
    [7.5, -50],
    [9, -50],
  ])('give a drone of %s kg %s points', (mass, points) => {
    expect(worth(MASS, 'O/ADP-DRN', mass)).toBe(points);
  });

  it.each([
    [0, 0],
    [1, 45],
    [2, 110],
    [3, 195],
  ])('give %s missions %s points, by bands', (missions, points) => {
    expect(worth(DRONING, 'O/NAV-110', missions)).toBe(points);
  });

  it('are 0 until something is entered, also where 0 is a perfect distance', () => {
    expect(scoreTask(TRAVERSE, entries(null, {})).total).toBe(0);
  });

  it('are cut for time like any others', () => {
    const run = {
      'O/NAV-010-1': 0.4, // 27.6, so 28
      'O/NAV-010-2': 1.5, // 21
      'O/NAV-010-3': 0,
      'O/NAV-010-4': { override: 0 },
      'O/NAV-020': 1,
      'O/NAV-030': 1,
      'O/NAV-060': 2,
    };
    expect(scoreTask(TRAVERSE, entries(1200, run)).total).toBe(119);
    expect(scoreTask(TRAVERSE, entries(1201, run)).total).toBe(107.1);
  });

  it('keep fractions without a rounding word', () => {
    const [item] = TRAVERSE.items;
    const exact = { ...item, formula: [{ ...item.formula![0], count: 'exact' as const }] };
    expect(worth({ ...TRAVERSE, items: [exact] }, item.ruleId, 0.3)).toBe(28.2);
  });

  it('take the judge’s own points from the lowest to the highest', () => {
    expect(worth(MASS, 'O/ADP-TRV', { override: -20 })).toBe(-20);
    expect(worth(MASS, 'O/ADP-TRV', { override: -80 })).toBe(-50);
    const own = entries(null, { 'O/ADP-TRV': { override: -80, feedback: 'x' } });
    expect(scoreProblems(MASS, own)[0].message).toBe('Must be from −50 to 30');
  });

  it('say how to enter that there is no measurement', () => {
    const missing = (rules: ScoringRules) => scoreProblems(rules, entries(1, {}))[0].message;
    expect(missing(TRAVERSE)).toBe(
      'Enter the measurement, or change the points to 0 if there is none',
    );
    expect(missing(MASS)).toBe('Enter the measurement, or 0 if there is none');
  });

  it('never gain from a percentage off, when they are below 0', () => {
    const late = { ruleId: 'L', title: 'Late', type: 'percent', points: -100 } as const;
    const rules = { ...MASS, items: [MASS.items[0], { ...late, maxCount: null, requires: null }] };
    const score = entries(null, { 'O/ADP-TRV': 80, L: 50 });
    expect(scoreTask(rules, score).total).toBe(-10);
  });

  describe('after a rule change', () => {
    const changed = (part: Partial<ScoringRules['items'][number]>): RuleChange => ({
      ...MASS,
      version: 2,
      decision: 'recalculate',
      items: MASS.items.map((item) => (item.ruleId === 'O/ADP-TRV' ? { ...item, ...part } : item)),
    });
    const after = (value: number, change: RuleChange) => {
      const score = entries(null, { 'O/ADP-TRV': value });
      const { version: rulesVersion, ...rules } = MASS;
      const stored = { rulesVersion, rules, entries: score, result: scoreTask(MASS, score) };
      return effectiveScore(stored, [change]).result.total;
    };
    const [below, above] = MASS.items[0].formula!;

    it('follow the new formula, or stay, as decided', () => {
      const change = changed({ formula: [below, { ...above, step: -2 }] });
      expect(after(80, change)).toBe(-20);
      expect(after(80, { ...change, decision: 'keep' })).toBe(-10);
      expect(after(200, changed({ minPoints: -30 }))).toBe(-30);
    });

    it('stay as they were in another unit, or when 0 starts to count', () => {
      expect(after(80, changed({ unit: 'lb' }))).toBe(-10);
      const zero = [{ ...below, op: '>=' as const, limit: 0, start: 30, step: -1 }];
      expect(after(0, changed({ formula: zero }))).toBe(0);
      expect(after(4, changed({ formula: zero }))).toBe(26);
    });
  });

  it('are asked about when a formula, its range or its unit changes', () => {
    const task = importedTasks(rows)[4];
    const [mass, ...others] = task.items;
    const [below, above] = MASS.items[0].formula!;
    for (const part of [
      { minPoints: -40 },
      { unit: 'lb' },
      { formula: [below, { ...above, per: 1 }] },
    ]) {
      const items = [{ ...mass, ...part } as typeof mass, ...others];
      expect(sameScoring(task, { ...task, items })).toBe(false);
    }
    expect(sameScoring(task, structuredClone(task))).toBe(true);
  });
});

describe('what is missing before submitting', () => {
  const problems = (score: ScoreEntries) =>
    scoreProblems(RULES, score).map(({ ruleId, field }) => `${ruleId} ${field}`);

  it('is nothing for a full score without penalties', () => {
    expect(problems(entries(300, FULL))).toEqual([]);
  });

  it('is every measurement of an empty score, but not the penalties', () => {
    // The finish line can't count yet, so it only needs its reason.
    expect(problems(entries(null, {}))).toEqual([
      'null seconds',
      `${FIND} value`,
      `${LOAD} value`,
      `${FINISH} feedback`,
    ]);
  });

  it('is feedback for each lost point and each penalty, not for the time cut', () => {
    const score = { ...FULL, [FIND]: 2, [CONTACT]: 1 };
    expect(problems(entries(at('30:00'), score))).toEqual([
      `${FIND} feedback`,
      `${CONTACT} feedback`,
    ]);
    const explained = {
      ...score,
      [FIND]: { value: 2, feedback: 'Third probe not found' },
      [CONTACT]: { value: 1, feedback: 'Shouting' },
    };
    expect(problems(entries(at('30:00'), explained))).toEqual([]);
  });

  it('does not take blank feedback', () => {
    const score = entries(300, { ...FULL, [FIND]: { value: 2, feedback: ' \n ' } });
    expect(problems(score)).toEqual([`${FIND} feedback`]);
  });

  it('is no measurement for an overridden item', () => {
    const score = entries(300, { ...FULL, [FIND]: { override: 120 } });
    expect(problems(score)).toEqual([]);
  });

  it('is a value within the range of the item', () => {
    const messages = (rules: ScoringRules, score: ScoreEntries) =>
      scoreProblems(rules, score).map(({ field, message }) => `${field}: ${message}`);
    const override = (ruleId: string, points: number) =>
      entries(300, { ...FULL, [ruleId]: { value: 1, override: points, feedback: 'x' } });
    expect(messages(RULES, override(FIND, 130))).toEqual(['override: Must be from 0 to 120']);
    expect(messages(RULES, override(CONTACT, 5))).toEqual(['override: Must be 0 or more']);
    const manual = { ...RULES.items[0], type: 'manual', points: 50, maxCount: null } as const;
    const rules = { ...RULES, timeDeductions: [], items: [manual] };
    expect(messages(rules, entries(null, { [FIND]: 51 }))).toEqual(['value: Must be from 0 to 50']);
  });

  it('is no time for a task without time deductions', () => {
    expect(scoreProblems({ ...RULES, timeDeductions: [] }, entries(null, FULL))).toEqual([]);
  });
});

describe('rule changes', () => {
  const withPoints = (points: number, version: number, decision: RuleChange['decision']) => ({
    ...RULES,
    version,
    decision,
    items: RULES.items.map((item) => (item.ruleId === FIND ? { ...item, points } : item)),
  });
  const given = entries(300, FULL);
  const score = {
    rulesVersion: 1,
    rules: { timeDeductions: RULES.timeDeductions, items: RULES.items },
    entries: given,
    result: scoreTask(RULES, given),
  };
  const worth = (...changes: RuleChange[]) => effectiveScore(score, changes).result.total;

  it('leave a score alone unless the head judge decided to recalculate', () => {
    expect(worth()).toBe(200);
    expect(worth(withPoints(30, 2, 'keep'))).toBe(200);
    expect(worth(withPoints(30, 2, 'noEffect'))).toBe(200);
    expect(worth(withPoints(30, 2, 'recalculate'))).toBe(170);
  });

  it('are applied in version order, whatever order they arrive in', () => {
    const [second, third] = [withPoints(30, 2, 'recalculate'), withPoints(10, 3, 'keep')];
    expect(worth(third, second)).toBe(170);
    expect(worth(withPoints(30, 2, 'keep'), withPoints(10, 3, 'recalculate'))).toBe(110);
  });

  it('recalculate only what that change changed, so an earlier "keep" stands', () => {
    const contact = (change: RuleChange): RuleChange => ({
      ...change,
      items: change.items.map((item) =>
        item.ruleId === CONTACT ? { ...item, points: -30 } : item,
      ),
    });
    const once = { ...score, entries: entries(300, { ...FULL, [CONTACT]: 1 }) };
    const changes = [withPoints(30, 2, 'keep'), contact(withPoints(30, 3, 'recalculate'))];
    const after = effectiveScore(once, changes);
    // 3 probes stay at 40 each; only the contact costs 30 instead of 20.
    expect(after.result.total).toBe(170);

    // Sent again under these rules, it follows the next change the same way.
    const next = contact(withPoints(30, 4, 'noEffect'));
    const { version, ...rules } = after.rules;
    const again = { rulesVersion: version, rules, entries: once.entries, result: after.result };
    expect(version).toBe(3);
    expect(effectiveScore(again, [...changes, next]).result.total).toBe(170);
  });

  it('keep an item whose deletion was answered with "keep"', () => {
    const without = (version: number, decision: RuleChange['decision'], points = 40) => {
      const change = withPoints(points, version, decision);
      return { ...change, items: change.items.filter(({ ruleId }) => ruleId !== CONTACT) };
    };
    const once = { ...score, entries: entries(300, { ...FULL, [CONTACT]: 1 }) };
    const total = (...changes: RuleChange[]) => effectiveScore(once, changes).result.total;
    expect(total(without(2, 'recalculate'))).toBe(200);
    expect(total(without(2, 'keep'), without(3, 'recalculate', 30))).toBe(150);
  });

  it('never apply to a score given under later rules', () => {
    const later = { ...score, rulesVersion: 2 };
    const changes = [withPoints(30, 2, 'recalculate')];
    expect(effectiveScore(later, changes).result).toBe(score.result);
  });

  it('show the stored points, not a new calculation, of a kept score', () => {
    const stored = { ...score, result: { ...score.result, total: 199 } };
    expect(effectiveScore(stored, [withPoints(30, 2, 'keep')]).result.total).toBe(199);
  });

  it('keep an override, within the new range', () => {
    const overridden = entries(300, { ...FULL, [FIND]: { value: 2, override: 100 } });
    const recalculated = (points: number) =>
      effectiveScore({ ...score, entries: overridden }, [withPoints(points, 2, 'recalculate')])
        .result.items[0].points;
    expect(recalculated(50)).toBe(100);
    expect(recalculated(20)).toBe(60);
  });

  it('keep the points of an item that became another type, instead of reading its count anew', () => {
    const manual: RuleChange = {
      ...withPoints(100, 2, 'recalculate'),
      items: RULES.items.map((item) =>
        item.ruleId === FIND ? { ...item, type: 'manual', points: 100, maxCount: null } : item,
      ),
    };
    // 3 probes were worth 120 and the new maximum is 100; not 3 points.
    expect(effectiveScore(score, [manual]).result.items[0].points).toBe(100);
  });

  it('leave an item nobody measured yet open when its type changes', () => {
    const counted: ScoringRules = {
      ...RULES,
      version: 2,
      items: RULES.items.map((item) =>
        item.ruleId === FIND ? { ...item, type: 'manual', maxCount: null } : item,
      ),
    };
    const draft = entries(null, { [FIND]: { value: null, override: null, feedback: 'later' } });
    expect(entriesAfter(draft, RULES, counted)).toEqual(draft);
  });

  it('do not change the answers they were given', () => {
    const changes = [withPoints(1, 3, 'keep'), withPoints(1, 2, 'recalculate')];
    rulesAfter(RULES, changes);
    expect(changes.map(({ version }) => version)).toEqual([3, 2]);
  });
});

describe('sameScoring', () => {
  const change = (part: object) => ({
    ...TASK,
    items: TASK.items.map((item) =>
      item.ruleId === CONTACT ? ({ ...item, ...part } as typeof item) : item,
    ),
  });

  it('ignores texts, warnings and order', () => {
    expect(sameScoring(TASK, change({ title: 'New', description: 'New', warnAt: 5 }))).toBe(true);
    expect(sameScoring(TASK, { ...TASK, name: 'New', items: [...TASK.items].reverse() })).toBe(
      true,
    );
  });

  it.each([
    ['points', change({ points: -10 })],
    ['a cap', change({ maxCount: 2 })],
    ['the time bands', { ...TASK, timeDeductions: TASK.timeDeductions.slice(1) }],
    ['a removed item', { ...TASK, items: TASK.items.slice(1) }],
  ])('notices %s', (_, changed) => {
    expect(sameScoring(TASK, changed)).toBe(false);
  });
});

it('puts the judge first in a score id', () => {
  expect(scoreId('uid-1', '2027-09-10-0900~probing~T01')).toBe('uid-1~2027-09-10-0900~probing~T01');
});

describe('scoreQualification (FR-011)', () => {
  const qualRules: ScoringRules = {
    version: 1,
    timeDeductions: [],
    items: [
      {
        ruleId: 'O/PRR-010',
        title: 'Compliance matrix',
        type: 'manual',
        points: 10,
        maxCount: null,
        requires: null,
      },
      {
        ruleId: 'O/PRR-020',
        title: 'Test plan',
        type: 'manual',
        points: 20,
        maxCount: null,
        requires: null,
      },
      {
        ruleId: 'O/PRR-070',
        title: 'Formatting penalty',
        type: 'penalty',
        points: -10,
        maxCount: 1,
        requires: null,
      },
    ],
  };

  function makeScore(
    uid: string,
    email: string,
    name: string,
    values: Record<string, number>,
  ): StoredScore {
    const itemEntries = qualRules.items.map((item) => ({
      ruleId: item.ruleId,
      value: values[item.ruleId] ?? 0,
      override: null,
      feedback: 'feedback',
    }));
    const scoreEntries = { seconds: null, items: itemEntries };
    return {
      runId: 'run-1',
      taskId: 'preliminary-report',
      teamId: 'T01',
      judgeUid: uid,
      judgeEmail: email,
      judgeName: name,
      rulesVersion: 1,
      rules: { timeDeductions: [], items: qualRules.items },
      entries: scoreEntries,
      result: scoreTask(qualRules, scoreEntries),
      status: 'submitted',
      submissionId: `sub-${uid}`,
      replaces: null,
      qualification: true,
    };
  }

  it('waits until two checkers have submitted', () => {
    expect(scoreQualification(qualRules, []).status).toBe('waiting');
    const one = makeScore('u1', 'c1@example.test', 'Checker 1', {
      'O/PRR-010': 8,
      'O/PRR-020': 15,
      'O/PRR-070': 0,
    });
    const res = scoreQualification(qualRules, [one]);
    expect(res.status).toBe('waiting');
    expect(res.checkerCount).toBe(1);
    expect(res.total).toBeNull();
    expect(res.items[0].average).toBeNull();
  });

  it('averages two checkers when all item gaps are <= 50% of point span (exact 50% not flagged)', () => {
    const c1 = makeScore('u1', 'c1@example.test', 'Checker 1', {
      'O/PRR-010': 5,
      'O/PRR-020': 10,
      'O/PRR-070': 0,
    });
    const c2 = makeScore('u2', 'c2@example.test', 'Checker 2', {
      'O/PRR-010': 10,
      'O/PRR-020': 20,
      'O/PRR-070': 0,
    });
    const res = scoreQualification(qualRules, [c1, c2]);
    expect(res.status).toBe('averaged');
    expect(res.flaggedRuleIds).toEqual([]);
    expect(res.items.map((i) => i.average)).toEqual([7.5, 15, 0]);
    expect(res.total).toBe(22.5);
  });

  it('flags for a 3rd checker when any item gap is strictly > 50% of span', () => {
    const c1 = makeScore('u1', 'c1@example.test', 'Checker 1', {
      'O/PRR-010': 2,
      'O/PRR-020': 14,
      'O/PRR-070': 0,
    });
    const c2 = makeScore('u2', 'c2@example.test', 'Checker 2', {
      'O/PRR-010': 8,
      'O/PRR-020': 16,
      'O/PRR-070': 0,
    });
    const res = scoreQualification(qualRules, [c1, c2]);
    expect(res.status).toBe('needsThirdChecker');
    expect(res.flaggedRuleIds).toEqual(['O/PRR-010']);
    expect(res.total).toBeNull();
    expect(res.items[0].gap).toBe(6);
    expect(res.items[0].gapRatio).toBe(0.6);
  });

  it('flags negative penalty items using point span', () => {
    const c1 = makeScore('u1', 'c1@example.test', 'Checker 1', {
      'O/PRR-010': 8,
      'O/PRR-020': 16,
      'O/PRR-070': 0,
    });
    const c2 = makeScore('u2', 'c2@example.test', 'Checker 2', {
      'O/PRR-010': 8,
      'O/PRR-020': 16,
      'O/PRR-070': 1,
    });
    const res = scoreQualification(qualRules, [c1, c2]);
    expect(res.status).toBe('needsThirdChecker');
    expect(res.flaggedRuleIds).toEqual(['O/PRR-070']);
  });

  it('averages all 3 checkers and reaches final status once the 3rd checker submits', () => {
    const c1 = makeScore('u1', 'c1@example.test', 'Checker 1', {
      'O/PRR-010': 2,
      'O/PRR-020': 10,
      'O/PRR-070': 0,
    });
    const c2 = makeScore('u2', 'c2@example.test', 'Checker 2', {
      'O/PRR-010': 8,
      'O/PRR-020': 12,
      'O/PRR-070': 0,
    });
    const c3 = makeScore('u3', 'c3@example.test', 'Checker 3', {
      'O/PRR-010': 7,
      'O/PRR-020': 11,
      'O/PRR-070': 0,
    });
    const res = scoreQualification(
      qualRules,
      [c3, c1, c2],
      [],
      ['c1@example.test', 'c2@example.test', 'c3@example.test'],
    );
    expect(res.status).toBe('final');
    expect(res.checkerCount).toBe(3);
    expect(res.flaggedRuleIds).toEqual(['O/PRR-010']);
    expect(res.items[0].average).toBe(roundPoints(17 / 3));
    expect(res.items[0].average).toBe(5.67);
    expect(res.items[1].average).toBe(11);
    expect(res.total).toBe(16.67);
  });
});
