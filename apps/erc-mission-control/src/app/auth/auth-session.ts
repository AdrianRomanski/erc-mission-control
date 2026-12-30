import { DOCUMENT, DestroyRef, Injectable, Signal, inject, signal } from '@angular/core';
import {
  FIREBASE_CLIENT_CONFIG,
  JudgeRole,
  isJudgeRole,
  errorCode,
} from '@erc-mission-control/data-access';
import type { User } from 'firebase/auth';
import { AuthGateway } from './auth-gateway';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'needsConnection';

export interface SessionUser {
  uid: string;
  email: string;
  displayName: string | null;
  role: JudgeRole | null;
}

export type SignInResult =
  | 'ok'
  | 'invalidCredentials'
  | 'offline'
  | 'tooManyAttempts'
  /** Google account with no seeded user while sign-up is disabled. */
  | 'notInvited'
  /** The judge closed the Google popup; not an error. */
  | 'cancelled'
  | 'popupBlocked'
  | 'unknown';

const ROLE_KEY_PREFIX = 'erc.role.';

const INVALID_CREDENTIAL_CODES = new Set([
  'auth/invalid-credential',
  // Returned instead of `auth/invalid-credential` when email enumeration protection is
  // off (e.g. the Auth emulator); shown with the same generic message.
  'auth/wrong-password',
  'auth/user-not-found',
  'auth/invalid-email',
]);

type RoleLookup =
  | { kind: 'role'; role: JudgeRole | null; verified?: true }
  | { kind: 'needsConnection' };

/**
 * The single place the UI reads auth state from. Without a Firebase client config (specs,
 * or a build that ships without one) it reports `signedOut` and never touches Auth.
 */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly gateway = inject(FIREBASE_CLIENT_CONFIG, { optional: true })
    ? inject(AuthGateway)
    : null;

  private readonly statusState = signal<AuthStatus>(this.gateway ? 'loading' : 'signedOut');
  private readonly userState = signal<SessionUser | null>(null);

  readonly status: Signal<AuthStatus> = this.statusState.asReadonly();
  readonly user: Signal<SessionUser | null> = this.userState.asReadonly();

  private readonly endedState = signal(false);
  /** The session ended without `signOut()` here, e.g. because the head judge reset the access. */
  readonly ended: Signal<boolean> = this.endedState.asReadonly();
  private signingOut = false;

  /** Latest Firebase user seen, kept for the `needsConnection` retry. */
  private firebaseUser: User | null = null;
  /** Bumped on every user change so a slow role lookup never overwrites a newer one. */
  private generation = 0;
  private pending: Promise<void> = Promise.resolve();
  private readonly firstEmission: Promise<void>;

  constructor() {
    const gateway = this.gateway;
    if (!gateway) {
      this.firstEmission = Promise.resolve();
      return;
    }

    let markFirstEmission!: () => void;
    this.firstEmission = new Promise<void>((resolve) => (markFirstEmission = resolve));
    const unsubscribe = gateway.onIdTokenChanged((user) => {
      if (user) {
        this.endedState.set(false);
      } else if (!this.signingOut) {
        // A session that ended while the app was closed is gone before the first emission. The
        // stored role gives it away, because `signOut()` removes it.
        const left = this.clearStoredRoles();
        if (left || this.firebaseUser) {
          this.endedState.set(true);
        }
      }
      this.apply(user).then(markFirstEmission, markFirstEmission);
    });

    // Retry when the browser reports online, and whenever the judge returns to the page:
    // `online` never fires behind a captive portal, and one failed retry would otherwise be final.
    const retryRole = () => {
      if (this.window?.document.visibilityState === 'hidden') {
        return;
      }
      if (this.statusState() === 'needsConnection' && this.firebaseUser) {
        void this.apply(this.firebaseUser);
      }
    };
    this.window?.addEventListener('online', retryRole);
    this.window?.document.addEventListener('visibilitychange', retryRole);

    inject(DestroyRef).onDestroy(() => {
      unsubscribe();
      this.window?.removeEventListener('online', retryRole);
      this.window?.document.removeEventListener('visibilitychange', retryRole);
    });
  }

  /** Resolves once the persisted session is restored and its role is resolved. */
  async ready(): Promise<void> {
    if (!this.gateway) {
      return;
    }
    await this.gateway.authStateReady();
    await this.firstEmission;
    let current: Promise<void>;
    do {
      current = this.pending;
      await current;
    } while (current !== this.pending);
  }

  signIn(email: string, password: string): Promise<SignInResult> {
    return this.completeSignIn((gateway) => gateway.signIn(email, password));
  }

  signInWithGoogle(): Promise<SignInResult> {
    return this.completeSignIn((gateway) => gateway.signInWithGoogle());
  }

  private async completeSignIn(
    signInWith: (gateway: AuthGateway) => Promise<User>,
  ): Promise<SignInResult> {
    if (!this.gateway) {
      return 'unknown';
    }
    let user: User;
    try {
      user = await signInWith(this.gateway);
    } catch (error) {
      return mapSignInError(error);
    }
    // Resolve the role now rather than waiting for the token listener, so the caller's
    // navigation already sees the signed-in state.
    await this.apply(user);
    return 'ok';
  }

  async signOut(): Promise<void> {
    const uid = this.userState()?.uid ?? this.firebaseUser?.uid;
    if (uid) {
      this.removeStoredRole(uid);
    }
    if (!this.gateway) {
      return;
    }
    this.signingOut = true;
    try {
      await this.gateway.signOut();
      await this.apply(null);
    } finally {
      this.signingOut = false;
    }
  }

  private apply(user: User | null): Promise<void> {
    const generation = ++this.generation;
    this.firebaseUser = user;
    const run = this.resolve(user, generation);
    this.pending = run;
    return run;
  }

  private async resolve(user: User | null, generation: number): Promise<void> {
    if (!user) {
      this.userState.set(null);
      this.statusState.set('signedOut');
      return;
    }
    const lookup = await this.lookupRole(user);
    if (generation !== this.generation) {
      return;
    }
    if (lookup.kind === 'role' && lookup.verified) {
      this.storeRole(user.uid, lookup.role);
    }
    const role = lookup.kind === 'role' ? lookup.role : null;
    this.userState.set({
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName,
      role,
    });
    this.statusState.set(lookup.kind === 'role' ? 'signedIn' : 'needsConnection');
  }

  private async lookupRole(user: User): Promise<RoleLookup> {
    try {
      const result = await this.gateway!.getIdTokenResult(user);
      const claim: unknown = result.claims['role'];
      const role = isJudgeRole(claim) ? claim : null;
      // Stored by resolve() only once this lookup is still current, so a lookup
      // that finishes after sign-out cannot write the role back.
      return { kind: 'role', role, verified: true };
    } catch (error) {
      if (errorCode(error) !== 'auth/network-request-failed') {
        console.error('AuthSession role lookup failed', error);
        return { kind: 'role', role: null };
      }
      // Offline with a token close to expiry: fall back to the role verified last time.
      // The cached role is a UI hint only: rules must authorize on the token claim
      // (context/foundation/lessons.md, "Cached role is a UI hint, never authorization").
      const stored = this.readStoredRole(user.uid);
      return stored ? { kind: 'role', role: stored } : { kind: 'needsConnection' };
    }
  }

  /** Says whether there was one. */
  private clearStoredRoles(): boolean {
    try {
      const storage = this.window!.localStorage;
      const keys = Object.keys(storage).filter((key) => key.startsWith(ROLE_KEY_PREFIX));
      keys.forEach((key) => storage.removeItem(key));
      return keys.length > 0;
    } catch {
      return false;
    }
  }

  private storeRole(uid: string, role: JudgeRole | null): void {
    try {
      const storage = this.window?.localStorage;
      if (role) {
        storage?.setItem(ROLE_KEY_PREFIX + uid, role);
      } else {
        storage?.removeItem(ROLE_KEY_PREFIX + uid);
      }
    } catch {
      // Storage unavailable: the offline fallback simply has nothing to use.
    }
  }

  private readStoredRole(uid: string): JudgeRole | null {
    try {
      const value = this.window?.localStorage.getItem(ROLE_KEY_PREFIX + uid);
      return isJudgeRole(value) ? value : null;
    } catch {
      return null;
    }
  }

  private removeStoredRole(uid: string): void {
    try {
      this.window?.localStorage.removeItem(ROLE_KEY_PREFIX + uid);
    } catch {
      // Storage unavailable: nothing was stored.
    }
  }
}

function mapSignInError(error: unknown): SignInResult {
  const code = errorCode(error);
  if (code && INVALID_CREDENTIAL_CODES.has(code)) {
    return 'invalidCredentials';
  }
  switch (code) {
    case 'auth/network-request-failed':
      return 'offline';
    case 'auth/too-many-requests':
      return 'tooManyAttempts';
    case 'auth/admin-restricted-operation':
      return 'notInvited';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'cancelled';
    case 'auth/popup-blocked':
      return 'popupBlocked';
    default:
      return 'unknown';
  }
}
