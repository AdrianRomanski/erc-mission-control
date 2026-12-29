import {
  type CellValue,
  type Competition,
  TEMPLATE,
  type WorkbookSheets,
  competitionJudges,
  parseCompetition,
  venueInstant,
} from './competition';
import { maxTaskPoints } from './scoring';
import {
  type SampleRows,
  addNavigation,
  addQualification,
  addSampling,
  sampleRows,
} from './competition.sample';

function workbook(change: (rows: SampleRows) => void = () => undefined): WorkbookSheets {
  const rows = sampleRows();
  change(rows);
  const sheet = (key: keyof SampleRows): CellValue[][] => [
    Object.values(TEMPLATE[key].columns).map((c) => c.header),
    ...rows[key],
  ];
  return {
    Guide: [['ignored']],
    Teams: sheet('teams'),
    Tasks: sheet('tasks'),
    Items: sheet('items'),
    Schedule: sheet('schedule'),
  };
}

function parsed(sheets = workbook()): Competition {
  const result = parseCompetition(sheets);
  if (!result.ok) {
    throw new Error(JSON.stringify(result.problems));
  }
  return result.competition;
}

/** Problems as "Sheet row: message". */
function problems(sheets: WorkbookSheets): string[] {
  const result = parseCompetition(sheets);
  return result.ok ? [] : result.problems.map((p) => `${p.sheet} ${p.row ?? '-'}: ${p.message}`);
}

describe('parseCompetition', () => {
  it('reads teams, tasks with typed items, and runs', () => {
    const { teams, tasks, runs } = parsed();

    expect(teams[0]).toEqual({ id: 'T01', name: 'Rover Team Alpha', origin: 'Poland, Wrocław' });
    expect(tasks[0].timeDeductions).toEqual([
      { afterSeconds: 450, percent: 10 },
      { afterSeconds: 750, percent: 20 },
      { afterSeconds: 1050, percent: 30 },
      { afterSeconds: 1350, percent: 40 },
    ]);
    expect(tasks[0].items.map(({ title: _t, description: _d, ...rule }) => rule)).toEqual([
      { ruleId: 'O/PRB-010', type: 'perUnit', points: 40, maxCount: 3, requires: null },
      { ruleId: 'O/PRB-020', type: 'perUnit', points: 20, maxCount: 3, requires: null },
      { ruleId: 'O/PRB-050', type: 'yesNo', points: 20, requires: 'O/PRB-020' },
      { ruleId: 'O/PRB-110', type: 'penalty', points: -20, maxCount: null, warnAt: 3 },
    ]);
    expect(runs[0]).toEqual({
      id: '2027-09-10-0900~probing~T01',
      date: '2027-09-10',
      // 09:00 in Warsaw in September is UTC+2.
      startsAt: new Date('2027-09-10T07:00:00Z'),
      endsAt: new Date('2027-09-10T07:30:00Z'),
      task: { id: 'probing', name: 'Probing' },
      team: teams[0],
      judges: [
        { email: 'jo.judge@example.test', name: 'Jo Judge' },
        { email: 'gina.google@example.test', name: 'Gina Google' },
      ],
    });
    expect(runs[1].judges).toHaveLength(1);
  });

  it('reads the dates and times Excel stores as numbers', () => {
    const [run] = parsed(
      workbook((r) => {
        // 2027-09-10, 09:00 and 09:30 as Excel serials.
        r.schedule[0].splice(0, 3, 46640, 0.375, 0.3958333333333333);
      }),
    ).runs;

    expect(run.id).toBe('2027-09-10-0900~probing~T01');
    expect(run.endsAt).toEqual(new Date('2027-09-10T07:30:00Z'));
  });

  it('sorts runs by start, ignores empty rows and accepts columns in any order', () => {
    const sheets = workbook((r) => {
      r.schedule.reverse();
      r.schedule.splice(1, 0, [null, '  ', null]);
    });
    sheets['Teams'] = sheets['Teams'].map(([id, name, origin]) => [origin, id, name]);

    expect(parsed(sheets).runs.map((r) => r.team.name)).toEqual([
      'Rover Team Alpha',
      'Mars Explorers',
    ]);
  });

  it('accepts numeric ids and a competition without runs yet', () => {
    const { teams, runs } = parsed(
      workbook((r) => {
        r.teams = [[7, 'Seven', 'Poland']];
        r.schedule = [];
      }),
    );

    expect(teams[0].id).toBe('7');
    expect(runs).toEqual([]);
  });

  it('lowercases judge emails', () => {
    const { runs } = parsed(workbook((r) => (r.schedule[0][5] = ' Jo.Judge@Example.test ')));
    expect(runs[0].judges[0].email).toBe('jo.judge@example.test');
  });

  it('reports every problem at once, with its sheet and row', () => {
    const found = problems(
      workbook((r) => {
        r.teams[1] = ['t01', '', 'Germany'];
        r.items[0][4] = 'bonus';
        r.schedule[1][2] = '08:00';
      }),
    );

    expect(found).toEqual([
      'Teams 3: Team name is empty',
      'Teams 3: Team ID "t01" is used twice',
      'Items 2: Type "bonus" must be per unit, yes/no, penalty, manual, bands, formula, percent off',
      'Schedule 3: End must be after Start, on the same day',
      'Schedule 3: Team ID "T02" is not in the Teams sheet',
    ]);
  });

  it.each<[string, (rows: SampleRows) => void, string]>([
    ['an id with a slash', (r) => (r.teams[1][0] = 'T/2'), 'Teams 3: Team ID "T/2" may only use'],
    [
      'an Excel error',
      (r) => (r.teams[1][1] = '#REF!'),
      'Teams 3: Team name has an Excel error (#REF!)',
    ],
    ['a task without items', (r) => r.items.pop(), 'Tasks 3: Task "presentation" has no items'],
    [
      'malformed time deductions',
      (r) => (r.tasks[0][2] = '7:30 10'),
      'Tasks 2: Time deductions "7:30 10" must look like 7:30 -10%',
    ],
    [
      'time deductions out of order',
      (r) => (r.tasks[0][2] = '12:30 -20%; 7:30 -10%'),
      'Tasks 2: Time deductions must go up',
    ],
    [
      'an unknown task in an item',
      (r) => (r.items[0][0] = 'x'),
      'Items 2: Task ID "x" is not in the Tasks sheet',
    ],
    [
      'a repeated rule',
      (r) => (r.items[1][1] = 'O/PRB-010'),
      'Items 3: Rule ID "O/PRB-010" is used twice',
    ],
    ['zero points', (r) => (r.items[0][5] = 0), 'Items 2: Points must not be 0'],
    [
      'a positive penalty',
      (r) => (r.items[3][5] = 20),
      'Items 5: Points must be negative for a penalty',
    ],
    ['text as points', (r) => (r.items[0][5] = 'forty'), 'Items 2: Points "forty" is not a number'],
    [
      'per unit without a maximum',
      (r) => (r.items[0][6] = null),
      'Items 2: Max count is needed for type "per unit"',
    ],
    [
      'a fractional count',
      (r) => (r.items[0][6] = 2.5),
      'Items 2: Max count must be a whole number',
    ],
    [
      'a column that has no meaning for the type',
      (r) => (r.items[4][6] = 3),
      'Items 6: Max count must be empty for type "manual"',
    ],
    [
      'a requirement that is not in the task',
      (r) => (r.items[2][7] = 'O/PRS-010'),
      'Items 4: Requires "O/PRS-010" must be another scored rule in task "probing"',
    ],
    [
      'requirements in a circle',
      (r) => (r.items[1][7] = 'O/PRB-050'),
      'Items 3: Requires "O/PRB-050" leads back to "O/PRB-020"',
    ],
    [
      'a required rule that takes points away',
      (r) => {
        r.items[4] = ['probing', 'O/PRS-010', 'Content', 'x', 'manual', -5, null, null, null];
        r.items[2][7] = 'O/PRS-010';
      },
      'Items 4: Requires "O/PRS-010" must be another scored rule',
    ],
    [
      'a thousands separator',
      (r) => (r.items[0][5] = '1,000'),
      'Items 2: Points "1,000" is unclear',
    ],
    [
      'an impossible date',
      (r) => (r.schedule[0][0] = '2027-02-30'),
      'Schedule 2: Date must be a date',
    ],
    ['a bad time', (r) => (r.schedule[0][1] = '9 am'), 'Schedule 2: Start must be a time'],
    [
      'a repeated run',
      (r) => r.schedule.push([...r.schedule[0]]),
      'Schedule 4: Team "T01" already has this task at this time',
    ],
    [
      'a bad email',
      (r) => (r.schedule[0][5] = 'jo'),
      'Schedule 2: Judge 1 email "jo" is not an email address',
    ],
    [
      'half of judge 2',
      (r) => (r.schedule[0][8] = null),
      'Schedule 2: Judge 2 needs both an email and a name',
    ],
    [
      'the same judge twice',
      (r) => r.schedule[0].splice(7, 2, 'jo.judge@example.test', 'Jo Judge'),
      'Schedule 2: Judge 1 and Judge 2 are the same person',
    ],
    [
      'one email with two names',
      (r) => (r.schedule[1][6] = 'Joanna'),
      'Schedule 3: Judge jo.judge@example.test is "Jo Judge" in an earlier row and "Joanna" here',
    ],
  ])('rejects %s', (_case, change, expected) => {
    const found = problems(workbook(change));
    expect(found.some((p) => p.startsWith(expected))).toBe(true);
  });

  it("doesn't report the rows that require a rule with a problem of its own", () => {
    expect(problems(workbook((r) => (r.items[1][4] = 'per unti')))).toEqual([
      'Items 3: Type "per unti" must be per unit, yes/no, penalty, manual, bands, formula, percent off',
    ]);
  });

  it('accepts a decimal comma', () => {
    const result = parseCompetition(workbook((r) => (r.items[0][5] = '0,125')));

    expect(result.ok && result.competition.tasks[0].items[0].points).toBe(0.125);
  });

  it('keeps runs apart when joined ids would look the same', () => {
    const result = parseCompetition(
      workbook((r) => {
        r.teams = [
          ['b-c', 'One', 'Poland'],
          ['c', 'Two', 'Poland'],
        ];
        r.tasks = [
          ['a', 'A', null],
          ['a-b', 'AB', null],
        ];
        r.items = ['a', 'a-b'].map((t) => [t, 'R1', 'Rule', 'x', 'manual', 5, null, null, null]);
        r.schedule = [r.schedule[0], [...r.schedule[0]]];
        r.schedule[0].splice(3, 2, 'a', 'b-c');
        r.schedule[1].splice(3, 2, 'a-b', 'c');
      }),
    );

    expect(result.ok && result.competition.runs).toHaveLength(2);
  });

  it('reports missing sheets and changed headers', () => {
    const sheets = workbook();
    delete sheets['Tasks'];
    sheets['Teams'][0] = ['Team ID', 'Name', 'Origin'];

    expect(problems(sheets).slice(0, 3)).toEqual([
      'Teams 1: Column "Name" is not in the template',
      'Teams 1: Column "Team name" is missing',
      'Tasks -: The sheet is missing',
    ]);
  });

  it('refuses a file without teams, and one too large for a single import', () => {
    expect(
      problems(
        workbook((r) => {
          r.teams = [];
          r.schedule = [];
        }),
      ),
    ).toEqual(['Teams -: Add at least one team']);
    expect(
      problems(
        workbook((r) => {
          r.teams = Array.from({ length: 490 }, (_, i) => [`T${i}`, `Team ${i}`, 'Poland']);
          r.schedule = [];
        }),
      ),
    ).toEqual([
      'Schedule -: Teams, tasks and runs together must not exceed 490; this file has 492',
    ]);
  });
});

describe('venueInstant', () => {
  it('uses summer and winter time, and the offset on each side of a change', () => {
    expect(venueInstant('2027-09-10', '09:00').toISOString()).toBe('2027-09-10T07:00:00.000Z');
    expect(venueInstant('2027-01-10', '09:00').toISOString()).toBe('2027-01-10T08:00:00.000Z');
    // Clocks go back at 03:00 on 2027-10-31.
    expect(venueInstant('2027-10-31', '01:00').toISOString()).toBe('2027-10-30T23:00:00.000Z');
    expect(venueInstant('2027-10-31', '04:00').toISOString()).toBe('2027-10-31T03:00:00.000Z');
  });
});

describe('summaries', () => {
  it('adds up the maximum points without penalties', () => {
    expect(parsed().tasks.map(maxTaskPoints)).toEqual([200, 50]);
  });

  it('adds fractions without a binary tail', () => {
    const item = { ruleId: 'R', title: '', description: '', type: 'perUnit' as const };
    const items = [{ ...item, points: 0.7, maxCount: 3, requires: null }];

    expect(maxTaskPoints({ id: 't', name: 'T', timeDeductions: [], items })).toBe(2.1);
  });

  it('lists each judge once, by name', () => {
    expect(competitionJudges(parsed()).map((j) => j.name)).toEqual(['Gina Google', 'Jo Judge']);
  });
});

describe('measurements and percentages', () => {
  const sampling = (change: (items: CellValue[][]) => void = () => undefined) =>
    workbook((rows) => {
      addSampling(rows);
      change(rows.items.filter(([taskId]) => taskId === 'sampling'));
    });
  const UNIT = 9;
  const BANDS = 10;
  const COMPARE = 11;

  it('are read with their unit, bands and comparison', () => {
    const items = parsed(sampling()).tasks[2].items;
    expect(items[0]).toMatchObject({
      type: 'bands',
      points: 25,
      unit: 'g',
      bands: [
        { op: '>', limit: 0, points: 5 },
        { op: '>', limit: 25, points: 10 },
        { op: '>', limit: 50, points: 15 },
        { op: '>', limit: 75, points: 20 },
        { op: '>', limit: 100, points: 25 },
      ],
      compareWith: null,
    });
    expect(items.find(({ ruleId }) => ruleId === 'O/SCI-240-1')).toMatchObject({
      compareWith: 'O/SCI-210-1',
      unit: 'g',
      bands: [{ op: '<', limit: 1 }, { limit: 10 }, { limit: 50 }, { limit: 500, points: 1 }],
    });
  });

  it('may be written the way people type them', () => {
    const [item] = parsed(sampling(([row]) => (row[BANDS] = ' ≥0,5:5 ;> 25 : 25; '))).tasks[2]
      .items;
    expect(item).toMatchObject({
      bands: [
        { op: '>=', limit: 0.5, points: 5 },
        { op: '>', limit: 25, points: 25 },
      ],
    });
  });

  it('are not needed in a file made from an earlier template', () => {
    const sheets = workbook();
    sheets['Items'] = sheets['Items'].map((row) => row.slice(0, UNIT));
    expect(problems(sheets)).toEqual([]);
    // Any other missing column could hide data.
    sheets['Items'] = sheets['Items'].map((row) => row.slice(0, UNIT - 1));
    expect(problems(sheets)).toContain('Items 1: Column "Warn at count" is missing');
  });

  it.each<[string, (items: CellValue[][]) => void, string]>([
    ['no unit', ([row]) => (row[UNIT] = null), 'Unit is needed for type "bands"'],
    ['no bands', ([row]) => (row[BANDS] = null), 'Bands are needed for type "bands"'],
    ['only semicolons', ([row]) => (row[BANDS] = ';'), 'Bands are needed for type "bands"'],
    [
      'a thousands separator',
      ([row]) => (row[BANDS] = '>0: 5; >1,000: 25'),
      'Bands ">1,000: 25" is unclear; write it without a thousands separator',
    ],
    [
      'bands written as ranges',
      ([row]) => (row[BANDS] = '1-25: 5'),
      'Bands "1-25: 5" must look like >25: 10',
    ],
    [
      'a limit twice',
      ([row]) => (row[BANDS] = '>5: 5; >=5: 25'),
      'Bands must go up, in both the limit and points, from more than 0',
    ],
    [
      'fewer points for more',
      ([row]) => (row[BANDS] = '>5: 25; >10: 5'),
      'Bands must go up, in both the limit and points, from more than 0',
    ],
    [
      'other points than the best band',
      ([row]) => (row[5] = 30),
      'Points must be 25, the most that the bands give',
    ],
    [
      'a difference without a comparison',
      ([row]) => (row[BANDS] = '<5: 25'),
      'Bands "<5: 25" must start with > or >=; < is only for Compare with',
    ],
    [
      'bands that go up for a comparison',
      (items) => items[3].splice(UNIT, 3, null, items[3][BANDS], 'O/SCI-210-1'),
      'Bands ">=5: 5" must start with <, because a smaller difference is better',
    ],
    [
      'a comparison of a weight with a length',
      (items) => {
        items[6][UNIT] = 'g';
        items[6][COMPARE] = 'O/SCI-210-4';
      },
      'Unit must be cm, like "O/SCI-210-4", or empty',
    ],
    ['bands for a count', (items) => (items[9][BANDS] = '>0: 1'), 'Bands must be empty for type'],
    [
      'more than 100 percent',
      (items) => (items[15][5] = -120),
      'Points must be from -100 to -1 for percent off',
    ],
    [
      'a positive percentage',
      (items) => (items[15][5] = 20),
      'Points must be from -100 to -1 for percent off',
    ],
  ])('refuse %s', (_case, change, message) => {
    const found = problems(sampling(change));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(message);
  });

  it.each(['O/SCI-220', 'O/SCI-240-2', 'O/SCI-240-1', 'O/SCI-999'])(
    'refuse a comparison with %s, which measures nothing itself',
    (ruleId) => {
      const found = problems(
        sampling((items) => {
          items.find((row) => row[1] === 'O/SCI-240-1')![COMPARE] = ruleId;
        }),
      );
      expect(found).toEqual([
        expect.stringContaining(`Compare with "${ruleId}" must be a bands rule in task "sampling"`),
      ]);
    },
  );

  it('refuse a second percentage in a task', () => {
    const sheets = sampling();
    const row = sheets['Items'][sheets['Items'].length - 1];
    sheets['Items'].push(row.map((cell, i) => (i === 1 ? 'O/SCI-941' : cell)));
    expect(problems(sheets)).toEqual([
      expect.stringContaining('Task "sampling" already has a rule of type "percent off"'),
    ]);
  });
});

describe('formulas', () => {
  const [POINTS, UNIT, FORMULA, LOWEST] = [5, 9, 12, 13];
  const workbookWith = (change: (mass: CellValue[]) => void = () => undefined) =>
    workbook((rows) => {
      addNavigation(rows);
      change(rows.items.find(([, ruleId]) => ruleId === 'O/ADP-TRV')!);
    });
  const mass = (formula: string) => {
    const task = parsed(workbookWith((row) => (row[FORMULA] = formula))).tasks[4];
    return task.items[0];
  };

  it('are read with their unit, lines and lowest points', () => {
    const tasks = parsed(workbookWith()).tasks;
    expect(tasks[2].items[0]).toMatchObject({
      type: 'formula',
      points: 30,
      minPoints: 0,
      unit: 'm',
      formula: [{ op: '>=', limit: 0, start: 30, step: -6, per: 1, count: 'rounded' }],
    });
    expect(tasks[4].items[0]).toMatchObject({
      minPoints: -50,
      formula: [
        { op: '<=', limit: 75, start: 15, step: 1, per: 1, count: 'full' },
        { op: '>', limit: 75, start: 0, step: -1, per: 0.5, count: 'started' },
      ],
    });
    expect(tasks[4].items[2]).toMatchObject({
      formula: [
        { op: '<=', limit: 5, start: 20, step: 0 },
        { step: -10, count: 'full' },
      ],
    });
  });

  it('may be written the way people type them', () => {
    expect(mass(' ≤75:15+1 per FULL 1 ;> 75 : 0 − 1 per 0,5 exact; ')).toMatchObject({
      formula: [
        { op: '<=', limit: 75, start: 15, step: 1, per: 1, count: 'full' },
        { op: '>', limit: 75, start: 0, step: -1, per: 0.5, count: 'exact' },
      ],
    });
  });

  it('are not needed in a file made from an earlier template', () => {
    const sheets = workbook(addSampling);
    sheets['Items'] = sheets['Items'].map((row) => row.slice(0, FORMULA));
    expect(problems(sheets)).toEqual([]);
  });

  const GOOD = '<=75: 15 +1 per full 1';
  it.each<[string, (row: CellValue[]) => void, string]>([
    ['no unit', (row) => (row[UNIT] = null), 'Unit is needed for type "formula"'],
    ['no formula', (row) => (row[FORMULA] = null), 'Formula is needed for type "formula"'],
    ['no lowest points', (row) => (row[LOWEST] = null), 'Lowest points is needed'],
    ['lowest points above 0', (row) => (row[LOWEST] = 5), 'Lowest points must be 0 or negative'],
    ['negative points', (row) => (row[POINTS] = -30), 'Points must be positive for formula'],
    [
      'arithmetic',
      (row) => (row[FORMULA] = '30 - 6*d'),
      'Formula "30 - 6*d" must look like >75: 0 -1 per started 0.5',
    ],
    [
      'a line without a start',
      (row) => (row[FORMULA] = `${GOOD}; >75: -1 per 1`),
      'must look like',
    ],
    ['two roundings', (row) => (row[FORMULA] = '>=0: 30 -6 per full 1 rounded'), 'must look like'],
    ['a step of 0', (row) => (row[FORMULA] = `${GOOD}; >75: 0 -1 per full 0`), 'has a step of 0'],
    [
      'a thousands separator',
      (row) => (row[FORMULA] = `${GOOD}; >75: 0 -1 per full 1,000`),
      'is unclear; write it without a thousands separator',
    ],
    [
      'a step without a word for its parts',
      (row) => (row[FORMULA] = `${GOOD}; >75: 0 -1 per 0.5`),
      'must look like',
    ],
    [
      'a limit that no line has',
      (row) => (row[FORMULA] = '<75: 15 +1 per full 1; >75: 0 -1 per started 0.5'),
      'Formula leaves out some measurements',
    ],
    [
      'a hole between lines',
      (row) => (row[FORMULA] = `${GOOD}; >80: 0 -1 per started 0.5`),
      'Formula leaves out some measurements',
    ],
    ['no line for more', (row) => (row[FORMULA] = GOOD), 'Formula leaves out some measurements'],
    [
      'a third line',
      (row) => (row[FORMULA] = `${GOOD}; >75: 0 -1 per started 0.5; >80: -50`),
      'Formula has two lines for the same measurement',
    ],
    [
      'a line for 0 that would never be used',
      (row) => (row[FORMULA] = '<=0: 30; >0: 30 -6 per 1 rounded'),
      'for a measurement of 0, start a line with >=0',
    ],
    [
      'lines that overlap',
      (row) => (row[FORMULA] = '<=80: 15 +1 per full 1; >75: 0 -1 per started 0.5'),
      'Formula has two lines for the same measurement',
    ],
    [
      'a start outside the range',
      (row) => (row[FORMULA] = '<=75: 150 +1 per full 1; >75: 0 -1 per started 0.5'),
      'Formula "<=75: 150 +1 per full 1" must start from -50 to 30 points',
    ],
    [
      'more points than it gives',
      (row) => (row[FORMULA] = '<=75: 15; >75: 0 -1 per started 0.5'),
      'Points must be 15, the most that the formula gives',
    ],
    [
      'fewer lowest points than it gives',
      (row) => (row[FORMULA] = `${GOOD}; >75: 0`),
      'Lowest points must be 0, the fewest that the formula gives',
    ],
    ['bands', (row) => (row[10] = '>0: 5'), 'Bands must be empty for type "formula"'],
  ])('refuse %s', (_case, change, message) => {
    const found = problems(workbookWith(change));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(message);
  });

  it.each([
    ['is never below 0', '<=5: 20; >5: 10', 20],
    ['has a line break between its lines', '<=5: 20\n>5: 10', 20],
    ['goes up from the lowest points it gives', '>=0: 10 +1 per full 1', 50],
    ['starts a step below what it says', '>0: 30 -6 per started 1', 24],
  ])('may be one that %s', (_case, formula, points) => {
    const sheets = workbookWith((row) => {
      [row[POINTS], row[FORMULA], row[LOWEST]] = [points, formula, 0];
    });
    expect(problems(sheets)).toEqual([]);
  });

  it('can not be required by another rule', () => {
    const sheets = workbook((rows) => {
      addNavigation(rows);
      rows.items.find(([, ruleId]) => ruleId === 'O/NAV-030')![7] = 'O/NAV-010-1';
    });
    expect(problems(sheets)).toEqual([
      expect.stringContaining('Requires "O/NAV-010-1" can\'t be a formula rule'),
    ]);
  });

  it('count towards the most points of a task, not the fewest', () => {
    const tasks = parsed(workbookWith()).tasks;
    expect(maxTaskPoints(tasks[4])).toBe(80);
  });
});

describe('qualification tasks and third checker (S-06)', () => {
  it('reads Qualification: yes and propagates it to runs', () => {
    const comp = parsed(workbook(addQualification));
    const qual = comp.tasks.find((t) => t.id === 'preliminary-report');
    expect(qual?.qualification).toBe(true);
    expect(comp.tasks.find((t) => t.id === 'probing')?.qualification).toBeUndefined();
    const run = comp.runs.find((r) => r.task.id === 'preliminary-report');
    expect(run?.task.qualification).toBe(true);
  });

  it('refuses invalid values in Qualification column', () => {
    const sheets = workbook((rows) => {
      rows.tasks[0][3] = 'maybe';
    });
    expect(problems(sheets)).toContain('Tasks 2: Qualification must be "yes" or empty');
  });

  it('accepts older templates without Qualification or Judge 3 columns', () => {
    const sheets = workbook();
    sheets['Tasks'] = sheets['Tasks'].map((row) => row.slice(0, 3));
    sheets['Schedule'] = sheets['Schedule'].map((row) => row.slice(0, 9));
    expect(problems(sheets)).toEqual([]);
  });

  it('reads a third judge on a run and rejects duplicates or incomplete pairs', () => {
    const sheets = workbook((rows) => {
      addQualification(rows);
      const run = rows.schedule.find((r) => r[3] === 'preliminary-report')!;
      run[9] = 'third.judge@example.test';
      run[10] = 'Third Judge';
    });
    const comp = parsed(sheets);
    const run = comp.runs.find((r) => r.task.id === 'preliminary-report' && r.team.id === 'T01')!;
    expect(run.judges).toHaveLength(3);
    expect(run.judges[2]).toEqual({ email: 'third.judge@example.test', name: 'Third Judge' });

    const duplicate = workbook((rows) => {
      addQualification(rows);
      const run = rows.schedule.find((r) => r[3] === 'preliminary-report')!;
      run[9] = 'jo.judge@example.test';
      run[10] = 'Jo Judge';
    });
    expect(problems(duplicate)).toContain(
      'Schedule 4: Judge 3 is already assigned to this run',
    );

    const incomplete = workbook((rows) => {
      addQualification(rows);
      const run = rows.schedule.find((r) => r[3] === 'preliminary-report')!;
      run[9] = 'third.judge@example.test';
      run[10] = null;
    });
    expect(problems(incomplete)).toContain('Schedule 4: Judge 3 needs both an email and a name');
  });
});
