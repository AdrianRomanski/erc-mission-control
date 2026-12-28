import { Component, computed, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROLE_LABELS } from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { injectSignOut } from '../sign-out/sign-out';
import { TodaySchedule } from '../schedule/today-schedule';
import { QualificationAssignments } from '../scoring/qualification-assignments';
import { ScoreGateway } from '../scoring/score-gateway';
import { UnsentScores } from '../scoring/unsent-scores';
import { Button } from '../ui/button';
import { Page } from '../ui/page';
import { UpdateNotice } from './app-update';

/**
 * Role-aware home: the judge's day (next team and schedule) for every role, then a role section
 * that fills up as its slices land.
 */
@Component({
  selector: 'app-home',
  imports: [
    Button,
    Page,
    QualificationAssignments,
    RouterLink,
    TodaySchedule,
    UnsentScores,
    UpdateNotice,
  ],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly session = inject(AuthSession);

  protected readonly user = this.session.user;
  protected readonly name = computed(() => {
    const user = this.user();
    return user?.displayName || user?.email || '';
  });
  protected readonly role = computed(() => this.user()?.role ?? null);
  protected readonly roleLabel = computed(() => {
    const role = this.role();
    return role ? ROLE_LABELS[role] : '';
  });

  protected readonly signOut = injectSignOut();

  constructor() {
    const scores = inject(ScoreGateway);
    const email = computed(() => this.user()?.email);
    effect((onCleanup) => {
      const own = email();
      if (own) {
        onCleanup(scores.keepOnDevice(own));
      }
    });
  }
}
