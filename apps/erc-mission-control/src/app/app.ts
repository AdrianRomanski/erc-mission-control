import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationError, Router, RouterModule } from '@angular/router';
import { filter, take } from 'rxjs';
import { Loader } from './ui/loader';

@Component({
  imports: [RouterModule, Loader],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  /**
   * True until the first navigation ends. A guard redirect (`/` → `/login`) is a
   * NavigationCancel followed by a new navigation, so the cancel is ignored: hiding on it would
   * bring back the blank page between the two navigations.
   */
  protected readonly booting = signal(true);

  constructor() {
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd || event instanceof NavigationError),
        take(1),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.booting.set(false));
  }
}
