import { DOCUMENT, InjectionToken, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthSession } from './auth-session';

export const SIGN_OUT_CONFIRMATION =
  'Sign out of this device? You will need your password to sign back in.';

/** The browser's native confirm dialog, behind a token so specs can stub it. */
export const CONFIRM = new InjectionToken<(message: string) => boolean>('CONFIRM', {
  providedIn: 'root',
  factory: () => {
    const window = inject(DOCUMENT).defaultView;
    return (message) => window?.confirm(message) ?? false;
  },
});

/**
 * Returns the sign-out action shared by home and no-access: confirm, sign out, go to login.
 * Call it in an injection context (e.g. a field initializer).
 */
export function injectSignOut(): () => Promise<void> {
  const confirm = inject(CONFIRM);
  const session = inject(AuthSession);
  const router = inject(Router);
  return async () => {
    if (!confirm(SIGN_OUT_CONFIRMATION)) {
      return;
    }
    await session.signOut();
    await router.navigateByUrl('/login');
  };
}
