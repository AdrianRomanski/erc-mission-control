import { TestBed } from '@angular/core/testing';
import { parseCompetition } from '@erc-mission-control/data-access';
import { FIRESTORE } from '@erc-mission-control/data-access/firestore';
import { type DocumentReference, Timestamp, runTransaction } from 'firebase/firestore';
import { sampleRows } from '../../../../../libs/data-access/src/lib/competition.sample';
import { CompetitionGateway } from './competition-gateway';
import { buildTemplate } from './template';
import { readXlsx } from './xlsx';

// No async or spread here: the build turns them into helpers that a hoisted mock can't reach yet.
vi.mock('firebase/firestore', (original) =>
  original<typeof import('firebase/firestore')>().then((actual) =>
    Object.assign({}, actual, {
      doc: (parent: { path?: string }, ...segments: string[]) => ({
        path: [parent.path].concat(segments).filter(Boolean).join('/'),
      }),
      runTransaction: vi.fn<typeof runTransaction>(),
    }),
  ),
);

/** The transaction against the real rules is covered by the rules tests and the e2e. */
describe('CompetitionGateway', () => {
  function importWith(storedName: string | null) {
    const written = new Map<string, Record<string, unknown>>();
    const transaction = {
      get: async () => ({ exists: () => storedName !== null, data: () => ({ name: storedName }) }),
      set: (ref: DocumentReference, data: Record<string, unknown>) => written.set(ref.path, data),
    };
    vi.mocked(runTransaction).mockImplementation((_, run) => run(transaction as never));
    TestBed.configureTestingModule({ providers: [{ provide: FIRESTORE, useValue: {} }] });
    const result = parseCompetition(readXlsx(buildTemplate({ ...sampleRows() })));
    if (!result.ok) {
      throw new Error('the sample must be valid');
    }
    const { competition } = result;
    const name = TestBed.inject(CompetitionGateway).importEdition({
      editionId: 'e1',
      name: 'ERC 2027',
      createdBy: 'head-1',
      competition,
    });
    return { name, written };
  }

  it('writes the edition, its content and the pointer in one transaction', async () => {
    const { name, written } = importWith(null);

    expect(await name).toBe('ERC 2027');
    expect([...written.keys()]).toEqual([
      'editions/e1',
      'editions/e1/teams/T01',
      'editions/e1/teams/T02',
      'editions/e1/tasks/probing',
      'editions/e1/tasks/presentation',
      'editions/e1/schedule/2027-09-10-0900~probing~T01',
      'editions/e1/schedule/2027-09-10-1000~probing~T02',
      'config/currentEdition',
    ]);
    expect(written.get('editions/e1')).toMatchObject({ name: 'ERC 2027', createdBy: 'head-1' });
    expect(written.get('editions/e1/tasks/presentation')).toMatchObject({ order: 1 });
    expect(written.get('editions/e1/schedule/2027-09-10-0900~probing~T01')).toMatchObject({
      startsAt: Timestamp.fromDate(new Date('2027-09-10T07:00:00Z')),
      teamId: 'T01',
      judgeEmails: ['jo.judge@example.test', 'gina.google@example.test'],
    });
    expect(written.get('config/currentEdition')).toEqual({ editionId: 'e1', name: 'ERC 2027' });
  });

  it('writes nothing when the edition is already stored, and returns its name', async () => {
    const { name, written } = importWith('ERC 2072');

    expect(await name).toBe('ERC 2072');
    expect(written.size).toBe(0);
  });
});
