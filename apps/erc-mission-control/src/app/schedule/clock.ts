import { DOCUMENT, DestroyRef, Injectable, Signal, inject, signal } from '@angular/core';

/** How often the clock re-reads the time: often enough that a minute countdown never lags long. */
export const CLOCK_TICK_MS = 15_000;

/**
 * The current time as a signal, so countdowns re-render on their own. Ticks every
 * `CLOCK_TICK_MS`, and immediately when the page becomes visible again (a phone that was locked
 * shows the right minutes at once, not up to one tick later).
 */
@Injectable({ providedIn: 'root' })
export class Clock {
  private readonly nowState = signal(new Date());
  readonly now: Signal<Date> = this.nowState.asReadonly();

  /** Re-reads the time now, e.g. when data a countdown depends on has just changed. */
  refresh(): void {
    this.nowState.set(new Date());
  }

  constructor() {
    const document = inject(DOCUMENT);
    const tick = () => this.refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    const timer = setInterval(tick, CLOCK_TICK_MS);
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    });
  }
}
