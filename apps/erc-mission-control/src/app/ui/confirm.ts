import { DOCUMENT, InjectionToken, inject } from '@angular/core';

/** The browser's native confirm dialog, behind a token so specs can stub it. */
export const CONFIRM = new InjectionToken<(message: string) => boolean>('CONFIRM', {
  providedIn: 'root',
  factory: () => {
    const window = inject(DOCUMENT).defaultView;
    return (message) => window?.confirm(message) ?? false;
  },
});
