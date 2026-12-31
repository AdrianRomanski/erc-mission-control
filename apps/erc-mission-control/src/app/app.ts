import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  type Event,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
  RouterModule,
} from '@angular/router';
import { filter, take } from 'rxjs';
import { AuthSession } from './auth/auth-session';
import { Loader } from './ui/loader';

@Component({
  imports: [RouterModule, Loader],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  /**
   * True until the first navigation ends (see `endsBoot`). A guard redirect (`/` → `/login`) is a
   * NavigationCancel followed by a new navigation, so that cancel is ignored: hiding on it would
   * bring back the blank page between the two navigations.
   */
  protected readonly booting = signal(true);

  constructor() {
    const router = inject(Router);
    router.events
      .pipe(filter(endsBoot), take(1), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.booting.set(false));

    // Without a session an open page keeps showing, but stores nothing more. Guards run only on a
    // navigation, so the app has to leave by itself.
    const session = inject(AuthSession);
    effect(() => {
      if (session.ended()) {
        void router.navigateByUrl('/login');
      }
    });
  }
}

/**
 * Whether a router event ends the first navigation. A cancel for a redirect or a newer navigation
 * is followed by another navigation; any other cancel (a guard returning `false`), a skip, an end
 * or an error is final. Waiting past a final event would leave the full-screen loader up for good.
 */
function endsBoot(event: Event): boolean {
  if (event instanceof NavigationCancel) {
    return (
      event.code !== NavigationCancellationCode.Redirect &&
      event.code !== NavigationCancellationCode.SupersededByNewNavigation
    );
  }
  return (
    event instanceof NavigationEnd ||
    event instanceof NavigationError ||
    event instanceof NavigationSkipped
  );
}
