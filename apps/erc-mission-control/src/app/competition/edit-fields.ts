import {
  type Competition,
  type CompetitionItem,
  type EditCells,
  type EditTarget,
  FIXED_COLUMNS,
  ITEM_TYPE_COLUMNS,
  ITEM_TYPE_LABELS,
  type ItemType,
  OPTIONAL_ITEM_COLUMNS,
  type OptionalItemColumn,
  TEMPLATE,
  type TemplateColumn,
  VENUE_TIME_ZONE,
  competitionJudges,
  itemTypeOf,
} from '@erc-mission-control/data-access';

/** The select value that opens the email and name fields for a judge who isn't in the schedule. */
export const NEW_JUDGE = '*';

export interface EditField {
  /** The cell it edits; `judge1` and `judge2` stand for an email and a name at once. */
  column: string;
  label: string;
  kind: 'text' | 'email' | 'textarea' | 'select' | 'fixed';
  /** Of a textarea. */
  rows?: number;
  required: boolean;
  help: string | null;
  options: { value: string; label: string }[];
  /** The cells whose problems are shown here. */
  covers: string[];
}

/** Labels where the template's speak of IDs that the form replaces with names. */
const LABELS: Record<string, string> = {
  'schedule.taskId': 'Task',
  'schedule.teamId': 'Team',
  'judges.email': 'Email',
  'judges.name': 'Name',
};

/** Help for a form: the template's speaks of sheets and of columns to leave empty. */
const HELP: Record<string, string> = {
  'teams.id': "Letters, digits, - or _. It can't be changed later.",
  'teams.name': 'Shown to judges.',
  'teams.origin': 'Country, city or university.',
  'tasks.name': 'Shown to judges.',
  'tasks.timeDeductions':
    'Percent taken off once a run is longer than MM:SS, for example 7:30 -10%; 12:30 -20%.',
  'tasks.qualification':
    'Qualification stages (Preliminary Report, Video, Final Report) are averaged across two checkers, with a third checker if any item differs by more than 50%.',
  'items.ruleId': "Unique within the task. It can't be changed later.",
  'items.title': 'Short name, always visible.',
  'items.description': 'Full rule text.',
  'items.requires': 'Counts only when this rule has its maximum.',
  'items.warnAt': 'Warn the judge from this occurrence.',
  'items.unit': 'What the judge measures in, for example g or cm.',
  'items.formula':
    'Points at a limit, then for each step away from it, for example <=75: 15 +1 per full 1; >75: 0 -1 per started 0.5. To round the points instead: >=0: 30 -6 per 1 rounded, or exact for fractions. A 0 counts only with a line >=0.',
  'items.minPoints': 'The fewest that the formula gives: 0 or negative.',
  'items.compareWith': 'The points then go by the difference between the two measurements.',
  'schedule.date': 'YYYY-MM-DD.',
  'schedule.start': `HH:MM, venue time (${VENUE_TIME_ZONE}).`,
  'schedule.end': 'HH:MM, on the same day.',
  'judges.email': 'The email they sign in with.',
  'judges.name': 'Shown to the other judge.',
};

const TYPE_HELP: Record<ItemType, { type: string; points: string; maxCount?: string }> = {
  perUnit: {
    type: 'Points × count.',
    points: 'For each unit.',
    maxCount: 'The most units that count.',
  },
  yesNo: { type: 'All or nothing.', points: 'For a yes.' },
  penalty: {
    type: 'Minus points each time.',
    points: 'For each occurrence, negative.',
    maxCount: 'Leave empty for no limit.',
  },
  manual: {
    type: 'The judge enters the points.',
    points: 'The most that can be given; negative for a deduction.',
  },
  bands: {
    type: 'The judge enters a measurement, and its band gives the points.',
    points: 'The most that the bands give.',
  },
  formula: {
    type: 'The judge enters a measurement, and each step of it gives or takes points.',
    points: 'The most that the formula gives.',
  },
  percent: {
    type: 'The judge enters a percentage, taken off the points of the scored items.',
    points: 'The most percent, negative, for example -100.',
  },
};

/** The fields of the form for one row, given what is filled in so far. */
export function editFields(
  target: EditTarget,
  action: 'add' | 'change',
  cells: EditCells,
  competition: Competition,
  /** Judges (1, 2) entered by email and name instead of being chosen. */
  newJudges: ReadonlySet<number> = new Set(),
): EditField[] {
  if (target === 'judges') {
    return [textField('judges', 'email', 'email', true), textField('judges', 'name', 'text', true)];
  }
  const type = itemTypeOf(cells['type'] ?? '');
  let columns: Record<string, TemplateColumn> = TEMPLATE[target].columns;
  if (target === 'items') {
    // What an item is compared with decides what its unit and bands mean, so it is asked for first.
    const { unit, bands, compareWith, formula, minPoints, ...others } = TEMPLATE.items.columns;
    columns = { ...others, compareWith, unit, bands, formula, minPoints };
  }
  return Object.entries(columns).flatMap(([column, { required }]): EditField[] => {
    const field = textField(target, column, 'text', required);
    if (target === 'items') {
      return itemField(field, type, cells, competition);
    }
    if (target === 'tasks' && column === 'qualification') {
      field.kind = 'select';
      field.options = [
        { value: '', label: 'Finals (on-site)' },
        { value: 'yes', label: 'Qualification (two checkers)' },
      ];
    }
    if (target === 'schedule' && column.startsWith('judge3')) {
      return [];
    }
    if (target === 'schedule' && column.startsWith('judge')) {
      return judgeFields(column, competition, newJudges);
    }
    if (target === 'schedule' && (column === 'taskId' || column === 'teamId')) {
      const rows = column === 'taskId' ? competition.tasks : competition.teams;
      const names = rows.map(({ id, name }) => ({ value: id, label: name }));
      names.sort((a, b) => a.label.localeCompare(b.label));
      field.kind = 'select';
      field.options = [{ value: '', label: 'Choose…' }, ...names];
    }
    if (action === 'change' && FIXED_COLUMNS[target].includes(column)) {
      field.kind = 'fixed';
      field.help = null;
    }
    return [field];
  });

  function itemField(
    field: EditField,
    itemType: ItemType | null,
    values: EditCells,
    { tasks }: Competition,
  ): EditField[] {
    const { column } = field;
    const used: readonly OptionalItemColumn[] = itemType ? ITEM_TYPE_COLUMNS[itemType] : [];
    const optional = OPTIONAL_ITEM_COLUMNS.find((c) => c === column);
    // The task is in the form's heading, and other types' columns would have to stay empty.
    if (column === 'taskId' || (optional && !used.includes(optional))) {
      return [];
    }
    const help = itemType ? TYPE_HELP[itemType] : null;
    /** The task's other rules; what is chosen already stays, even if it no longer fits. */
    const ruleSelect = (fits: (item: CompetitionItem) => boolean): EditField[] => {
      const items = tasks.find(({ id }) => id === values['taskId'])?.items ?? [];
      const options = items
        .filter(
          (item) =>
            item.ruleId === values[column] || (item.ruleId !== values['ruleId'] && fits(item)),
        )
        .map(({ ruleId, title }) => ({ value: ruleId, label: `${ruleId} ${title}` }));
      return [{ ...field, kind: 'select', options: [{ value: '', label: 'Nothing' }, ...options] }];
    };
    switch (column) {
      case 'ruleId':
        return [action === 'change' ? { ...field, kind: 'fixed', help: null } : field];
      case 'description':
        return [{ ...field, kind: 'textarea' }];
      case 'type': {
        const labels = Object.values(ITEM_TYPE_LABELS);
        const options = labels.map((label) => ({ value: label, label }));
        if (!itemType) {
          options.unshift({ value: '', label: 'Choose…' });
        }
        return [{ ...field, kind: 'select', options, help: help?.type ?? null }];
      }
      case 'points':
        return [{ ...field, help: help?.points ?? null }];
      case 'maxCount':
        return [{ ...field, help: help?.maxCount ?? null, required: itemType === 'perUnit' }];
      case 'unit':
        // A comparison has the unit of the other item.
        return values['compareWith'] ? [] : [{ ...field, required: true }];
      case 'bands': {
        const bandsHelp = values['compareWith']
          ? 'Points below each difference, for example <1: 10; <10: 6.'
          : 'Points above a limit (>) or from it on (>=), for example >0: 5; >=25: 10.';
        return [{ ...field, help: bandsHelp, required: true }];
      }
      case 'formula':
        return [{ ...field, kind: 'textarea', rows: 3, required: true }];
      case 'minPoints':
        return [{ ...field, required: true }];
      case 'compareWith':
        return ruleSelect((item) => item.type === 'bands' && !item.compareWith);
      case 'requires':
        return ruleSelect((item) => item.points > 0 && item.type !== 'formula');
      default:
        return [field];
    }
  }
}

function textField(
  target: EditTarget,
  column: string,
  kind: 'text' | 'email',
  required: boolean,
): EditField {
  const key = `${target}.${column}`;
  return {
    column,
    label: LABELS[key] ?? columnLabel(target, column),
    kind,
    required,
    help: HELP[key] ?? null,
    options: [],
    covers: [column],
  };
}

/** A column's name in the form, also for listing what someone else changed. */
export function columnLabel(target: EditTarget, column: string): string {
  if (target === 'judges') {
    return LABELS[`judges.${column}`];
  }
  const columns: Record<string, TemplateColumn> = TEMPLATE[target].columns;
  return LABELS[`${target}.${column}`] ?? columns[column].header;
}

/** One choice per judge; the email column brings it, and both text fields for someone new. */
function judgeFields(
  column: string,
  competition: Competition,
  newJudges: ReadonlySet<number>,
): EditField[] {
  const n = column.startsWith('judge1') ? 1 : 2;
  if (!column.endsWith('Email')) {
    return [];
  }
  const [email, name] = [`judge${n}Email`, `judge${n}Name`];
  const isNew = newJudges.has(n);
  const choice: EditField = {
    column: `judge${n}`,
    label: `Judge ${n}`,
    kind: 'select',
    required: n === 1,
    help: null,
    options: [
      { value: '', label: n === 1 ? 'Choose…' : 'No second judge' },
      ...competitionJudges(competition).map((judge) => ({
        value: judge.email,
        label: `${judge.name} (${judge.email})`,
      })),
      { value: NEW_JUDGE, label: 'Someone else…' },
    ],
    covers: isNew ? [] : [email, name],
  };
  return isNew
    ? [
        choice,
        { ...textField('schedule', email, 'email', true), help: HELP['judges.email'] },
        { ...textField('schedule', name, 'text', true), help: HELP['judges.name'] },
      ]
    : [choice];
}
