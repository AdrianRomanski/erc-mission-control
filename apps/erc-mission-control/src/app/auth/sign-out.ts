import { DOCUMENT, InjectionToken, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LocalScores } from '../scoring/local-scores';
import { AuthSession } from './auth-session';

export const SIGN_OUT_CONFIRMATION = "Sign out of this device? You'll need to sign in again.";

/** For a judge with scores that the jury doesn't have: they sync only while the judge is signed in. */
export function unsentConfirmation(count: number): string {
  const scores = count === 1 ? '1 score has' : `${count} scores have`;
  return (
    `${scores} not reached the jury yet. They stay on this device, but are sent only after you ` +
    'sign in here again, which needs a connection. Sign out anyway?'
  );
}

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
  const scores = inject(LocalScores);
  return async () => {
    const uid = session.user()?.uid;
    const unsent = uid ? scores.unsent(uid).length : 0;
    if (!confirm(unsent > 0 ? unsentConfirmation(unsent) : SIGN_OUT_CONFIRMATION)) {
      return;
    }
    await session.signOut();
    await router.navigateByUrl('/login');
  };
}
