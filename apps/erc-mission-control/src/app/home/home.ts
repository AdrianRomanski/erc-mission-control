import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ROLE_LABELS } from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { injectSignOut } from '../auth/sign-out';
import { TodaySchedule } from '../schedule/today-schedule';
import { Button } from '../ui/button';
import { Page } from '../ui/page';

/**
 * Role-aware home: the judge's day (next team and schedule) for every role, then a role section
 * that fills up as its slices land.
 */
@Component({
  selector: 'app-home',
  imports: [Button, Page, RouterLink, TodaySchedule],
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
}
