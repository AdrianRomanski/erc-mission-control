import { Injectable, inject } from '@angular/core';
import { AUTH } from '@erc-mission-control/data-access';
import {
  IdTokenResult,
  User,
  getIdTokenResult,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

/**
 * Thin seam over the Firebase Auth calls `AuthSession` makes, so the session logic can be
 * unit-tested against a fake. Injecting it creates the app's Auth instance, so only inject
 * it when a Firebase client config is provided.
 */
@Injectable({ providedIn: 'root' })
export class AuthGateway {
  private readonly auth = inject(AUTH);

  authStateReady(): Promise<void> {
    return this.auth.authStateReady();
  }

  onIdTokenChanged(next: (user: User | null) => void): () => void {
    return onIdTokenChanged(this.auth, next);
  }

  /** Reads the ID token claims without forcing a refresh. */
  getIdTokenResult(user: User): Promise<IdTokenResult> {
    return getIdTokenResult(user);
  }

  async signIn(email: string, password: string): Promise<User> {
    const credential = await signInWithEmailAndPassword(this.auth, email, password);
    return credential.user;
  }

  signOut(): Promise<void> {
    return signOut(this.auth);
  }
}
