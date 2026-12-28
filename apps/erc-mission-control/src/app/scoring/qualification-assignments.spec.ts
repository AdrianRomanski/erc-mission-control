import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CompetitionRun } from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { LocalScores } from './local-scores';
import { QualificationAssignments } from './qualification-assignments';
import { ScoreGateway } from './score-gateway';

describe('QualificationAssignments', () => {
  const run: CompetitionRun = {
    id: '2027-09-09-0900~preliminary-report~T01',
    date: '2027-09-09',
    startsAt: new Date('2027-09-09T07:00:00.000Z'),
    endsAt: new Date('2027-09-09T07:30:00.000Z'),
    task: { id: 'preliminary-report', name: 'Preliminary Report', qualification: true },
    team: { id: 'T01', name: 'Rover Team Alpha', origin: 'Poland, Wrocław' },
    judges: [
      { email: 'jo@example.test', name: 'Jo Judge' },
      { email: 'gina@example.test', name: 'Gina Google' },
      { email: 'sam@example.test', name: 'Sam Third' },
    ],
  };

  function create(runs: CompetitionRun[], email = 'sam@example.test') {
    const gateway = {
      watchAssignedQualification: (
        _email: string,
        next: (v: { editionId: string | null; runs: CompetitionRun[] }) => void,
      ) => {
        next({ editionId: 'ed-1', runs });
        return () => undefined;
      },
      watchScore: () => () => undefined,
    };
    TestBed.configureTestingModule({
      imports: [QualificationAssignments],
      providers: [
        provideRouter([]),
        { provide: ScoreGateway, useValue: gateway },
        {
          provide: AuthSession,
          useValue: { user: signal({ uid: 'u-sam', email, displayName: 'Sam Third', role: 'judge' }) },
        },
        {
          provide: LocalScores,
          useValue: { get: () => null, list: () => [], unsent: () => [], failed: signal(false) },
        },
      ],
    });
    const fixture = TestBed.createComponent(QualificationAssignments);
    fixture.componentRef.setInput('email', email);
    fixture.detectChanges();
    return fixture;
  }

  it('renders nothing when no qualification runs are assigned', () => {
    const fixture = create([]);
    expect(fixture.nativeElement.querySelector('[data-testid="qualification-assignments"]')).toBeNull();
  });

  it('lists assigned qualification runs for Checker 1, 2 or 3 with a score link', () => {
    const fixture = create([run], 'sam@example.test');
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Your qualification checks');
    expect(el.textContent).toContain('Rover Team Alpha');
    expect(el.textContent).toContain('Preliminary Report');
    expect(el.textContent).toContain('with Jo Judge and Gina Google');
    const link = el.querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toContain(`/score/ed-1/${run.id}`);
  });
});
