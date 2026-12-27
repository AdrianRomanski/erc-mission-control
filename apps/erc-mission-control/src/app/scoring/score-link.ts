import { Component, booleanAttribute, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { Button } from '../ui/button';
import { STATUS_LABELS } from './score-status';
import { injectScore } from './score-watch';

/** Opens the judge's score of one run, and says where that score is. */
@Component({
  selector: 'app-score-link',
  imports: [Button, RouterLink],
  template: `
    <a
      appButton
      [variant]="prominent() ? 'primary' : 'secondary'"
      [routerLink]="['/score', editionId(), runId()]"
      [attr.aria-label]="action() + ': ' + team()"
      data-testid="score-link"
      >{{ action() }}</a
    >
    @if (label(); as label) {
      <span
        class="score-link__status"
        data-testid="score-link-status"
        [attr.data-status]="status()"
        >{{ label }}</span
      >
    }
  `,
  styleUrl: './score-link.scss',
})
export class ScoreLink {
  private readonly session = inject(AuthSession);

  readonly editionId = input.required<string>();
  readonly runId = input.required<string>();
  readonly team = input.required<string>();
  readonly prominent = input(false, { transform: booleanAttribute });

  private readonly score = injectScore(() => {
    const uid = this.session.user()?.uid;
    return uid ? { uid, editionId: this.editionId(), runId: this.runId() } : null;
  });
  protected readonly status = this.score.status;
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
  protected readonly action = computed(() =>
    this.status() === 'none' ? 'Score this run' : 'Open score',
  );
}
