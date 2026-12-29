// Corrections to a stored competition (FR-002). Pure: no Angular, no Firebase.
//
// An edit is checked by the import's own parser: the competition is turned back into the template's
// rows, one row changes, and `parseCompetition` reads the result. So an edit can never store
// something an import would refuse, and there is one set of rules to maintain.
import {
  type CellValue,
  type Competition,
  type CompetitionItem,
  type CompetitionRun,
  type CompetitionTask,
  type CompetitionTeam,
  ITEM_TYPE_COLUMNS,
  ITEM_TYPE_LABELS,
  MAX_DOCUMENTS,
  OPTIONAL_ITEM_COLUMNS,
  type OptionalItemColumn,
  type SheetKey,
  TEMPLATE,
  type TimeDeduction,
  type WorkbookSheets,
  competitionJudges,
  formatBands,
  formatFormula,
  itemTypeOf,
  parseCompetition,
  venueWallClock,
} from './competition';
import { sameScoring } from './scoring';

/** What can be edited: the template's sheets, and a judge in all their runs at once. */
export type EditTarget = SheetKey | 'judges';

/** One row as text, by the template's column keys; '' is an empty cell. */
export type EditCells = Record<string, string>;

export interface EditRow {
  /** Team, task or run id, `itemKey()` for an item, or a judge's email. */
  key: string;
  cells: EditCells;
}

export type CompetitionEdit =
  | { action: 'add' | 'change'; target: EditTarget; key: string; cells: EditCells }
  | { action: 'remove'; target: EditTarget; key: string };

export interface EditProblem {
  message: string;
  /** The column the problem is about, or null when it is about the whole row or another one. */
  column: string | null;
  /** Names another row the edit would break, or null when the problem is in the edited row. */
  where: string | null;
}

export type EditResult =
  | { ok: true; competition: Competition }
  | { ok: false; problems: EditProblem[] };

const SHEETS = Object.keys(TEMPLATE) as SheetKey[];

/** Fixed once stored: runs, "Requires" and later scores refer to them. */
export const FIXED_COLUMNS: Record<EditTarget, readonly string[]> = {
  teams: ['id'],
  tasks: ['id'],
  items: ['taskId', 'ruleId'],
  schedule: ['taskId', 'teamId'],
  judges: [],
};

export function itemKey(taskId: string, ruleId: string): string {
  return `${taskId}\n${ruleId}`;
}

/** The rows of one target, in the template's shape. */
export function editRows(competition: Competition, target: EditTarget): EditRow[] {
  switch (target) {
    case 'teams':
      return competition.teams.map(({ id, name, origin }) => ({
        key: id,
        cells: { id, name, origin },
      }));
    case 'tasks':
      return competition.tasks.map(({ id, name, timeDeductions, qualification }) => ({
        key: id,
        cells: {
          id,
          name,
          timeDeductions: formatTimeDeductions(timeDeductions),
          qualification: qualification ? 'yes' : '',
        },
      }));
    case 'items':
      return competition.tasks.flatMap((task) =>
        task.items.map((item) => ({
          key: itemKey(task.id, item.ruleId),
          cells: itemCells(task.id, item),
        })),
      );
    case 'schedule':
      return competition.runs.map((run) => ({ key: run.id, cells: runCells(run) }));
    case 'judges':
      return competitionJudges(competition).map(({ email, name }) => ({
        key: email,
        cells: { email, name },
      }));
  }
}

function formatTimeDeductions(steps: readonly TimeDeduction[]): string {
  return steps
    .map(({ afterSeconds, percent }) => {
      const seconds = String(afterSeconds % 60).padStart(2, '0');
      return `${Math.floor(afterSeconds / 60)}:${seconds} -${percent}%`;
    })
    .join('; ');
}

function itemCells(taskId: string, item: CompetitionItem): EditCells {
  const text = (value: string | number | null | undefined) => String(value ?? '');
  return {
    taskId,
    ruleId: item.ruleId,
    title: item.title,
    description: item.description,
    type: ITEM_TYPE_LABELS[item.type],
    points: text(item.points),
    maxCount: text('maxCount' in item ? item.maxCount : null),
    requires: text('requires' in item ? item.requires : null),
    warnAt: text('warnAt' in item ? item.warnAt : null),
    // A comparison takes its unit from the other rule, so that one can still be corrected.
    unit: text('unit' in item && !('compareWith' in item && item.compareWith) ? item.unit : null),
    bands: 'bands' in item ? formatBands(item.bands) : '',
    compareWith: text('compareWith' in item ? item.compareWith : null),
    formula: 'formula' in item ? formatFormula(item.formula) : '',
    minPoints: text('minPoints' in item ? item.minPoints : null),
  };
}

function runCells(run: CompetitionRun): EditCells {
  const start = venueWallClock(run.startsAt);
  const [first, second, third] = run.judges;
  return {
    date: start.date,
    start: start.time,
    end: venueWallClock(run.endsAt).time,
    taskId: run.task.id,
    teamId: run.team.id,
    judge1Email: first?.email ?? '',
    judge1Name: first?.name ?? '',
    judge2Email: second?.email ?? '',
    judge2Name: second?.name ?? '',
    judge3Email: third?.email ?? '',
    judge3Name: third?.name ?? '',
  };
}

type Rows = Record<SheetKey, EditRow[]>;

function allRows(competition: Competition): Rows {
  return Object.fromEntries(SHEETS.map((sheet) => [sheet, editRows(competition, sheet)])) as Rows;
}

function toSheets(rows: Rows): { sheets: WorkbookSheets; runIds: string[] } {
  const sheets: WorkbookSheets = {};
  for (const sheet of SHEETS) {
    const columns = Object.entries(TEMPLATE[sheet].columns);
    sheets[TEMPLATE[sheet].name] = [
      columns.map(([, { header }]): CellValue => header),
      ...rows[sheet].map(({ cells }) => columns.map(([key]): CellValue => cells[key] || null)),
    ];
  }
  return { sheets, runIds: rows.schedule.map(({ key }) => key) };
}

/** The competition as a filled-in template: the inverse of `parseCompetition`. */
export function competitionSheets(competition: Competition): {
  sheets: WorkbookSheets;
  runIds: string[];
} {
  return toSheets(allRows(competition));
}

const problem = (
  message: string,
  column: string | null = null,
  where: string | null = null,
): EditProblem => ({ message, column, where });

/** Applies one edit and returns the corrected competition, or everything that is wrong with it. */
export function applyEdit(competition: Competition, edit: CompetitionEdit): EditResult {
  const refused = refusal(competition, edit);
  if (refused) {
    return { ok: false, problems: [refused] };
  }
  if (edit.action === 'add' && edit.target !== 'judges' && isBlank(edit.cells)) {
    // The parser skips a row without any content.
    const required = Object.entries(TEMPLATE[edit.target].columns).filter(([, c]) => c.required);
    return {
      ok: false,
      problems: required.map(([key, { header }]) =>
        problem(`${formLabel(edit.target, header)} is empty`, key),
      ),
    };
  }
  const rows = allRows(competition);
  if (edit.target === 'judges') {
    if (edit.action === 'change') {
      replaceJudge(rows.schedule, edit.key, edit.cells);
    }
  } else if (edit.action === 'remove') {
    rows[edit.target] = rows[edit.target].filter(({ key }) => key !== edit.key);
  } else {
    const sheet = rows[edit.target];
    const index = edit.action === 'change' ? sheet.findIndex(({ key }) => key === edit.key) : -1;
    const row = { key: edit.key, cells: editedCells(edit.target, edit.cells, sheet[index]) };
    sheet.splice(index === -1 ? sheet.length : index, index === -1 ? 0 : 1, row);
  }

  const { sheets, runIds } = toSheets(rows);
  const result = parseCompetition(sheets, runIds);
  return result.ok
    ? result
    : {
        ok: false,
        problems: distinct(
          result.problems.map(({ sheet: name, row, message, column }) => {
            const sheet = SHEETS.find((key) => TEMPLATE[key].name === name)!;
            const found = row === null ? undefined : rows[sheet][row - 2];
            if (edit.target === 'judges') {
              return judgeProblem(message, column);
            }
            const own = !found || (sheet === edit.target && found.key === edit.key);
            return own
              ? problem(formLabel(edit.target, message), column ?? null)
              : problem(message, null, rowLabel(competition, sheet, found));
          }),
        ),
      };
}

function isBlank(cells: EditCells): boolean {
  return Object.values(cells).every((cell) => cell.trim() === '');
}

/** Fixed columns come from the stored row, and an item keeps only the cells its type uses. */
function editedCells(target: SheetKey, cells: EditCells, stored: EditRow | undefined): EditCells {
  const result = { ...cells };
  if (stored) {
    FIXED_COLUMNS[target].forEach((column) => (result[column] = stored.cells[column]));
  }
  const type = target === 'items' ? itemTypeOf(result['type'] ?? '') : null;
  if (type) {
    const used: readonly OptionalItemColumn[] = ITEM_TYPE_COLUMNS[type];
    for (const column of OPTIONAL_ITEM_COLUMNS) {
      if (!used.includes(column)) {
        result[column] = '';
      }
    }
    if (result['compareWith']) {
      result['unit'] = '';
    }
  }
  return result;
}

function replaceJudge(runs: EditRow[], email: string, cells: EditCells): void {
  for (const run of runs) {
    for (const n of [1, 2, 3]) {
      if (run.cells[`judge${n}Email`] === email) {
        run.cells = {
          ...run.cells,
          [`judge${n}Email`]: cells['email'],
          [`judge${n}Name`]: cells['name'],
        };
      }
    }
  }
}

/** A run's form offers tasks and teams by name, not by the ids of the sheet. */
function formLabel(target: EditTarget, message: string): string {
  return target === 'schedule' ? message.replace(/^(Task|Team) ID\b/, '$1') : message;
}

/** The parser saw the judge in every one of their runs; the form has one email and one name. */
function judgeProblem(message: string, column: string | undefined): EditProblem {
  const key = column?.endsWith('Email') ? 'email' : column?.endsWith('Name') ? 'name' : null;
  return problem(
    message.replace(/^Judge [123] (email|name)/, (_, word) => (word === 'email' ? 'Email' : 'Name')),
    key,
  );
}

function distinct(problems: EditProblem[]): EditProblem[] {
  const seen = new Set<string>();
  return problems.filter((p) => {
    const key = JSON.stringify(p);
    return !seen.has(key) && !!seen.add(key);
  });
}

function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * What the parser would refuse in words about sheets and rows, or wouldn't notice: said here in the
 * words of someone who edits one row.
 */
function refusal(competition: Competition, edit: CompetitionEdit): EditProblem | null {
  const { target, action, key } = edit;
  if (action !== 'add' && !editRows(competition, target).some((row) => row.key === key)) {
    return problem('This no longer exists');
  }
  if (action === 'add' && (target === 'teams' || target === 'schedule')) {
    const { teams, tasks, runs } = competition;
    if (teams.length + tasks.length + runs.length >= MAX_DOCUMENTS) {
      return problem(`Teams, tasks and runs together must not exceed ${MAX_DOCUMENTS}`);
    }
  }
  if (target === 'judges') {
    return action === 'change'
      ? judgeRefusal(competition, key, edit.cells)
      : problem('Judges are added and removed on their runs');
  }
  if (target === 'tasks' && action !== 'change') {
    return problem('Tasks are added and removed by importing the competition again');
  }
  if (action === 'remove') {
    return removalRefusal(competition, target, key);
  }
  if (target === 'schedule') {
    return runRefusal(competition, key, edit.cells);
  }
  if (target === 'items' && !competition.tasks.some(({ id }) => id === edit.cells['taskId'])) {
    return problem('This task no longer exists');
  }
  return null;
}

function removalRefusal(
  competition: Competition,
  target: EditTarget,
  key: string,
): EditProblem | null {
  if (target === 'teams') {
    const runs = competition.runs.filter((run) => run.team.id === key).length;
    return runs === 0
      ? null
      : problem(`This team has ${count(runs, 'run')}. Delete ${runs === 1 ? 'it' : 'them'} first`);
  }
  if (target === 'items') {
    const task = competition.tasks.find(({ id }) => key.startsWith(itemKey(id, '')))!;
    if (task.items.length === 1) {
      return problem("This is the task's only item, and a task needs at least one");
    }
    const ruleId = key.slice(itemKey(task.id, '').length);
    const dependent = task.items.find((item) => 'requires' in item && item.requires === ruleId);
    if (dependent) {
      return problem(`${dependent.ruleId} requires this item. Change that one first`);
    }
    const compared = task.items.find(
      (item) => item.type === 'bands' && item.compareWith === ruleId,
    );
    return compared
      ? problem(`${compared.ruleId} is compared with this item. Change that one first`)
      : null;
  }
  return null;
}

function judgeRefusal(competition: Competition, key: string, cells: EditCells): EditProblem | null {
  const email = (cells['email'] ?? '').trim().toLowerCase();
  if (email === '') {
    return problem('Email is empty', 'email');
  }
  if ((cells['name'] ?? '').trim() === '') {
    return problem('Name is empty', 'name');
  }
  const other = competitionJudges(competition).find((j) => j.email === email && email !== key);
  return other ? problem(`${email} already belongs to ${other.name}`, 'email') : null;
}

function runRefusal(competition: Competition, key: string, cells: EditCells): EditProblem | null {
  if (cells['taskId'] && !competition.tasks.some(({ id }) => id === cells['taskId'])) {
    return problem('This task no longer exists', 'taskId');
  }
  if (cells['teamId'] && !competition.teams.some(({ id }) => id === cells['teamId'])) {
    return problem('This team no longer exists', 'teamId');
  }
  // Editing one run must never rename a judge everywhere, or give one person two names.
  const known = new Map(competitionJudges(competition).map(({ email, name }) => [email, name]));
  for (const n of [1, 2, 3]) {
    const email = (cells[`judge${n}Email`] ?? '').trim().toLowerCase();
    const name = (cells[`judge${n}Name`] ?? '').trim();
    const knownName = known.get(email);
    if (knownName !== undefined && name !== '' && name !== knownName) {
      return problem(
        `${email} belongs to ${knownName}. Choose them from the list, or correct their name under Judges`,
        `judge${n}Email`,
      );
    }
  }
  return null;
}

/** How a row is named to the head judge, e.g. "2027-09-10 09:00 Rover Team Alpha, Probing". */
export function rowLabel(competition: Competition, target: EditTarget, row: EditRow): string {
  const { cells } = row;
  switch (target) {
    case 'teams':
    case 'tasks':
    case 'judges':
      return cells['name'];
    case 'items':
      return `${cells['ruleId']} ${cells['title']}`;
    case 'schedule': {
      const team = competition.teams.find(({ id }) => id === cells['teamId']);
      const task = competition.tasks.find(({ id }) => id === cells['taskId']);
      return `${cells['date']} ${cells['start']} ${team?.name ?? cells['teamId']}, ${task?.name ?? cells['taskId']}`;
    }
  }
}

export interface CompetitionChanges {
  teams: { put: CompetitionTeam[]; added: string[]; removed: string[] };
  /**
   * `rulesChanged`: items or time deductions differ, so the task needs a new rules version.
   * `scoringChanged`: points differ too, so the head judge decides about the scores already given.
   */
  tasks: { task: CompetitionTask; rulesChanged: boolean; scoringChanged: boolean }[];
  /** `put` includes runs whose copy of a team's or task's name changed. */
  runs: { put: CompetitionRun[]; added: string[]; removed: string[] };
}

/** What has to be stored to get from one competition to the other. */
export function competitionChanges(before: Competition, after: Competition): CompetitionChanges {
  const teamContent = (team: CompetitionTeam) => JSON.stringify([team.name, team.origin]);
  const rules = (task: CompetitionTask) =>
    JSON.stringify([
      formatTimeDeductions(task.timeDeductions),
      ...task.items.map((item) => Object.values(itemCells(task.id, item))),
    ]);
  const runContent = (run: CompetitionRun) =>
    JSON.stringify([
      Object.values(runCells(run)),
      run.task.name,
      Boolean(run.task.qualification),
      run.team.name,
      run.team.origin,
    ]);

  const oldTasks = new Map(before.tasks.map((task) => [task.id, task]));
  return {
    teams: difference(before.teams, after.teams, teamContent),
    tasks: after.tasks.flatMap((task) => {
      const old = oldTasks.get(task.id);
      const rulesChanged = !old || rules(old) !== rules(task);
      const scoringChanged = !old || !sameScoring(old, task);
      return rulesChanged ||
        old.name !== task.name ||
        Boolean(old.qualification) !== Boolean(task.qualification)
        ? [{ task, rulesChanged, scoringChanged }]
        : [];
    }),
    runs: difference(before.runs, after.runs, runContent),
  };
}

function difference<T extends { id: string }>(
  before: T[],
  after: T[],
  content: (row: T) => string,
) {
  const old = new Map(before.map((row) => [row.id, content(row)]));
  const kept = new Set(after.map(({ id }) => id));
  return {
    put: after.filter((row) => old.get(row.id) !== content(row)),
    added: after.filter(({ id }) => !old.has(id)).map(({ id }) => id),
    removed: before.filter(({ id }) => !kept.has(id)).map(({ id }) => id),
  };
}

export function hasChanges({ teams, tasks, runs }: CompetitionChanges): boolean {
  return [teams.put, teams.removed, tasks, runs.put, runs.removed].some((list) => list.length > 0);
}
