import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  type CompetitionRun,
  type CompetitionTask,
  type QualificationResult,
  type QualificationStatus,
  errorCode,
  isAssigned,
  scoreQualification,
  scoringRules,
} from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { Page } from '../ui/page';
import { QualificationGateway, type QualificationOverview } from './qualification-gateway';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STATUS_LABELS: Record<QualificationStatus, string> = {
  waiting: 'Waiting for checkers',
  averaged: 'Averaged',
  needsThirdChecker: 'Needs 3rd checker',
  final: 'Final (3 checkers)',
};

export interface QualificationRunView {
  run: CompetitionRun;
  task: CompetitionTask;
  result: QualificationResult;
  statusLabel: string;
  /** True when the signed-in reviewer is also assigned to this run and hasn't scored it yet. */
  blindUntilScored: boolean;
  /** True when flagged for a 3rd checker and only 2 checkers are assigned so far. */
  canAssignThird: boolean;
  /** True when flagged and a 3rd checker has been assigned, awaiting their score. */
  awaitingThirdScore: boolean;
  thirdCheckerName: string | null;
}

export interface QualificationGroup {
  task: CompetitionTask;
  runs: QualificationRunView[];
}

interface ThirdCheckerDraft {
  email: string;
  name: string;
  emailError: string | null;
  nameError: string | null;
  submitError: string | null;
  saving: boolean;
}

let nextInstanceId = 0;

/**
 * Qualification review and third-checker routing for `taskMainJudge` and `headJudge` (S-06, FR-011).
 */
@Component({
  selector: 'app-qualification-page',
  imports: [Button, Field, Page, RouterLink],
  templateUrl: './qualification-page.html',
  styleUrl: './qualification-page.scss',
})
export class QualificationPage {
  private readonly gateway = inject(QualificationGateway);
  private readonly session = inject(AuthSession);

  protected readonly instanceId = ++nextInstanceId;

  protected readonly overview = signal<QualificationOverview | null>(null);
  protected readonly failed = signal(false);
  private readonly attempt = signal(0);
  private readonly drafts = signal<Record<string, ThirdCheckerDraft>>({});

  protected readonly email = computed(() => this.session.user()?.email.trim().toLowerCase() ?? '');
  protected readonly editionId = computed(() => this.overview()?.editionId ?? null);

  protected readonly groups = computed<QualificationGroup[]>(() => {
    const data = this.overview();
    if (!data || !data.editionId) {
      return [];
    }
    const selfEmail = this.email();
    const scoresByRun = new Map<string, typeof data.scores>();
    for (const score of data.scores) {
      const list = scoresByRun.get(score.runId) ?? [];
      list.push(score);
      scoresByRun.set(score.runId, list);
    }

    return data.tasks.map((task) => {
      const rules = scoringRules(task, 1);
      const changes = data.ruleChanges[task.id] ?? [];
      const taskRuns = data.runs
        .filter((run) => run.task.id === task.id)
        .map((run): QualificationRunView => {
          const runScores = scoresByRun.get(run.id) ?? [];
          const result = scoreQualification(
            rules,
            runScores,
            changes,
            run.judges.map((j) => j.email),
          );
          const selfAssigned = selfEmail !== '' && isAssigned(run, selfEmail);
          const selfSubmitted =
            selfEmail !== '' &&
            runScores.some((s) => s.judgeEmail.trim().toLowerCase() === selfEmail);
          const blindUntilScored = selfAssigned && !selfSubmitted;
          const canAssignThird =
            !blindUntilScored && result.status === 'needsThirdChecker' && run.judges.length === 2;
          const awaitingThirdScore =
            !blindUntilScored && result.status === 'needsThirdChecker' && run.judges.length >= 3;
          return {
            run,
            task,
            result,
            statusLabel: STATUS_LABELS[result.status],
            blindUntilScored,
            canAssignThird,
            awaitingThirdScore,
            thirdCheckerName: run.judges[2]?.name ?? null,
          };
        });
      return { task, runs: taskRuns };
    });
  });

  protected readonly hasRuns = computed(() => this.groups().some((g) => g.runs.length > 0));

  constructor() {
    effect((onCleanup) => {
      this.attempt();
      this.overview.set(null);
      this.failed.set(false);
      onCleanup(
        this.gateway.watchQualification(
          (data) => this.overview.set(data),
          (code) => {
            console.error('qualification listener failed', code);
            this.failed.set(true);
          },
        ),
      );
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  protected draftFor(runId: string): ThirdCheckerDraft {
    return (
      this.drafts()[runId] ?? {
        email: '',
        name: '',
        emailError: null,
        nameError: null,
        submitError: null,
        saving: false,
      }
    );
  }

  protected setField(runId: string, field: 'email' | 'name', value: string): void {
    const current = this.draftFor(runId);
    this.drafts.update((all) => ({
      ...all,
      [runId]: {
        ...current,
        [field]: value,
        [field === 'email' ? 'emailError' : 'nameError']: null,
        submitError: null,
      },
    }));
  }

  protected async assignThird(event: Event, row: QualificationRunView): Promise<void> {
    event.preventDefault();
    const editionId = this.editionId();
    if (!editionId) {
      return;
    }
    const runId = row.run.id;
    const draft = this.draftFor(runId);
    if (draft.saving) {
      return;
    }

    const email = draft.email.trim().toLowerCase();
    const name = draft.name.trim();
    let emailError: string | null = null;
    let nameError: string | null = null;

    if (email === '') {
      emailError = 'Enter the third checker email';
    } else if (!EMAIL.test(email)) {
      emailError = 'Enter a valid email address';
    } else if (row.run.judges.some((j) => j.email.toLowerCase() === email)) {
      emailError = 'This checker is already assigned to this team';
    }

    if (name === '') {
      nameError = 'Enter the third checker name';
    }

    if (emailError || nameError) {
      this.drafts.update((all) => ({
        ...all,
        [runId]: { ...draft, emailError, nameError, submitError: null },
      }));
      return;
    }

    this.drafts.update((all) => ({
      ...all,
      [runId]: { ...draft, emailError: null, nameError: null, submitError: null, saving: true },
    }));

    try {
      await this.gateway.assignThirdChecker(editionId, runId, row.run.judges, { email, name });
      this.drafts.update((all) => {
        const next = { ...all };
        delete next[runId];
        return next;
      });
    } catch (error: unknown) {
      const code = errorCode(error);
      console.error('assigning third checker failed', code, error);
      const message =
        code === 'permission-denied'
          ? 'Could not assign the third checker. Check that you have reviewer access and only two checkers are assigned.'
          : 'Could not save the third checker right now. Try again.';
      this.drafts.update((all) => ({
        ...all,
        [runId]: { ...this.draftFor(runId), saving: false, submitError: message },
      }));
    }
  }

  protected formatPoints(value: number | null): string {
    return value === null ? '-' : String(value);
  }

  protected formatGapPercent(ratio: number | null): string {
    return ratio === null ? '' : `${Math.round(ratio * 100)}%`;
  }
}
