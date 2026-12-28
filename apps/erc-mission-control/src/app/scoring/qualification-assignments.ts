import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { type CompetitionRun, otherJudges } from '@erc-mission-control/data-access';
import { ScoreGateway } from './score-gateway';
import { ScoreLink } from './score-link';

/**
 * Qualification tasks assigned to the signed-in checker (Preliminary Report, Video, Final Report),
 * shown on Home regardless of schedule date so Checkers 1, 2 and 3 can open them directly (S-06).
 */
@Component({
  selector: 'app-qualification-assignments',
  imports: [ScoreLink],
  templateUrl: './qualification-assignments.html',
  styleUrl: './qualification-assignments.scss',
})
export class QualificationAssignments {
  private readonly gateway = inject(ScoreGateway);

  readonly email = input.required<string>();

  protected readonly editionId = signal<string | null>(null);
  protected readonly runs = signal<CompetitionRun[]>([]);

  protected readonly rows = computed(() => {
    const email = this.email();
    return this.runs().map((run) => ({
      run,
      others: otherJudges(run, email)
        .map(({ name }) => name)
        .join(' and '),
    }));
  });

  constructor() {
    effect((onCleanup) => {
      const email = this.email().trim();
      if (!email || !this.gateway.watchAssignedQualification) {
        this.editionId.set(null);
        this.runs.set([]);
        return;
      }
      onCleanup(
        this.gateway.watchAssignedQualification(
          email,
          ({ editionId, runs }) => {
            this.editionId.set(editionId);
            this.runs.set(runs);
          },
          (code) => console.error('qualification assignments listener failed', code),
        ),
      );
    });
  }
}
