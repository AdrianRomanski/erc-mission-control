import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  type CompetitionRun,
  type CompetitionTask,
  type StoredScore,
  scoreTask,
  scoringRules,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { QualificationGateway, type QualificationOverview } from './qualification-gateway';
import { QualificationPage } from './qualification-page';

describe('QualificationPage', () => {
  const task: CompetitionTask = {
    id: 'preliminary-report',
    name: 'Preliminary Report',
    timeDeductions: [],
    qualification: true,
    items: [
      {
        ruleId: 'O/PRR-010',
        title: 'Compliance matrix',
        description: 'Up to 10 pts.',
        type: 'manual',
        points: 10,
      },
      {
        ruleId: 'O/PRR-020',
        title: 'Test plan',
        description: 'Up to 20 pts.',
        type: 'manual',
        points: 20,
      },
    ],
  };

  const run: CompetitionRun = {
    id: 'run-qual-1',
    date: '2027-09-09',
    startsAt: new Date('2027-09-09T07:00:00.000Z'),
    endsAt: new Date('2027-09-09T07:30:00.000Z'),
    task: { id: task.id, name: task.name, qualification: true },
    team: { id: 'T01', name: 'Rover Team Alpha', origin: 'Poland, Wrocław' },
    judges: [
      { email: 'jo@example.test', name: 'Jo Judge' },
      { email: 'gina@example.test', name: 'Gina Google' },
    ],
  };

  function makeScore(uid: string, email: string, name: string, p1: number, p2: number): StoredScore {
    const rules = scoringRules(task, 1);
    const entries = {
      seconds: null,
      items: [
        { ruleId: 'O/PRR-010', value: p1, override: null, feedback: 'ok' },
        { ruleId: 'O/PRR-020', value: p2, override: null, feedback: 'ok' },
      ],
    };
    return {
      runId: run.id,
      taskId: task.id,
      teamId: 'T01',
      judgeUid: uid,
      judgeEmail: email,
      judgeName: name,
      rulesVersion: 1,
      rules: { timeDeductions: [], items: rules.items },
      entries,
      result: scoreTask(rules, entries),
      status: 'submitted',
      submissionId: `sub-${uid}`,
      replaces: null,
      qualification: true,
    };
  }

  function setup(
    overview: QualificationOverview,
    userEmail = 'main@example.test',
    assignSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  ) {
    TestBed.configureTestingModule({
      imports: [QualificationPage],
      providers: [
        provideRouter([]),
        {
          provide: AuthSession,
          useValue: {
            user: signal({
              uid: 'u-main',
              email: userEmail,
              displayName: 'Main Judge',
              role: 'taskMainJudge',
            }),
          },
        },
        {
          provide: QualificationGateway,
          useValue: {
            watchQualification: (next: (v: QualificationOverview) => void) => {
              next(overview);
              return () => undefined;
            },
            assignThirdChecker: assignSpy,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(QualificationPage);
    fixture.detectChanges();
    return { fixture, assignSpy };
  }

  it('shows empty state when no qualification runs exist', () => {
    const { fixture } = setup({
      editionId: 'ed-1',
      tasks: [],
      runs: [],
      ruleChanges: {},
      scores: [],
    });
    expect(fixture.nativeElement.querySelector('[data-testid="qual-empty"]')).not.toBeNull();
  });

  it('shows averaged status and total when two checkers agree within 50%', () => {
    const { fixture } = setup({
      editionId: 'ed-1',
      tasks: [task],
      runs: [run],
      ruleChanges: {},
      scores: [
        makeScore('u1', 'jo@example.test', 'Jo Judge', 8, 16),
        makeScore('u2', 'gina@example.test', 'Gina Google', 6, 18),
      ],
    });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector(`[data-testid="qual-status-${run.id}"]`)?.textContent).toContain(
      'Averaged',
    );
    expect(el.querySelector(`[data-testid="qual-total-${run.id}"]`)?.textContent).toContain('24');
    expect(el.querySelector(`[data-testid="qual-third-form-${run.id}"]`)).toBeNull();
  });

  it('flags >50% gap, validates 3rd-checker form, and submits assignment', async () => {
    const { fixture, assignSpy } = setup({
      editionId: 'ed-1',
      tasks: [task],
      runs: [run],
      ruleChanges: {},
      scores: [
        makeScore('u1', 'jo@example.test', 'Jo Judge', 2, 16),
        makeScore('u2', 'gina@example.test', 'Gina Google', 9, 16),
      ],
    });
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector(`[data-testid="qual-status-${run.id}"]`)?.textContent).toContain(
      'Needs 3rd checker',
    );
    expect(el.querySelector(`[data-testid="qual-gap-${run.id}-O/PRR-010"]`)?.textContent).toContain(
      'Gap > 50%',
    );

    const form = el.querySelector(`[data-testid="qual-third-form-${run.id}"]`) as HTMLFormElement;
    const emailInput = form.querySelector('input[name="thirdEmail"]') as HTMLInputElement;
    const nameInput = form.querySelector('input[name="thirdName"]') as HTMLInputElement;

    // Duplicate checker email is rejected.
    emailInput.value = 'jo@example.test';
    emailInput.dispatchEvent(new Event('input'));
    nameInput.value = 'Jo Duplicate';
    nameInput.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(assignSpy).not.toHaveBeenCalled();
    expect(form.textContent).toContain('already assigned');

    // Valid 3rd checker succeeds.
    emailInput.value = 'sam@example.test';
    emailInput.dispatchEvent(new Event('input'));
    nameInput.value = 'Sam Third';
    nameInput.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(assignSpy).toHaveBeenCalledWith('ed-1', run.id, run.judges, {
      email: 'sam@example.test',
      name: 'Sam Third',
    });
  });

  it('hides other checkers scores when reviewer is also an assigned checker who has not scored yet', () => {
    const { fixture } = setup(
      {
        editionId: 'ed-1',
        tasks: [task],
        runs: [run],
        ruleChanges: {},
        scores: [makeScore('u2', 'gina@example.test', 'Gina Google', 9, 16)],
      },
      'jo@example.test',
    );
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector(`[data-testid="qual-blind-${run.id}"]`)).not.toBeNull();
    expect(el.querySelector('table')).toBeNull();
  });
});
