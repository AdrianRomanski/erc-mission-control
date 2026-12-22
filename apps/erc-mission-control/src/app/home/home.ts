import { Component, computed, inject } from '@angular/core';
import { ROLE_LABELS } from '@erc-mission-control/data-access';
import { AuthSession } from '../auth/auth-session';
import { injectSignOut } from '../auth/sign-out';
import { Button } from '../ui/button';
import { Page } from '../ui/page';

/** Role-aware home shell; each role's section is a placeholder until its slices land. */
@Component({
  selector: 'app-home',
  imports: [Button, Page],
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
