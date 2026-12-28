// Competition contract: what one edition holds, and the app's fixed import template (FR-001).
// Pure: no Angular, no Firebase.
//
// Item types follow the Probing scoring outline (context/changes/probing-run-scoring/plan.md).

/** Schedule times in the template are wall-clock times at the venue. */
export const VENUE_TIME_ZONE = 'Europe/Warsaw';

export interface CompetitionTeam {
  id: string;
  name: string;
  origin: string;
}

interface ItemBase {
  ruleId: string;
  title: string;
  description: string;
}

/** `points` for each unit, e.g. 40 per probe found, up to `maxCount`. */
export interface PerUnitItem extends ItemBase {
  type: 'perUnit';
  points: number;
  maxCount: number;
  /** Rule ID of an item in the same task that must be at its maximum for this one to count. */
  requires: string | null;
}

export interface YesNoItem extends ItemBase {
  type: 'yesNo';
  points: number;
  requires: string | null;
}

/** Negative `points` for each occurrence, without a cap unless `maxCount` is set. */
export interface PenaltyItem extends ItemBase {
  type: 'penalty';
  points: number;
  maxCount: number | null;
  /** Occurrence from which the judge is warned, e.g. 3 for a possible disqualification. */
  warnAt: number | null;
}

/** The judge enters the points: 0 to `points`, or `points` to 0 when it is negative. */
export interface ManualItem extends ItemBase {
  type: 'manual';
  points: number;
}

/** `points` for a measurement on this side of the limit; of several that fit, the best one counts. */
export interface Band {
  op: '>' | '>=' | '<';
  limit: number;
  points: number;
}

/** The judge enters a measurement, e.g. grams, and the bands give the points: `points` at most. */
export interface BandsItem extends ItemBase {
  type: 'bands';
  points: number;
  unit: string;
  bands: Band[];
  /**
   * Rule ID of another measurement in the same task, which also gives the unit. The bands then go by
   * the difference between the two, e.g. between what the rover weighed and what the judges did.
   */
  compareWith: string | null;
}

/** The judge enters a percentage, taken off the points of the scored items. `points` is the most. */
export interface PercentItem extends ItemBase {
  type: 'percent';
  points: number;
}

/**
 * For a measurement on this side of `limit`: `start`, plus `step` for every `per` that it is away from
 * the limit. `full` drops a part of a step, `started` counts it as a whole one, `rounded` rounds the
 * points, and `exact` keeps fractions. Without a step, `start` is all there is.
 */
export interface FormulaLine {
  op: '<' | '<=' | '>' | '>=';
  limit: number;
  start: number;
  step: number;
  per: number;
  count: 'full' | 'started' | 'rounded' | 'exact';
}

/** The judge enters a measurement, e.g. kilograms, and the line that fits gives the points. */
export interface FormulaItem extends ItemBase {
  type: 'formula';
  /** The most points; the line may give more. */
  points: number;
  /** The fewest points, 0 or negative. */
  minPoints: number;
  unit: string;
  formula: FormulaLine[];
}

export type CompetitionItem =
  | PerUnitItem
  | YesNoItem
  | PenaltyItem
  | ManualItem
  | BandsItem
  | FormulaItem
  | PercentItem;
export type ItemType = CompetitionItem['type'];

/** `percent` is taken off the task's net points when the run took longer than `afterSeconds`. */
export interface TimeDeduction {
  afterSeconds: number;
  percent: number;
}

export interface CompetitionTask {
  id: string;
  name: string;
  timeDeductions: TimeDeduction[];
  items: CompetitionItem[];
  /** Remote qualification stage (Preliminary Report, Video, Final Report; FR-011). */
  qualification?: boolean;
}

export interface CompetitionJudge {
  /** Lowercase; matched against the signed-in judge's email. */
  email: string;
  name: string;
}

export interface CompetitionRun {
  /**
   * An import derives it from the date, start, task and team. It then stays, also when the run is
   * moved, because scores will refer to it; a run added in the app gets a random one.
   */
  id: string;
  /** Venue date, `YYYY-MM-DD`. */
  date: string;
  startsAt: Date;
  endsAt: Date;
  task: { id: string; name: string; qualification?: boolean };
  team: CompetitionTeam;
  judges: CompetitionJudge[];
}

export interface Competition {
  teams: CompetitionTeam[];
  tasks: CompetitionTask[];
  runs: CompetitionRun[];
}

export type CellValue = string | number | boolean | null;
/** Sheet name to rows; index 0 is Excel's row 1. */
export type WorkbookSheets = Record<string, CellValue[][]>;

export interface ImportProblem {
  sheet: string;
  /** Excel row number, or null when the problem is about the whole sheet. */
  row: number | null;
  message: string;
  /** Key of the template column the problem is about, when it is about one. */
  column?: string;
}

export type ParseResult =
  | { ok: true; competition: Competition }
  | { ok: false; problems: ImportProblem[] };

export type ColumnFormat = 'text' | 'number' | 'date' | 'time';

export interface TemplateColumn {
  header: string;
  required: boolean;
  format: ColumnFormat;
  help: string;
  example: string;
  options?: readonly string[];
}

/** What the head judge writes in the Items sheet's Type column. */
export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  perUnit: 'per unit',
  yesNo: 'yes/no',
  penalty: 'penalty',
  manual: 'manual',
  bands: 'bands',
  formula: 'formula',
  percent: 'percent off',
};

/** The optional Items columns each type uses; the others must be empty. */
export const ITEM_TYPE_COLUMNS = {
  perUnit: ['maxCount', 'requires'],
  yesNo: ['requires'],
  penalty: ['maxCount', 'warnAt'],
  manual: [],
  bands: ['unit', 'bands', 'compareWith'],
  formula: ['unit', 'formula', 'minPoints'],
  percent: [],
} as const satisfies Record<ItemType, readonly OptionalItemColumn[]>;
export const OPTIONAL_ITEM_COLUMNS = [
  'maxCount',
  'requires',
  'warnAt',
  'unit',
  'bands',
  'compareWith',
  'formula',
  'minPoints',
] as const;
export type OptionalItemColumn = (typeof OPTIONAL_ITEM_COLUMNS)[number];

/** The type behind what is written in the Type column, or null. */
export function itemTypeOf(label: string): ItemType | null {
  const wanted = label.trim().toLowerCase();
  const types = Object.keys(ITEM_TYPE_LABELS) as ItemType[];
  return types.find((type) => ITEM_TYPE_LABELS[type] === wanted) ?? null;
}

function column(
  header: string,
  required: boolean,
  format: ColumnFormat,
  example: string,
  help: string,
  options?: readonly string[],
): TemplateColumn {
  return { header, required, format, example, help, ...(options ? { options } : {}) };
}

const ID_HELP = 'letters, digits, - or _';

/** The template: the parser reads these sheets and the download is generated from them. */
export const TEMPLATE = {
  teams: {
    name: 'Teams',
    columns: {
      id: column('Team ID', true, 'text', 'T01', `Unique; ${ID_HELP}.`),
      name: column('Team name', true, 'text', 'Rover Team Alpha', 'Shown to judges.'),
      origin: column('Origin', true, 'text', 'Poland, Wrocław', 'Country, city or university.'),
    },
  },
  tasks: {
    name: 'Tasks',
    columns: {
      id: column('Task ID', true, 'text', 'probing', `Unique; ${ID_HELP}.`),
      name: column('Task name', true, 'text', 'Probing', 'Shown to judges.'),
      timeDeductions: column(
        'Time deductions',
        false,
        'text',
        '7:30 -10%; 12:30 -20%',
        'Percent taken off once a run is longer than MM:SS. Separate steps with a semicolon.',
      ),
      qualification: column(
        'Qualification',
        false,
        'text',
        'yes',
        'Write yes for a qualification stage (Preliminary Report, Video, Final Report), where two checkers are averaged.',
        ['yes'],
      ),
    },
  },
  items: {
    name: 'Items',
    columns: {
      taskId: column('Task ID', true, 'text', 'probing', 'A Task ID from the Tasks sheet.'),
      ruleId: column('Rule ID', true, 'text', 'O/PRB-010', 'Unique within the task.'),
      title: column('Title', true, 'text', 'Find probes', 'Short name, always visible.'),
      description: column('Description', true, 'text', '40 pts per probe…', 'Full rule text.'),
      type: column(
        'Type',
        true,
        'text',
        'per unit',
        'per unit: points × count. yes/no: all or nothing. penalty: minus points each time. manual: the judge enters the points. bands: points by a measurement. formula: points for each step of a measurement. percent off: the judge enters a percentage, taken off the points of the scored rules.',
        Object.values(ITEM_TYPE_LABELS),
      ),
      points: column(
        'Points',
        true,
        'number',
        '40',
        'Points per unit, for a yes, or per occurrence; for manual, bands and formula, the most that can be given. Negative for a penalty. For percent off, the most percent, e.g. -100.',
      ),
      maxCount: column(
        'Max count',
        false,
        'number',
        '3',
        'Required for per unit. Optional for penalty; leave empty for no limit.',
      ),
      requires: column(
        'Requires',
        false,
        'text',
        'O/PRB-020',
        'Only for per unit and yes/no: counts only when this rule in the same task has its maximum.',
      ),
      warnAt: column(
        'Warn at count',
        false,
        'number',
        '3',
        'Only for penalty: warn the judge from this occurrence, e.g. possible disqualification.',
      ),
      unit: column(
        'Unit',
        false,
        'text',
        'g',
        'Only for bands and formula: what the judge measures in. Not needed with Compare with.',
      ),
      bands: column(
        'Bands',
        false,
        'text',
        '>0: 5; >25: 10; >=50: 15',
        'Only for bands: the points above a limit (>) or from it on (>=), separated with semicolons. With Compare with, below a difference: <1: 10; <10: 6.',
      ),
      compareWith: column(
        'Compare with',
        false,
        'text',
        'O/SCI-210',
        'Only for bands: go by the difference from this measurement, a bands rule in the same task.',
      ),
      formula: column(
        'Formula',
        false,
        'text',
        '<=75: 15 +1 per full 1; >75: 0 -1 per started 0.5',
        'Only for formula: the points at a limit, and what each step away from it adds or takes off. full: only whole steps count. started: a part of a step counts too. At the end instead, rounded: whole points, or exact: with fractions. A measurement of 0 gives 0 points, unless a line starts with >=0, e.g. >=0: 30 -6 per 1 rounded.',
      ),
      minPoints: column(
        'Lowest points',
        false,
        'number',
        '-50',
        'Required for formula: the fewest points it can give, 0 or negative.',
      ),
    },
  },
  schedule: {
    name: 'Schedule',
    columns: {
      date: column('Date', true, 'date', '2027-09-10', 'YYYY-MM-DD.'),
      start: column('Start', true, 'time', '09:00', `HH:MM, venue time (${VENUE_TIME_ZONE}).`),
      end: column('End', true, 'time', '09:30', 'HH:MM, on the same day.'),
      taskId: column('Task ID', true, 'text', 'probing', 'A Task ID from the Tasks sheet.'),
      teamId: column('Team ID', true, 'text', 'T01', 'A Team ID from the Teams sheet.'),
      judge1Email: column('Judge 1 email', true, 'text', 'jo@example.com', 'Their sign-in email.'),
      judge1Name: column('Judge 1 name', true, 'text', 'Jo Judge', 'Shown to the other judge.'),
      judge2Email: column('Judge 2 email', false, 'text', 'tom@example.com', 'Sign-in email.'),
      judge2Name: column('Judge 2 name', false, 'text', 'Tom Judge', 'Needed with the email.'),
      judge3Email: column(
        'Judge 3 email',
        false,
        'text',
        '',
        'Third checker email for a flagged qualification stage.',
      ),
      judge3Name: column('Judge 3 name', false, 'text', '', 'Needed with the email.'),
    },
  },
} as const;

/** Columns that files made from an earlier template don't have. Without them such a file is complete. */
const ADDED_LATER: readonly TemplateColumn[] = [
  TEMPLATE.tasks.columns.qualification,
  TEMPLATE.items.columns.unit,
  TEMPLATE.items.columns.bands,
  TEMPLATE.items.columns.compareWith,
  TEMPLATE.items.columns.formula,
  TEMPLATE.items.columns.minPoints,
  TEMPLATE.schedule.columns.judge3Email,
  TEMPLATE.schedule.columns.judge3Name,
];

/** Keeps one import inside a single Firestore transaction. */
export const MAX_DOCUMENTS = 490;
/** Keeps one task, with its items, inside a single Firestore document. */
export const MAX_ITEMS_PER_TASK = 100;
const MAX_TEXT = 300;
const MAX_DESCRIPTION = 5_000;

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
/** "1,000" typed as text: one thousand in English, exactly one in Polish. */
const THOUSANDS = /^[-−]?[1-9]\d{0,2}(,\d{3})+$/;
/** A number as people type it: decimal comma or point, any minus sign. */
const toNumber = (text: string): number => Number(text.replace(',', '.').replace('−', '-'));
/** The parts of a cell separated with semicolons. */
/** Separated by a semicolon or a line break. */
const cellParts = (text: string): string[] =>
  text
    .split(/[;\n]/)
    .map((part) => part.trim())
    .filter((part) => part !== '');
const EMAIL = /^[^\s@]+@[^\s@]+$/;
const EXCEL_ERROR = /^#(REF!|N\/A|NAME\?|VALUE!|DIV\/0!|NUM!|NULL!)$/;

export type SheetKey = keyof typeof TEMPLATE;

class Problems {
  readonly list: ImportProblem[] = [];

  add(sheet: SheetKey, row: number | null, message: string, column?: string): void {
    this.list.push({ sheet: TEMPLATE[sheet].name, row, message, ...(column ? { column } : {}) });
  }
}

/** One data row: reads cells by column key and reports what is wrong with them. */
class Row<K extends string> {
  private readonly problems: Problems;
  private readonly sheet: SheetKey;
  private readonly cells: Record<K, CellValue>;
  private readonly columns: Record<K, TemplateColumn>;
  readonly number: number;
  valid = true;

  constructor(
    problems: Problems,
    sheet: SheetKey,
    number: number,
    cells: Record<K, CellValue>,
    columns: Record<K, TemplateColumn>,
  ) {
    this.problems = problems;
    this.sheet = sheet;
    this.number = number;
    this.cells = cells;
    this.columns = columns;
  }

  fail(message: string, column?: K): null {
    this.valid = false;
    this.problems.add(this.sheet, this.number, message, column);
    return null;
  }

  raw(key: K): CellValue {
    return this.cells[key];
  }

  /** Trimmed text; '' when empty. A missing required cell is reported once, here. */
  text(key: K, max = MAX_TEXT): string {
    const { header, required } = this.columns[key];
    const value = cellText(this.cells[key]);
    if (value === '') {
      if (required) {
        this.fail(`${header} is empty`, key);
      }
      return '';
    }
    if (EXCEL_ERROR.test(value)) {
      this.fail(`${header} has an Excel error (${value})`, key);
      return '';
    }
    if (value.length > max) {
      this.fail(`${header} is longer than ${max} characters`, key);
      return '';
    }
    return value;
  }

  id(key: K): string {
    const value = this.text(key);
    if (value !== '' && !ID.test(value)) {
      this.fail(`${this.columns[key].header} "${value}" may only use ${ID_HELP} (at most 40)`, key);
      return '';
    }
    return value;
  }

  numeric(key: K): number | null {
    const text = this.text(key);
    if (text === '') {
      return null;
    }
    if (THOUSANDS.test(text)) {
      return this.fail(
        `${this.columns[key].header} "${text}" is unclear; write it without a thousands separator`,
        key,
      );
    }
    const value = toNumber(text);
    return Number.isFinite(value)
      ? value
      : this.fail(`${this.columns[key].header} "${text}" is not a number`, key);
  }

  /** A whole number of at least 1, or null when empty or invalid. */
  count(key: K): number | null {
    const value = this.numeric(key);
    if (value !== null && (!Number.isInteger(value) || value < 1)) {
      return this.fail(`${this.columns[key].header} must be a whole number of at least 1`, key);
    }
    return value;
  }

  /** Reports a filled-in cell that has no meaning for this row. */
  unused(keys: K[], reason: string): void {
    for (const key of keys) {
      if (cellText(this.cells[key]) !== '') {
        this.fail(`${this.columns[key].header} must be empty for ${reason}`, key);
      }
    }
  }
}

function cellText(value: CellValue): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** Finds the template's columns by header (any order), and returns the non-empty rows below. */
function readSheet<S extends SheetKey>(
  sheets: WorkbookSheets,
  key: S,
  problems: Problems,
): Row<keyof (typeof TEMPLATE)[S]['columns'] & string>[] {
  type K = keyof (typeof TEMPLATE)[S]['columns'] & string;
  const { name } = TEMPLATE[key];
  const columns = TEMPLATE[key].columns as unknown as Record<K, TemplateColumn>;
  const normalise = (value: string) => value.trim().toLowerCase();
  const sheetName = Object.keys(sheets).find((s) => normalise(s) === normalise(name));
  if (sheetName === undefined) {
    problems.add(key, null, 'The sheet is missing');
    return [];
  }

  const [headerRow = [], ...dataRows] = sheets[sheetName];
  const position = new Map<string, number>();
  let headersOk = true;
  headerRow.forEach((cell, index) => {
    const header = cellText(cell);
    if (header === '') {
      return;
    }
    const known = Object.values<TemplateColumn>(columns).some(
      (c) => normalise(c.header) === normalise(header),
    );
    if (!known || position.has(normalise(header))) {
      headersOk = false;
      problems.add(
        key,
        1,
        known ? `Column "${header}" appears twice` : `Column "${header}" is not in the template`,
      );
      return;
    }
    position.set(normalise(header), index);
  });
  for (const column of Object.values<TemplateColumn>(columns)) {
    if (!position.has(normalise(column.header)) && !ADDED_LATER.includes(column)) {
      headersOk = false;
      problems.add(key, 1, `Column "${column.header}" is missing`);
    }
  }
  if (!headersOk) {
    return [];
  }

  const keys = Object.keys(columns) as K[];
  return dataRows.flatMap((cells, index) => {
    const values = Object.fromEntries(
      keys.map((k) => [k, cells[position.get(normalise(columns[k].header))!] ?? null]),
    ) as Record<K, CellValue>;
    // Rows that are only formatted, or emptied by the user, are not data.
    return keys.every((k) => cellText(values[k]) === '')
      ? []
      : [new Row(problems, key, index + 2, values, columns)];
  });
}

/**
 * Checks the whole workbook and returns the competition, or every problem found, so the head judge
 * can fix the file in one go. `runIds[i]` is the id a stored run in data row `i` of the Schedule sheet
 * keeps; without it the id is derived.
 */
export function parseCompetition(
  sheets: WorkbookSheets,
  runIds: readonly string[] = [],
): ParseResult {
  const problems = new Problems();

  const teams = new Map<string, CompetitionTeam>();
  const teamIds = new Set<string>();
  for (const row of readSheet(sheets, 'teams', problems)) {
    const id = row.id('id');
    const team = { id, name: row.text('name'), origin: row.text('origin') };
    if (id && !addUnique(teamIds, id)) {
      row.fail(`Team ID "${id}" is used twice`, 'id');
    }
    // Kept even with another problem in the row, so the runs that use it aren't reported too.
    if (id) {
      teams.set(id, team);
    }
  }

  const tasks = new Map<string, CompetitionTask>();
  const taskIds = new Set<string>();
  const taskRows = new Map<string, number>();
  for (const row of readSheet(sheets, 'tasks', problems)) {
    const id = row.id('id');
    const name = row.text('name');
    const timeDeductions = parseTimeDeductions(row.text('timeDeductions'), (m) =>
      row.fail(m, 'timeDeductions'),
    );
    const qualRaw = row.text('qualification').toLowerCase();
    if (qualRaw !== '' && qualRaw !== 'yes') {
      row.fail('Qualification must be "yes" or empty', 'qualification');
    }
    const qualification = qualRaw === 'yes';
    if (id && !addUnique(taskIds, id)) {
      row.fail(`Task ID "${id}" is used twice`, 'id');
      continue;
    }
    if (id) {
      tasks.set(id, {
        id,
        name,
        timeDeductions,
        items: [],
        ...(qualification ? { qualification: true } : {}),
      });
      taskRows.set(id, row.number);
    }
  }

  readItems(readSheet(sheets, 'items', problems), tasks, taskRows, problems);
  const runs = readRuns(readSheet(sheets, 'schedule', problems), teams, tasks, runIds);

  if (problems.list.length === 0) {
    if (teams.size === 0) {
      problems.add('teams', null, 'Add at least one team');
    }
    if (tasks.size === 0) {
      problems.add('tasks', null, 'Add at least one task');
    }
    const documents = teams.size + tasks.size + runs.length;
    if (documents > MAX_DOCUMENTS) {
      problems.add(
        'schedule',
        null,
        `Teams, tasks and runs together must not exceed ${MAX_DOCUMENTS}; this file has ${documents}`,
      );
    }
  }
  if (problems.list.length > 0) {
    return { ok: false, problems: problems.list };
  }
  runs.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
  return {
    ok: true,
    competition: { teams: [...teams.values()], tasks: [...tasks.values()], runs },
  };
}

type RowOf<S extends SheetKey> = Row<keyof (typeof TEMPLATE)[S]['columns'] & string>;

function readItems(
  rows: RowOf<'items'>[],
  tasks: Map<string, CompetitionTask>,
  taskRows: Map<string, number>,
  problems: Problems,
): void {
  const seen = new Set<string>();
  const tasksWithRows = new Set<string>();
  /** Rules whose row has a problem of its own, so the rows that need them aren't reported too. */
  const unreadable = new Set<string>();
  const requirements: { row: RowOf<'items'>; task: CompetitionTask; ruleId: string }[] = [];
  const comparisons: { row: RowOf<'items'>; task: CompetitionTask; item: BandsItem }[] = [];

  for (const row of rows) {
    const taskId = row.text('taskId');
    const task = tasks.get(taskId);
    if (taskId && !task) {
      row.fail(`Task ID "${taskId}" is not in the Tasks sheet`, 'taskId');
    }
    tasksWithRows.add(taskId);
    const ruleId = row.text('ruleId');
    if (task && ruleId && !addUnique(seen, `${taskId}\n${ruleId}`)) {
      row.fail(`Rule ID "${ruleId}" is used twice in task "${taskId}"`, 'ruleId');
    }
    const item = readItem(row, ruleId);
    if (!item || !task) {
      unreadable.add(`${taskId}\n${ruleId}`);
      continue;
    }
    task.items.push(item);
    if ('requires' in item && item.requires) {
      requirements.push({ row, task, ruleId: item.requires });
    }
    if (item.type === 'bands' && item.compareWith) {
      comparisons.push({ row, task, item });
    }
    if (item.type === 'percent' && task.items.some((i) => i !== item && i.type === 'percent')) {
      row.fail(`Task "${taskId}" already has a rule of type "percent off"`, 'type');
    }
  }

  for (const { row, task, ruleId } of requirements) {
    const required = task.items.find((item) => item.ruleId === ruleId);
    const self = cellText(row.raw('ruleId'));
    if (!required && unreadable.has(`${task.id}\n${ruleId}`)) {
      continue;
    }
    if (self === ruleId || !required || required.points < 0) {
      row.fail(`Requires "${ruleId}" must be another scored rule in task "${task.id}"`, 'requires');
    } else if (required.type === 'formula') {
      row.fail(
        `Requires "${ruleId}" can't be a formula rule: it hardly ever has exactly its maximum`,
        'requires',
      );
    } else if (requiresItself(self, task)) {
      row.fail(
        `Requires "${ruleId}" leads back to "${self}", so neither could be scored`,
        'requires',
      );
    }
  }
  for (const { row, task, item } of comparisons) {
    const ruleId = item.compareWith!;
    const other = task.items.find((i) => i.ruleId === ruleId);
    if (other?.type === 'bands' && !other.compareWith) {
      if (item.unit && item.unit !== other.unit) {
        row.fail(`Unit must be ${other.unit}, like "${ruleId}", or empty`, 'unit');
      }
      item.unit = other.unit;
    } else if (!unreadable.has(`${task.id}\n${ruleId}`)) {
      row.fail(
        `Compare with "${ruleId}" must be a bands rule in task "${task.id}" that isn't compared itself`,
        'compareWith',
      );
    }
  }
  for (const task of tasks.values()) {
    if (!tasksWithRows.has(task.id)) {
      problems.add('tasks', taskRows.get(task.id) ?? null, `Task "${task.id}" has no items`);
    }
    if (task.items.length > MAX_ITEMS_PER_TASK) {
      problems.add('items', null, `Task "${task.id}" has more than ${MAX_ITEMS_PER_TASK} items`);
    }
  }
}

/** Follows the chain of required rules from one rule and says whether it comes back to it. */
function requiresItself(ruleId: string, task: CompetitionTask): boolean {
  const next = (id: string): string | null => {
    const item = task.items.find((i) => i.ruleId === id);
    return item && 'requires' in item ? item.requires : null;
  };
  const visited = new Set<string>();
  for (let id = next(ruleId); id && !visited.has(id); id = next(id)) {
    if (id === ruleId) {
      return true;
    }
    visited.add(id);
  }
  return false;
}

function readItem(row: RowOf<'items'>, ruleId: string): CompetitionItem | null {
  const base = {
    ruleId,
    title: row.text('title'),
    description: row.text('description', MAX_DESCRIPTION),
  };
  const label = row.text('type').toLowerCase();
  const points = row.numeric('points');
  if (label === '') {
    return null;
  }
  const type = itemTypeOf(label);
  if (!type) {
    return row.fail(
      `Type "${label}" must be ${Object.values(ITEM_TYPE_LABELS).join(', ')}`,
      'type',
    );
  }
  if (points === 0) {
    row.fail('Points must not be 0', 'points');
  } else if (points !== null && type === 'penalty' && points > 0) {
    row.fail('Points must be negative for a penalty', 'points');
  } else if (points !== null && type === 'percent' && (points > 0 || points < -100)) {
    row.fail('Points must be from -100 to -1 for percent off: the most percent', 'points');
  } else if (
    points !== null &&
    ['perUnit', 'yesNo', 'bands', 'formula'].includes(type) &&
    points < 0
  ) {
    row.fail(`Points must be positive for ${ITEM_TYPE_LABELS[type]}`, 'points');
  }

  const used: readonly OptionalItemColumn[] = ITEM_TYPE_COLUMNS[type];
  row.unused(
    OPTIONAL_ITEM_COLUMNS.filter((key) => !used.includes(key)),
    `type "${ITEM_TYPE_LABELS[type]}"`,
  );
  let item: CompetitionItem;
  switch (type) {
    case 'perUnit': {
      const maxCount = row.count('maxCount');
      if (cellText(row.raw('maxCount')) === '') {
        row.fail('Max count is needed for type "per unit"', 'maxCount');
      }
      const requires = row.text('requires') || null;
      item = { ...base, type, points: points ?? 0, maxCount: maxCount ?? 0, requires };
      break;
    }
    case 'yesNo':
      item = { ...base, type, points: points ?? 0, requires: row.text('requires') || null };
      break;
    case 'penalty':
      item = {
        ...base,
        type,
        points: points ?? 0,
        maxCount: row.count('maxCount'),
        warnAt: row.count('warnAt'),
      };
      break;
    case 'manual':
    case 'percent':
      item = { ...base, type, points: points ?? 0 };
      break;
    case 'bands': {
      const unit = row.text('unit');
      const compareWith = row.text('compareWith') || null;
      if (cellText(row.raw('unit')) === '' && !compareWith) {
        row.fail('Unit is needed for type "bands"', 'unit');
      }
      const bands = readBands(row, compareWith !== null);
      const best = Math.max(...bands.map((band) => band.points));
      if (bands.length > 0 && points !== null && points > 0 && points !== best) {
        row.fail(`Points must be ${best}, the most that the bands give`, 'points');
      }
      item = { ...base, type, points: points ?? 0, unit, bands, compareWith };
      break;
    }
    case 'formula': {
      const unit = row.text('unit');
      if (cellText(row.raw('unit')) === '') {
        row.fail('Unit is needed for type "formula"', 'unit');
      }
      const minPoints = row.numeric('minPoints');
      if (cellText(row.raw('minPoints')) === '') {
        row.fail('Lowest points is needed for type "formula"; it may be 0', 'minPoints');
      } else if (minPoints !== null && minPoints > 0) {
        row.fail('Lowest points must be 0 or negative', 'minPoints');
      }
      const formula = readFormula(row);
      if (row.valid) {
        checkFormula(row, formula, minPoints!, points!);
      }
      item = { ...base, type, points: points ?? 0, minPoints: minPoints ?? 0, unit, formula };
      break;
    }
  }
  return item;
}

const NUMBER = '\\d+(?:[.,]\\d+)?';
const BAND = new RegExp(`^(>=|≥|>|<)\\s*(${NUMBER})\\s*:\\s*(${NUMBER})$`);

/** The parts of a cell, each read into a value or a message. Empty after a problem. */
function readParts<T extends object>(
  row: RowOf<'items'>,
  column: 'bands' | 'formula',
  missing: string,
  read: (part: string, previous: T | undefined) => T | string,
): T[] {
  const text = row.text(column, MAX_DESCRIPTION);
  const values: T[] = [];
  for (const part of cellParts(text)) {
    const value = read(part, values[values.length - 1]);
    if (typeof value === 'string') {
      row.fail(value, column);
      return [];
    }
    values.push(value);
  }
  const reported = text === '' && cellText(row.raw(column)) !== '';
  if (values.length === 0 && !reported) {
    row.fail(missing, column);
  }
  return values;
}

/** ">0: 5; >25: 10", or "<1: 10; <10: 6" for a difference. */
function readBands(row: RowOf<'items'>, compared: boolean): Band[] {
  const example = compared ? '<10: 6' : '>25: 10';
  return readParts<Band>(row, 'bands', 'Bands are needed for type "bands"', (part, previous) => {
    const match = BAND.exec(part);
    if (!match) {
      return `Bands "${part}" must look like ${example}`;
    }
    if (THOUSANDS.test(match[2]) || THOUSANDS.test(match[3])) {
      return `Bands "${part}" is unclear; write it without a thousands separator`;
    }
    const [limit, points] = [match[2], match[3]].map(toNumber);
    const op = match[1].replace('≥', '>=') as Band['op'];
    if ((op === '<') !== compared) {
      return compared
        ? `Bands "${part}" must start with <, because a smaller difference is better`
        : `Bands "${part}" must start with > or >=; < is only for Compare with`;
    }
    const better = previous && (compared ? points < previous.points : points > previous.points);
    if (points === 0 || (previous && (limit <= previous.limit || !better))) {
      return compared
        ? 'Bands must go up in the limit and down in points, to more than 0'
        : 'Bands must go up, in both the limit and points, from more than 0';
    }
    return { op, limit, points };
  });
}

/** The bands as they are written in the template. */
export function formatBands(bands: readonly Band[]): string {
  return bands.map(({ op, limit, points }) => `${op}${limit}: ${points}`).join('; ');
}

const FORMULA_LINE = new RegExp(
  `^(<=|≤|>=|≥|<|>)\\s*(${NUMBER})\\s*:\\s*([-−]?${NUMBER})` +
    `(?:\\s*([-−+])\\s*(${NUMBER})\\s+per\\s+(?:(full|started)\\s+(${NUMBER})|(${NUMBER})\\s+(rounded|exact)))?$`,
  'i',
);

/** "<=75: 15 +1 per full 1; >75: 0 -1 per started 0.5". */
function readFormula(row: RowOf<'items'>): FormulaLine[] {
  const missing = 'Formula is needed for type "formula"';
  return readParts<FormulaLine>(row, 'formula', missing, (part) => {
    const match = FORMULA_LINE.exec(part);
    if (!match) {
      return `Formula "${part}" must look like >75: 0 -1 per started 0.5`;
    }
    const [, op, limit, start, sign, step = '0', word, wholePer, plainPer, ending] = match;
    const per = wholePer ?? plainPer ?? '1';
    if ([limit, start, step, per].some((number) => THOUSANDS.test(number))) {
      return `Formula "${part}" is unclear; write it without a thousands separator`;
    }
    if (sign && (toNumber(step) === 0 || toNumber(per) === 0)) {
      return `Formula "${part}" has a step of 0`;
    }
    if (toNumber(limit) === 0 && /[<≤]/.test(op)) {
      return `Formula "${part}" is never used; for a measurement of 0, start a line with >=0`;
    }
    return {
      op: op.replace('≤', '<=').replace('≥', '>=') as FormulaLine['op'],
      limit: toNumber(limit),
      start: toNumber(start),
      step: sign && sign !== '+' ? -toNumber(step) : toNumber(step),
      per: toNumber(per),
      count: (word ?? ending ?? 'exact').toLowerCase() as FormulaLine['count'],
    };
  });
}

/**
 * Refuses what is most likely a typing error, because it would show up only as wrong points. Exactly one
 * line must fit each measurement, so a formula has one line, or two that meet at one limit.
 */
function checkFormula(
  row: RowOf<'items'>,
  formula: readonly FormulaLine[],
  minPoints: number,
  points: number,
): void {
  const near = 1e-6;
  const limits = formula.map(({ limit }) => limit).filter((limit) => limit > 0);
  // Between two limits every line goes one way, so these show all there is to see.
  const probes = [near, 1e9, ...limits.flatMap((limit) => [limit - near, limit, limit + near])];
  const fits = probes.map((value) => formula.filter((line) => fitsLimit(line, value)).length);
  // Rounded, because a probe is only near the end of its line.
  const given = (value: number) => Number(formulaPoints(formula, value).toFixed(3));
  // What a line gives where it begins: with "started", past a limit it doesn't include, a step less.
  const outside = formula.find(({ op, limit }) => {
    const first = op === '>' ? limit + near : op === '<' ? limit - near : limit;
    return given(first) < minPoints || given(first) > points;
  });
  const reached = [formulaPoints(formula, 0), ...probes.map(given)];
  // An item with nothing measured gives 0, so the fewest is never more.
  const [most, fewest] = [Math.max(...reached), Math.min(0, ...reached)];
  if (fits.includes(0)) {
    row.fail('Formula leaves out some measurements, e.g. exactly at a limit', 'formula');
  } else if (fits.some((count) => count > 1)) {
    row.fail('Formula has two lines for the same measurement', 'formula');
  } else if (outside) {
    const line = formatFormula([outside]);
    row.fail(`Formula "${line}" must start from ${minPoints} to ${points} points`, 'formula');
  } else if (most < points) {
    row.fail(`Points must be ${most}, the most that the formula gives`, 'points');
  } else if (fewest > minPoints) {
    row.fail(`Lowest points must be ${fewest}, the fewest that the formula gives`, 'minPoints');
  }
}

/** The formula as it is written in the template. */
export function formatFormula(formula: readonly FormulaLine[]): string {
  return formula
    .map(({ op, limit, start, step, per, count }) => {
      const counted = count === 'full' || count === 'started';
      const every = counted ? `${count} ${per}` : `${per} ${count}`;
      const steps = ` ${step < 0 ? '-' : '+'}${Math.abs(step)} per ${every}`;
      return `${op}${limit}: ${start}${step ? steps : ''}`;
    })
    .join('; ');
}

/** Whether a measurement is on this side of the limit. */
export function fitsLimit(
  { op, limit }: Pick<FormulaLine, 'op' | 'limit'>,
  value: number,
): boolean {
  switch (op) {
    case '<':
      return value < limit;
    case '<=':
      return value <= limit;
    case '>':
      return value > limit;
    case '>=':
      return value >= limit;
  }
}

/** Whether 0 is a measurement, such as a distance, and not "nothing was measured". */
export function countsZero(formula: readonly FormulaLine[]): boolean {
  return formula.some(({ op, limit }) => op === '>=' && limit === 0);
}

/** Subtracting and adding fractions in binary leaves tails such as 2.0999999999999996. */
export function withoutTail(value: number): number {
  return Number(value.toFixed(6)) + 0;
}

/** What the formula gives for a measurement, before the item's limits; 0 when nothing was measured. */
export function formulaPoints(formula: readonly FormulaLine[], value: number): number {
  const line = formula.find((candidate) => fitsLimit(candidate, value));
  if (!line || (value === 0 && !countsZero(formula))) {
    return 0;
  }
  const { limit, start, step, per, count } = line;
  const away = withoutTail(Math.abs(value - limit));
  const steps = withoutTail(away / per);
  const exact = withoutTail(start + (step * away) / per);
  switch (count) {
    case 'full':
      return withoutTail(start + step * Math.floor(steps));
    case 'started':
      return withoutTail(start + step * Math.ceil(steps));
    case 'rounded':
      // As in Excel, half a point goes away from zero.
      return Math.sign(exact) * Math.round(Math.abs(exact)) + 0;
    case 'exact':
      return exact;
  }
}

function readRuns(
  rows: RowOf<'schedule'>[],
  teams: Map<string, CompetitionTeam>,
  tasks: Map<string, CompetitionTask>,
  runIds: readonly string[],
): CompetitionRun[] {
  const runs: CompetitionRun[] = [];
  const seen = new Set<string>();
  const judgeNames = new Map<string, string>();

  for (const row of rows) {
    const date = readCell(row, 'date', parseDateCell, 'must be a date like 2027-09-10');
    const start = readCell(row, 'start', parseTimeCell, 'must be a time like 09:00');
    const end = readCell(row, 'end', parseTimeCell, 'must be a time like 09:30');
    if (start && end && end <= start) {
      row.fail('End must be after Start, on the same day', 'end');
    }
    const taskId = row.text('taskId');
    const task = tasks.get(taskId);
    if (taskId && !task) {
      row.fail(`Task ID "${taskId}" is not in the Tasks sheet`, 'taskId');
    }
    const teamId = row.text('teamId');
    const team = teams.get(teamId);
    if (teamId && !team) {
      row.fail(`Team ID "${teamId}" is not in the Teams sheet`, 'teamId');
    }
    const judges = readJudges(row, judgeNames);

    if (!row.valid || !date || !start || !end || !task || !team) {
      continue;
    }
    // "~" can't be in an id, so two different runs never get the same one.
    const id = `${date}-${start.replace(':', '')}~${task.id}~${team.id}`;
    if (!addUnique(seen, id)) {
      row.fail(`Team "${teamId}" already has this task at this time`, 'start');
      continue;
    }
    runs.push({
      // Data row 0 is Excel's row 2.
      id: runIds[row.number - 2] ?? id,
      date,
      startsAt: venueInstant(date, start),
      endsAt: venueInstant(date, end),
      task: {
        id: task.id,
        name: task.name,
        ...(task.qualification ? { qualification: true } : {}),
      },
      team,
      judges,
    });
  }
  return runs;
}

function readCell<T>(
  row: RowOf<'schedule'>,
  key: 'date' | 'start' | 'end',
  parse: (value: CellValue) => T | null,
  expected: string,
): T | null {
  if (row.text(key) === '') {
    return null;
  }
  const { header } = TEMPLATE.schedule.columns[key];
  return parse(row.raw(key)) ?? row.fail(`${header} ${expected}`, key);
}

function readJudges(row: RowOf<'schedule'>, names: Map<string, string>): CompetitionJudge[] {
  const judges: CompetitionJudge[] = [];
  for (const n of [1, 2, 3] as const) {
    const email = row.text(`judge${n}Email`).toLowerCase();
    const name = row.text(`judge${n}Name`);
    if (n > 1 && (email === '') !== (name === '')) {
      row.fail(`Judge ${n} needs both an email and a name`, email ? `judge${n}Name` : `judge${n}Email`);
    }
    if (email === '' || name === '') {
      continue;
    }
    if (!EMAIL.test(email)) {
      row.fail(`Judge ${n} email "${email}" is not an email address`, `judge${n}Email`);
      continue;
    }
    if (judges.some((judge) => judge.email === email)) {
      row.fail(
        n === 2
          ? 'Judge 1 and Judge 2 are the same person'
          : `Judge ${n} is already assigned to this run`,
        `judge${n}Email`,
      );
      continue;
    }
    const known = names.get(email);
    if (known !== undefined && known !== name) {
      row.fail(
        `Judge ${email} is "${known}" in an earlier row and "${name}" here`,
        `judge${n}Name`,
      );
    }
    names.set(email, known ?? name);
    judges.push({ email, name });
  }
  return judges;
}

/** Adds case-insensitively, so "T01" and "t01" count as the same. False when already present. */
function addUnique(seen: Set<string>, value: string): boolean {
  const key = value.toLowerCase();
  return !seen.has(key) && !!seen.add(key);
}

/** "7:30 -10%; 12:30 -20%" as ordered steps. */
function parseTimeDeductions(text: string, fail: (message: string) => void): TimeDeduction[] {
  const steps: TimeDeduction[] = [];
  for (const part of cellParts(text)) {
    const match = /^(\d{1,3}):([0-5]\d)\s+[-−](\d{1,3}(?:\.\d+)?)\s*%$/.exec(part);
    const percent = Number(match?.[3]);
    if (!match || percent <= 0 || percent > 100) {
      fail(`Time deductions "${part}" must look like 7:30 -10%`);
      return [];
    }
    const afterSeconds = Number(match[1]) * 60 + Number(match[2]);
    const previous: TimeDeduction | undefined = steps[steps.length - 1];
    if (previous && (afterSeconds <= previous.afterSeconds || percent <= previous.percent)) {
      fail('Time deductions must go up, in both time and percent');
      return [];
    }
    steps.push({ afterSeconds, percent });
  }
  return steps;
}

const DAY_MS = 86_400_000;
/** Excel's day 0 (1899-12-30, which makes every date after February 1900 come out right). */
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** An Excel date (days since 1899-12-30) or `YYYY-MM-DD` text, as `YYYY-MM-DD`. */
function parseDateCell(value: CellValue): string | null {
  if (typeof value === 'number') {
    const date = new Date(EXCEL_EPOCH + value * DAY_MS);
    const plausible = Number.isInteger(value) && value > 40_000 && value < 80_000;
    return plausible ? date.toISOString().slice(0, 10) : null;
  }
  const text = cellText(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return null;
  }
  const date = new Date(`${text}T00:00:00Z`);
  // Rejects overflow such as 2027-02-30.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
}

/** An Excel time (fraction of a day) or `H:MM` text, as `HH:MM`. */
function parseTimeCell(value: CellValue): string | null {
  if (typeof value === 'number') {
    const minutes = Math.round(value * 1440);
    return value >= 0 && minutes < 1440
      ? `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
      : null;
  }
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(cellText(value));
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
}

/** The date (`YYYY-MM-DD`) and time (`HH:MM`) on the clocks at the venue; undoes `venueInstant`. */
export function venueWallClock(instant: Date): { date: string; time: string } {
  const wallClock = new Date(instant.getTime() + venueOffset(instant.getTime())).toISOString();
  return { date: wallClock.slice(0, 10), time: wallClock.slice(11, 16) };
}

/** The instant of a wall-clock time at the venue, whatever this device's time zone is. */
export function venueInstant(date: string, time: string): Date {
  const wallClock = Date.parse(`${date}T${time}:00Z`);
  // The offset depends on the instant, so correct once with the offset at the first guess.
  const guess = wallClock - venueOffset(wallClock);
  return new Date(wallClock - venueOffset(guess));
}

function venueOffset(instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: VENUE_TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(new Date(instant));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return (
    Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute')) - instant
  );
}

/** Each judge in the schedule once, by name. */
export function competitionJudges(competition: Competition): CompetitionJudge[] {
  const byEmail = new Map<string, CompetitionJudge>();
  competition.runs.forEach((run) => run.judges.forEach((j) => byEmail.set(j.email, j)));
  return [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name));
}
