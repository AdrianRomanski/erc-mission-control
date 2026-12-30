import { DOCUMENT, Injectable, inject } from '@angular/core';
import { AUTH, errorCode } from '@erc-mission-control/data-access';
import { sendPasswordResetEmail } from 'firebase/auth';

/** `sent` says nothing about whether the email has an account. */
export type PasswordLinkResult = 'sent' | 'offline' | 'tooManyAttempts' | 'unknown';

/**
 * Firebase's own email with a link to set a password, for an invite and for a forgotten password
 * (S-10). Apart from `AuthSession`, so that only the pages that send one load it.
 */
@Injectable({ providedIn: 'root' })
export class PasswordLink {
  private readonly auth = inject(AUTH);
  private readonly document = inject(DOCUMENT);

  async send(email: string): Promise<PasswordLinkResult> {
    try {
      // Firebase's page links back here; the host must be one of Auth's authorized domains.
      await sendPasswordResetEmail(this.auth, email, {
        url: `${this.document.location.origin}/login`,
      });
      return 'sent';
    } catch (error) {
      return passwordLinkError(errorCode(error));
    }
  }
}

export function passwordLinkError(code: string | undefined): PasswordLinkResult {
  switch (code) {
    // The same answer as for an account, so the login page tells nobody who is invited.
    case 'auth/user-not-found':
      return 'sent';
    case 'auth/network-request-failed':
      return 'offline';
    case 'auth/too-many-requests':
      return 'tooManyAttempts';
    default:
      console.error('sending a password link failed', code);
      return 'unknown';
  }
}
