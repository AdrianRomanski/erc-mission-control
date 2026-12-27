import { DOCUMENT, Component, DestroyRef, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { Button } from '../ui/button';

/**
 * The service worker keeps showing the version a device has, so a judge has to be told about a newer
 * one. On home only: nobody is asked to reload while they score. Entries survive the reload.
 */
@Component({
  selector: 'app-update-notice',
  imports: [Button],
  template: `
    @if (ready()) {
      <p role="status" data-testid="update-ready">A new version of the app is ready.</p>
      <button appButton variant="secondary" type="button" (click)="reload()">Update now</button>
    }
  `,
  styles: `
    p {
      margin: 0 0 var(--space-2);
    }

    button {
      margin-bottom: var(--space-5);
    }
  `,
})
export class UpdateNotice {
  private readonly document = inject(DOCUMENT);
  protected readonly ready = signal(false);

  constructor() {
    const updates = inject(SwUpdate, { optional: true });
    if (!updates?.isEnabled) {
      return;
    }
    const subscription = updates.versionUpdates.subscribe(({ type }) => {
      if (type === 'VERSION_READY') {
        this.ready.set(true);
      }
    });
    const check = () => {
      if (this.document.visibilityState === 'visible') {
        // Offline it fails, and the device keeps the version it has. True: one is ready already.
        updates.checkForUpdate().then(
          (found) => found && this.ready.set(true),
          () => undefined,
        );
      }
    };
    check();
    this.document.addEventListener('visibilitychange', check);
    inject(DestroyRef).onDestroy(() => {
      subscription.unsubscribe();
      this.document.removeEventListener('visibilitychange', check);
    });
  }

  protected reload(): void {
    this.document.location.reload();
  }
}
