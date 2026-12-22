import { type Competition, parseCompetition } from './competition';
import { applyEdit, competitionSheets } from './competition-edit';
import { type StoredDocument, fromStored, toStoredSlot } from './stored-competition';

const timestamp = (date: Date) => ({ toDate: () => date });

const COMPETITION: Competition = {
  teams: [{ id: 'T01', name: 'Alpha', origin: 'Poland' }],
  tasks: [
    {
      id: 'b-first',
      name: 'Probing',
      timeDeductions: [{ afterSeconds: 450, percent: 10 }],
      items: [{ ruleId: 'R1', title: 'T', description: 'D', type: 'manual', points: 5 }],
    },
    {
      id: 'a-second',
      name: 'Presentation',
      timeDeductions: [],
      items: [{ ruleId: 'R1', title: 'T', description: 'D', type: 'manual', points: 5 }],
    },
  ],
  runs: [
    {
      id: 'run-1',
      date: '2027-09-11',
      // 00:15 at the venue: already the next day there.
      startsAt: new Date('2027-09-10T22:15:00Z'),
      endsAt: new Date('2027-09-10T22:45:00Z'),
      task: { id: 'b-first', name: 'Probing' },
      team: { id: 'T01', name: 'Alpha', origin: 'Poland' },
      judges: [{ email: 'jo@example.test', name: 'Jo' }],
    },
  ],
};

function stored(competition = COMPETITION): Record<'teams' | 'tasks' | 'runs', StoredDocument[]> {
  const documents = <T extends { id: string }>(rows: T[]): StoredDocument[] =>
    rows.map(({ id, ...data }, order) => ({ id, data: { ...data, order } }));
  return {
    teams: documents(competition.teams),
    // In id order, as Firestore returns them.
    tasks: documents(competition.tasks).reverse(),
    runs: competition.runs.map((run) => ({
      id: run.id,
      data: { ...toStoredSlot(run, timestamp) },
    })),
  };
}

describe('stored competition', () => {
  it('reads back what the import stores, with tasks in their order', () => {
    expect(fromStored(stored())).toEqual(COMPETITION);
  });

  it('can be edited', () => {
    const { sheets, runIds } = competitionSheets(fromStored(stored()));
    expect(parseCompetition(sheets, runIds)).toEqual({ ok: true, competition: COMPETITION });
    const edit = { action: 'remove', target: 'schedule', key: 'run-1' } as const;
    expect(applyEdit(COMPETITION, edit)).toMatchObject({ ok: true, competition: { runs: [] } });
  });

  it('stores the judges flat as well, for the security rules', () => {
    expect(toStoredSlot(COMPETITION.runs[0], timestamp).judgeEmails).toEqual(['jo@example.test']);
  });

  it.each(['teams', 'tasks', 'runs'] as const)('throws on a malformed document in %s', (kind) => {
    const documents = stored();
    documents[kind] = [{ id: 'bad', data: { name: 'x', taskName: 1 } }];
    expect(() => fromStored(documents)).toThrow('"bad" is malformed');
  });
});
