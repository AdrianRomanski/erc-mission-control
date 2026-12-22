import type { Competition, ImportProblem } from '@erc-mission-control/data-access';

const JO = { email: 'jo.judge@example.test', name: 'Jo Judge' };
const GINA = { email: 'gina.google@example.test', name: 'Gina Google' };
const ALPHA = { id: 'T01', name: 'Rover Team Alpha', origin: 'Poland, Wrocław' };
const RULE = { ruleId: 'O/PRB-010', title: 'Find probes', description: '40 pts per probe.' };
const PROBING = {
  id: 'probing',
  name: 'Probing',
  timeDeductions: [],
  items: [{ ...RULE, type: 'perUnit' as const, points: 40, maxCount: 3, requires: null }],
};

function run(date: string, judges = [JO, GINA]) {
  const startsAt = new Date(`${date}T07:00:00Z`);
  const endsAt = new Date(`${date}T07:30:00Z`);
  return { id: date, date, startsAt, endsAt, task: PROBING, team: ALPHA, judges };
}

/** Kitchen-sink data for the competition import's preview and problem list. */
export const KS_COMPETITION: Competition = {
  teams: [ALPHA],
  tasks: [PROBING],
  runs: [run('2026-06-15'), run('2026-06-16', [JO])],
};

export const KS_COMPETITION_NO_RUNS: Competition = { ...KS_COMPETITION, runs: [] };

export const KS_PROBLEMS: ImportProblem[] = [
  { sheet: 'Tasks', row: null, message: 'The sheet is missing' },
  ...Array.from({ length: 3 }, (_, i) => ({
    sheet: 'Schedule',
    row: i + 2,
    message: 'Team ID "T99" is not in the Teams sheet',
  })),
];
