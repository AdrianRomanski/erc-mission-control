import { Component, Injectable, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type CompetitionRun,
  type CompetitionTask,
  type StoredScore,
  scoreTask,
  scoringRules,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import {
  QualificationGateway,
  type QualificationOverview,
} from '../qualification/qualification-gateway';
import { QualificationPage } from '../qualification/qualification-page';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Page } from '../ui/page';

export type QualificationStateName = 'review' | 'empty';

const KS_QUAL_TASK: CompetitionTask = {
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

function makeRun(id: string, teamId: string, teamName: string, origin: string): CompetitionRun {
  return {
    id,
    date: '2027-09-09',
    startsAt: new Date('2027-09-09T07:00:00.000Z'),
    endsAt: new Date('2027-09-09T07:30:00.000Z'),
    task: { id: KS_QUAL_TASK.id, name: KS_QUAL_TASK.name, qualification: true },
    team: { id: teamId, name: teamName, origin },
    judges: [
      { email: 'jo@example.test', name: 'Jo Judge' },
      { email: 'gina@example.test', name: 'Gina Google' },
    ],
  };
}

function makeScore(
  runId: string,
  teamId: string,
  uid: string,
  email: string,
  name: string,
  p1: number,
  p2: number,
): StoredScore {
  const rules = scoringRules(KS_QUAL_TASK, 1);
  const entries = {
    seconds: null,
    items: [
      { ruleId: 'O/PRR-010', value: p1, override: null, feedback: 'ok' },
      { ruleId: 'O/PRR-020', value: p2, override: null, feedback: 'ok' },
    ],
  };
  return {
    runId,
    taskId: KS_QUAL_TASK.id,
    teamId,
    judgeUid: uid,
    judgeEmail: email,
    judgeName: name,
    rulesVersion: 1,
    rules: { timeDeductions: [], items: rules.items },
    entries,
    result: scoreTask(rules, entries),
    status: 'submitted',
    submissionId: `sub-${runId}-${uid}`,
    replaces: null,
    qualification: true,
  };
}

const RUN_AGREED = makeRun('ks-qual-agreed', 'T01', 'Rover Team Alpha', 'Poland, Wrocław');
const RUN_FLAGGED = makeRun('ks-qual-flagged', 'T02', 'Mars Explorers', 'Germany, Munich');

const OVERVIEWS: Record<QualificationStateName, QualificationOverview> = {
  review: {
    editionId: 'ks-ed',
    tasks: [KS_QUAL_TASK],
    runs: [RUN_AGREED, RUN_FLAGGED],
    ruleChanges: {},
    scores: [
      makeScore(RUN_AGREED.id, 'T01', 'u1', 'jo@example.test', 'Jo Judge', 8, 16),
      makeScore(RUN_AGREED.id, 'T01', 'u2', 'gina@example.test', 'Gina Google', 6, 18),
      makeScore(RUN_FLAGGED.id, 'T02', 'u1', 'jo@example.test', 'Jo Judge', 2, 14),
      makeScore(RUN_FLAGGED.id, 'T02', 'u2', 'gina@example.test', 'Gina Google', 9, 16),
    ],
  },
  empty: {
    editionId: 'ks-ed',
    tasks: [],
    runs: [],
    ruleChanges: {},
    scores: [],
  },
};

@Injectable()
class StaticQualificationGateway {
  state: QualificationStateName = 'review';

  watchQualification(next: (v: QualificationOverview) => void): () => void {
    next(OVERVIEWS[this.state]);
    return () => undefined;
  }

  assignThirdChecker(): Promise<void> {
    return Promise.resolve();
  }
}

@Component({
  selector: 'app-ks-qualification-state',
  imports: [Button, Field, Page, RouterLink],
  templateUrl: '../qualification/qualification-page.html',
  styleUrl: '../qualification/qualification-page.scss',
  providers: [
    StaticQualificationGateway,
    { provide: QualificationGateway, useExisting: StaticQualificationGateway },
    {
      provide: AuthSession,
      useValue: {
        user: signal({
          uid: 'ks-main',
          email: 'main@example.test',
          displayName: 'Main Judge',
          role: 'taskMainJudge',
        }),
      },
    },
  ],
})
export class KsQualificationState extends QualificationPage {
  readonly state = input.required<QualificationStateName>();

  constructor(staticGateway: StaticQualificationGateway) {
    super();
    // Apply input state before the effect emits.
    queueMicrotask(() => {
      staticGateway.state = this.state();
      this.retry();
    });
  }
}
