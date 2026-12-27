import { Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { injectSignOut } from '../sign-out/sign-out';
import { Button } from '../ui/button';
import { Page } from '../ui/page';

/** Shown to a signed-in user without a role, or whose role can't be resolved offline yet. */
@Component({
  selector: 'app-no-access',
  imports: [Button, Page],
  templateUrl: './no-access.html',
  styleUrl: './no-access.scss',
})
export class NoAccess {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  protected readonly status = this.session.status;
  protected readonly signOut = injectSignOut();

  constructor() {
    // Leave as soon as the role resolves (e.g. the `online` retry after `needsConnection`).
    effect(() => {
      if (this.session.status() === 'signedIn' && this.session.user()?.role) {
        void this.router.navigateByUrl('/');
      }
    });
  }
}
