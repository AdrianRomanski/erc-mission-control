import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { AuthSession } from '../auth/auth-session';
import { LocalScores } from './local-scores';
import { ScoreLink } from './score-link';

/**
 * Every score on this device that the jury doesn't have, whatever became of its run: on another
 * day, deleted, given to another judge, or in an earlier competition.
 */
@Component({
  selector: 'app-unsent-scores',
  imports: [DatePipe, ScoreLink],
  template: `
    @if (scores().length > 0) {
      <section aria-labelledby="unsent-heading" data-testid="unsent-scores">
        <h2 id="unsent-heading">Not with the jury yet</h2>
        @if (storageFailed()) {
          <p role="alert" class="unsent__alert" data-testid="unsent-storage">
            This device can't store your entries. Don't close or reload this page until they are
            sent.
          </p>
        }
        <ul>
          @for (score of scores(); track score.editionId + score.run.id) {
            <li data-testid="unsent-score">
              <p>
                <strong>{{ score.run.teamName }}</strong
                >, {{ score.run.taskName }}, {{ score.run.startsAt | date: 'd MMM, HH:mm' }}
              </p>
              <app-score-link
                [editionId]="score.editionId"
                [runId]="score.run.id"
                [team]="score.run.teamName"
              />
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './unsent-scores.scss',
})
export class UnsentScores {
  private readonly session = inject(AuthSession);
  private readonly locals = inject(LocalScores);

  protected readonly storageFailed = this.locals.failed;
  protected readonly scores = computed(() => {
    const uid = this.session.user()?.uid;
    return uid ? this.locals.unsent(uid) : [];
  });
}
