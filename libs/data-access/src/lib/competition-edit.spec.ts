import { type Competition, TEMPLATE, parseCompetition } from './competition';
import {
  type CompetitionEdit,
  type EditCells,
  type EditTarget,
  applyEdit,
  competitionChanges,
  competitionSheets,
  editRows,
  hasChanges,
  itemKey,
} from './competition-edit';
import { type SampleRows, addNavigation, addSampling, sampleRows } from './competition.sample';

const JO = 'jo.judge@example.test';
const GINA = 'gina.google@example.test';
const RUN_1 = '2027-09-10-0900~probing~T01';
const RUN_2 = '2027-09-10-1000~probing~T02';
const FINISH = itemKey('probing', 'O/PRB-050');
const LOAD = itemKey('probing', 'O/PRB-020');
const CONTACT = itemKey('probing', 'O/PRB-110');

function sample(change: (rows: SampleRows) => void = () => undefined): Competition {
  const rows = sampleRows();
  change(rows);
  const sheets = Object.fromEntries(
    (Object.keys(TEMPLATE) as (keyof SampleRows)[]).map((key) => [
      TEMPLATE[key].name,
      [Object.values(TEMPLATE[key].columns).map(({ header }) => header), ...rows[key]],
    ]),
  );
  return expectOk(parseCompetition(sheets));
}

function expectOk(
  result: { ok: true; competition: Competition } | { ok: false; problems: unknown[] },
): Competition {
  if (!result.ok) {
    throw new Error(JSON.stringify(result.problems));
  }
  return result.competition;
}

function cellsOf(competition: Competition, target: EditTarget, key: string): EditCells {
  return editRows(competition, target).find((row) => row.key === key)!.cells;
}

/** A change of some cells of one row, the rest as stored. */
function change(
  competition: Competition,
  target: EditTarget,
  key: string,
  cells: EditCells,
): CompetitionEdit {
  const stored = cellsOf(competition, target, key);
  return { action: 'change', target, key, cells: { ...stored, ...cells } };
}

function problems(competition: Competition, edit: CompetitionEdit) {
  const result = applyEdit(competition, edit);
  return result.ok ? [] : result.problems;
}

describe('competitionSheets', () => {
  it('gives back the same competition through the parser', () => {
    const competition = sample((rows) => {
      rows.items[4][5] = '0,125';
      rows.items[0][3] = 'First line.\nSecond line.';
      rows.tasks[1][2] = '0:05 -2.5%';
      // Clocks go back that night: 02:30 happens twice.
      rows.schedule[0].splice(0, 3, '2027-10-31', '02:30', '02:45');
    });
    const { sheets, runIds } = competitionSheets(competition);

    expect(expectOk(parseCompetition(sheets, runIds))).toEqual(competition);
  });
});

describe('applyEdit', () => {
  it('keeps the id of a run that moves, and sorts it into its new place', () => {
    const before = sample();
    const after = expectOk(
      applyEdit(before, change(before, 'schedule', RUN_1, { start: '11:00', end: '11:30' })),
    );

    expect(after.runs.map(({ id }) => id)).toEqual([RUN_2, RUN_1]);
    expect(after.runs[1].startsAt).toEqual(new Date('2027-09-10T09:00:00Z'));
  });

  it('accepts a new run at the start a moved run had before', () => {
    const before = sample();
    const moved = expectOk(
      applyEdit(before, change(before, 'schedule', RUN_1, { start: '11:00', end: '11:30' })),
    );
    const cells = cellsOf(before, 'schedule', RUN_1);
    const after = expectOk(
      applyEdit(moved, { action: 'add', target: 'schedule', key: 'random', cells }),
    );

    expect(after.runs.map(({ id }) => id)).toEqual(['random', RUN_2, RUN_1]);
  });

  it('does not let a stored run change its team or task', () => {
    const before = sample();
    const after = expectOk(
      applyEdit(before, change(before, 'schedule', RUN_1, { teamId: 'T02', end: '09:40' })),
    );
    expect(after.runs[0].team.id).toBe('T01');
  });

  it('reports a second run of the same team, task and start', () => {
    const before = sample((rows) => (rows.schedule[1][4] = 'T01'));
    const id = '2027-09-10-1000~probing~T01';
    expect(problems(before, change(before, 'schedule', id, { start: '09:00' }))).toEqual([
      { message: 'Team "T01" already has this task at this time', column: 'start', where: null },
    ]);
  });

  it('renames a team in its runs', () => {
    const before = sample();
    const after = expectOk(applyEdit(before, change(before, 'teams', 'T01', { name: 'Alpha' })));
    expect(after.runs[0].team.name).toBe('Alpha');
  });

  it('points at the field with the problem', () => {
    const before = sample();
    expect(problems(before, change(before, 'teams', 'T01', { name: ' ' }))).toEqual([
      { message: 'Team name is empty', column: 'name', where: null },
    ]);
    expect(problems(before, change(before, 'schedule', RUN_1, { end: '08:00' }))).toEqual([
      { message: 'End must be after Start, on the same day', column: 'end', where: null },
    ]);
  });

  it('lists every required field of an empty new row', () => {
    const found = problems(sample(), { action: 'add', target: 'teams', key: '', cells: {} });
    expect(found.map(({ column }) => column)).toEqual(['id', 'name', 'origin']);
  });

  it('refuses an id that is taken', () => {
    const cells = { id: 't01', name: 'Other', origin: 'Italy' };
    expect(problems(sample(), { action: 'add', target: 'teams', key: 't01', cells })).toEqual([
      { message: 'Team ID "t01" is used twice', column: 'id', where: null },
    ]);
  });

  it('names the other rule an item change would break', () => {
    const before = sample();
    const edit = change(before, 'items', LOAD, { type: 'penalty', points: '-20' });
    expect(problems(before, edit)).toEqual([
      {
        message: 'Requires "O/PRB-020" must be another scored rule in task "probing"',
        column: null,
        where: 'O/PRB-050 Finish line',
      },
    ]);
  });

  it('clears the cells the new item type does not use', () => {
    const before = sample();
    const after = expectOk(
      applyEdit(before, change(before, 'items', CONTACT, { type: 'manual', points: '-20' })),
    );
    expect(after.tasks[0].items[3]).toEqual({
      ruleId: 'O/PRB-110',
      title: 'Observer contact',
      description: '-20 pts each time.',
      type: 'manual',
      points: -20,
    });
  });

  it('adds an item at the end of its task', () => {
    const cells = {
      ...cellsOf(sample(), 'items', FINISH),
      ruleId: 'O/PRB-060',
      requires: '',
    };
    const key = itemKey('probing', 'O/PRB-060');
    const after = expectOk(applyEdit(sample(), { action: 'add', target: 'items', key, cells }));
    expect(after.tasks[0].items.map(({ ruleId }) => ruleId)).toEqual([
      'O/PRB-010',
      'O/PRB-020',
      'O/PRB-050',
      'O/PRB-110',
      'O/PRB-060',
    ]);
  });
});

describe('applyEdit on judges', () => {
  it('corrects a judge in all their runs, and nobody else', () => {
    const cells = { email: 'JO.new@example.test', name: 'Joanna Judge' };
    const after = expectOk(
      applyEdit(sample(), { action: 'change', target: 'judges', key: JO, cells }),
    );
    expect(after.runs.map(({ judges }) => judges)).toEqual([
      [
        { email: 'jo.new@example.test', name: 'Joanna Judge' },
        { email: GINA, name: 'Gina Google' },
      ],
      [{ email: 'jo.new@example.test', name: 'Joanna Judge' }],
    ]);
  });

  it('refuses the email of another judge, and one that is no email, once', () => {
    const edit = (email: string): CompetitionEdit => ({
      action: 'change',
      target: 'judges',
      key: JO,
      cells: { email, name: 'Jo Judge' },
    });
    expect(problems(sample(), edit(GINA))).toEqual([
      { message: `${GINA} already belongs to Gina Google`, column: 'email', where: null },
    ]);
    expect(problems(sample(), edit('jo'))).toEqual([
      { message: 'Email "jo" is not an email address', column: 'email', where: null },
    ]);
  });

  it('replaces the judge of one run only', () => {
    const before = sample();
    const tom = { judge1Email: 'tom@example.test', judge1Name: 'Tom' };
    const after = expectOk(applyEdit(before, change(before, 'schedule', RUN_1, tom)));
    expect(after.runs.map(({ judges }) => judges[0].name)).toEqual(['Tom', 'Jo Judge']);
  });

  it('swaps judge 1 and judge 2', () => {
    const before = sample();
    const swapped = {
      judge1Email: GINA,
      judge1Name: 'Gina Google',
      judge2Email: JO,
      judge2Name: 'Jo Judge',
    };
    const after = expectOk(applyEdit(before, change(before, 'schedule', RUN_1, swapped)));
    expect(after.runs[0].judges.map(({ email }) => email)).toEqual([GINA, JO]);
  });

  it('never renames a judge from a run: a new name with an old email is a problem', () => {
    const before = sample();
    const found = problems(before, change(before, 'schedule', RUN_1, { judge1Name: 'Tom' }));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ column: 'judge1Email' });
    expect(found[0].message).toContain(`${JO} belongs to Jo Judge`);
  });
});

describe('applyEdit refusals', () => {
  const remove = (target: EditTarget, key: string): CompetitionEdit => ({
    action: 'remove',
    target,
    key,
  });

  it.each<[string, CompetitionEdit, string]>([
    ['a team with runs', remove('teams', 'T01'), 'This team has 1 run. Delete it first'],
    ['a required item', remove('items', LOAD), 'O/PRB-050 requires this item'],
    ['the only item', remove('items', itemKey('presentation', 'O/PRS-010')), 'only item'],
    ['a task', remove('tasks', 'probing'), 'importing the competition again'],
    ['a judge', remove('judges', JO), 'on their runs'],
    ['a run that is gone', remove('schedule', 'gone'), 'no longer exists'],
    [
      'a run of a team that is gone',
      {
        action: 'add',
        target: 'schedule',
        key: 'x',
        cells: { ...cellsOf(sample(), 'schedule', RUN_1), teamId: 'T09' },
      },
      'This team no longer exists',
    ],
  ])('explains why it refuses %s, without spreadsheet words', (_, edit, expected) => {
    const [found] = problems(sample(), edit);
    expect(found.message).toContain(expected);
    expect(found.message).not.toMatch(/sheet|\brow\b|\bfile\b/i);
  });

  it('removes a run, a team without runs, and an item nothing requires', () => {
    let competition = expectOk(applyEdit(sample(), remove('schedule', RUN_1)));
    competition = expectOk(applyEdit(competition, remove('teams', 'T01')));
    competition = expectOk(applyEdit(competition, remove('items', FINISH)));
    expect(competition.runs).toHaveLength(1);
    expect(competition.teams).toHaveLength(1);
    expect(competition.tasks[0].items).toHaveLength(3);
  });
});

describe('editing a measurement', () => {
  const WEIGHT = itemKey('sampling', 'O/SCI-210-1');
  const READING = itemKey('sampling', 'O/SCI-240-1');
  const removal = (key: string): CompetitionEdit => ({ action: 'remove', target: 'items', key });
  const units = (competition: Competition) =>
    competition.tasks[2].items
      .filter(({ ruleId }) => ['O/SCI-210-1', 'O/SCI-240-1'].includes(ruleId))
      .map((item) => 'unit' in item && item.unit);

  it('gives back the same bands through the parser', () => {
    const competition = sample(addSampling);
    const { sheets, runIds } = competitionSheets(competition);
    expect(expectOk(parseCompetition(sheets, runIds))).toEqual(competition);
  });

  it('changes a unit for the comparison too', () => {
    const before = sample(addSampling);
    const after = expectOk(applyEdit(before, change(before, 'items', WEIGHT, { unit: 'kg' })));
    expect(units(after)).toEqual(['kg', 'kg']);
  });

  it('forgets a unit typed before choosing a comparison', () => {
    const before = sample(addSampling);
    const after = expectOk(applyEdit(before, change(before, 'items', READING, { unit: 'cm' })));
    expect(units(after)).toEqual(['g', 'g']);
  });

  it('refuses to delete or retype what another item is compared with', () => {
    const before = sample(addSampling);
    expect(problems(before, removal(WEIGHT))[0].message).toBe(
      'O/SCI-240-1 is compared with this item. Change that one first',
    );
    const retyped = change(before, 'items', WEIGHT, { type: 'manual' });
    expect(problems(before, retyped)[0].where).toBe('O/SCI-240-1 Regolith on the rover');
    expect(expectOk(applyEdit(before, removal(READING))).tasks[2].items).toHaveLength(15);
  });
});

describe('editing a formula', () => {
  const MASS = itemKey('additional-points', 'O/ADP-TRV');

  it('gives back the same formulas through the parser', () => {
    const competition = sample(addNavigation);
    const { sheets, runIds } = competitionSheets(competition);
    expect(expectOk(parseCompetition(sheets, runIds))).toEqual(competition);
  });

  it('points at the field with the problem, and clears what another type does not use', () => {
    const before = sample(addNavigation);
    const [found] = problems(before, change(before, 'items', MASS, { minPoints: '' }));
    expect(found.column).toBe('minPoints');
    const after = expectOk(applyEdit(before, change(before, 'items', MASS, { type: 'manual' })));
    expect(after.tasks[4].items[0]).not.toHaveProperty('formula');
  });
});

describe('competitionChanges', () => {
  function changes(edit: (before: Competition) => CompetitionEdit) {
    const before = sample();
    return competitionChanges(before, expectOk(applyEdit(before, edit(before))));
  }

  it('is empty when the edit changes nothing', () => {
    expect(hasChanges(changes((c) => change(c, 'schedule', RUN_1, { start: '9:00' })))).toBe(false);
  });

  it('includes the runs that carry a changed team name', () => {
    const found = changes((c) => change(c, 'teams', 'T01', { origin: 'Poland' }));
    expect(found.teams.put.map(({ id }) => id)).toEqual(['T01']);
    expect(found.runs.put.map(({ id }) => id)).toEqual([RUN_1]);
    expect(found.tasks).toEqual([]);
  });

  it('tells a new task name from new rules', () => {
    const renamed = changes((c) => change(c, 'tasks', 'probing', { name: 'Probes' }));
    expect(renamed.tasks).toMatchObject([{ task: { id: 'probing' }, rulesChanged: false }]);
    expect(renamed.runs.put).toHaveLength(2);

    const rules = changes((c) => change(c, 'items', FINISH, { points: '30' }));
    expect(rules.tasks).toMatchObject([{ task: { id: 'probing' }, rulesChanged: true }]);
    expect(rules.runs.put).toEqual([]);

    const deductions = changes((c) =>
      change(c, 'tasks', 'probing', { timeDeductions: '8:00 -10%' }),
    );
    expect(deductions.tasks).toMatchObject([{ rulesChanged: true }]);
  });

  it('lists added and removed rows', () => {
    const cells = { id: 'T03', name: 'New', origin: 'Italy' };
    const added = changes(() => ({ action: 'add', target: 'teams', key: 'T03', cells }));
    expect(added.teams).toMatchObject({ added: ['T03'], removed: [] });

    const removed = changes(() => ({ action: 'remove', target: 'schedule', key: RUN_1 }));
    expect(removed.runs).toEqual({ put: [], added: [], removed: [RUN_1] });
  });

  it.each([
    ['a blank run', {}],
    ['a run with a date only', { date: '2027-09-10' }],
  ])('names the task and team of %s as the form does', (_, cells: EditCells) => {
    const found = problems(sample(), { action: 'add', target: 'schedule', key: 'new', cells });
    const messages = found.map(({ message }) => message);
    expect(messages).toEqual(expect.arrayContaining(['Task is empty', 'Team is empty']));
  });

  it('detects toggling qualification on a task and preserves a 3rd judge across edits', () => {
    const toggled = changes((c) => change(c, 'tasks', 'presentation', { qualification: 'yes' }));
    expect(toggled.tasks).toMatchObject([
      { task: { id: 'presentation', qualification: true }, rulesChanged: false },
    ]);

    const withThird = sample();
    withThird.runs[0] = {
      ...withThird.runs[0],
      judges: [
        ...withThird.runs[0].judges,
        { email: 'third.judge@example.test', name: 'Third Judge' },
      ],
    };
    const renamedTeam = applyEdit(
      withThird,
      change(withThird, 'teams', 'T01', { name: 'Alpha Renamed' }),
    );
    expect(renamedTeam).toMatchObject({ ok: true });
    expect(renamedTeam.ok && renamedTeam.competition.runs[0].judges).toHaveLength(3);
    expect(renamedTeam.ok && renamedTeam.competition.runs[0].judges[2].email).toBe(
      'third.judge@example.test',
    );
    const renamedJudge = applyEdit(
      withThird,
      change(withThird, 'judges', 'third.judge@example.test', { name: 'Third Renamed' }),
    );
    expect(renamedJudge).toMatchObject({ ok: true });
    expect(renamedJudge.ok && renamedJudge.competition.runs[0].judges[2].name).toBe(
      'Third Renamed',
    );
  });
});
