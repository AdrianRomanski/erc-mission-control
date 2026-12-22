import { Component } from '@angular/core';

/**
 * The startup loader: the app name, a spinner and a polite "Loading…" status. Shown by `App`
 * until the first navigation ends, and rendered statically in the kitchen sink.
 */
@Component({
  selector: 'app-loader',
  template: `
    <p class="app-loader__title">ERC Mission Control</p>
    <span class="app-loader__spinner" aria-hidden="true"></span>
    <p class="app-loader__label">Loading…</p>
  `,
  host: {
    class: 'app-loader',
    role: 'status',
    'aria-live': 'polite',
  },
})
export class Loader {}
