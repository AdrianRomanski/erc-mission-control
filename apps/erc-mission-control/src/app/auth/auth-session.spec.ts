import { TestBed } from '@angular/core/testing';
import { FIREBASE_CLIENT_CONFIG } from '@erc-mission-control/data-access';
import type { IdTokenResult, User } from 'firebase/auth';
import { AuthGateway } from './auth-gateway';
import { AuthSession } from './auth-session';

class FakeGateway {
  private listener: ((user: User | null) => void) | null = null;

  readonly authStateReady = vi.fn<() => Promise<void>>(async () => undefined);
  readonly onIdTokenChanged = vi.fn<(next: (user: User | null) => void) => () => void>((next) => {
    this.listener = next;
    return () => (this.listener = null);
  });
  readonly getIdTokenResult = vi.fn<(user: User) => Promise<IdTokenResult>>();
  readonly signIn = vi.fn<(email: string, password: string) => Promise<User>>();
  readonly signInWithGoogle = vi.fn<() => Promise<User>>();
  readonly signOut = vi.fn<() => Promise<void>>(async () => undefined);

  emit(user: User | null): void {
    this.listener?.(user);
  }
}

const judgeUser = {
  uid: 'u1',
  email: 'judge@example.com',
  displayName: 'Jane Judge',
} as User;

function tokenWithRole(role: unknown): IdTokenResult {
  return { claims: { role } } as unknown as IdTokenResult;
}

function authError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

describe('AuthSession', () => {
  let gateway: FakeGateway;

  function createSession(): AuthSession {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: FIREBASE_CLIENT_CONFIG,
          useValue: { firebase: { projectId: 'demo-auth-session-spec' } },
        },
        { provide: AuthGateway, useValue: gateway },
      ],
    });
    return TestBed.inject(AuthSession);
  }

  beforeEach(() => {
    gateway = new FakeGateway();
    localStorage.clear();
  });

  afterEach(() => localStorage.clear());

  describe('without a Firebase config', () => {
    it('reports signedOut without touching Auth', async () => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: AuthGateway,
            useFactory: () => {
              throw new Error('Auth must not be created without a Firebase config');
            },
          },
        ],
      });
      const session = TestBed.inject(AuthSession);

      await session.ready();

      expect(session.status()).toBe('signedOut');
      expect(session.user()).toBeNull();
      await expect(session.signIn('a@b.c', 'pw')).resolves.toBe('unknown');
      await expect(session.signInWithGoogle()).resolves.toBe('unknown');
    });
  });

  it('stays loading until the first token state arrives', () => {
    const session = createSession();

    expect(session.status()).toBe('loading');
  });

  it('reports signedOut when no user is restored', async () => {
    const session = createSession();
    gateway.emit(null);

    await session.ready();

    expect(session.status()).toBe('signedOut');
    expect(session.user()).toBeNull();
  });

  it('restores a user with a valid role claim and stores the verified role', async () => {
    gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('headJudge'));
    const session = createSession();
    gateway.emit(judgeUser);

    await session.ready();

    expect(session.status()).toBe('signedIn');
    expect(session.user()).toEqual({
      uid: 'u1',
      email: 'judge@example.com',
      displayName: 'Jane Judge',
      role: 'headJudge',
    });
    expect(localStorage.getItem('erc.role.u1')).toBe('headJudge');
  });

  it('treats an invalid role claim as no role and removes the stored role', async () => {
    localStorage.setItem('erc.role.u1', 'judge');
    gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('admin'));
    const session = createSession();
    gateway.emit(judgeUser);

    await session.ready();

    expect(session.status()).toBe('signedIn');
    expect(session.user()?.role).toBeNull();
    expect(localStorage.getItem('erc.role.u1')).toBeNull();
  });

  describe('offline role fallback', () => {
    it('keeps the stored role when the token read fails on the network', async () => {
      localStorage.setItem('erc.role.u1', 'taskMainJudge');
      gateway.getIdTokenResult.mockRejectedValue(authError('auth/network-request-failed'));
      const session = createSession();
      gateway.emit(judgeUser);

      await session.ready();

      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBe('taskMainJudge');
    });

    it('needs a connection when there is no stored role, and retries when back online', async () => {
      gateway.getIdTokenResult.mockRejectedValueOnce(authError('auth/network-request-failed'));
      const session = createSession();
      gateway.emit(judgeUser);

      await session.ready();

      expect(session.status()).toBe('needsConnection');
      expect(session.user()?.role).toBeNull();

      gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
      window.dispatchEvent(new Event('online'));
      await session.ready();

      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBe('judge');
      expect(localStorage.getItem('erc.role.u1')).toBe('judge');
    });

    it('retries when the page becomes visible again, even without an online event', async () => {
      gateway.getIdTokenResult.mockRejectedValueOnce(authError('auth/network-request-failed'));
      const session = createSession();
      gateway.emit(judgeUser);
      await session.ready();
      expect(session.status()).toBe('needsConnection');

      gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
      document.dispatchEvent(new Event('visibilitychange'));
      await session.ready();

      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBe('judge');
    });

    it('ignores a stored value that is not a valid role', async () => {
      localStorage.setItem('erc.role.u1', 'admin');
      gateway.getIdTokenResult.mockRejectedValue(authError('auth/network-request-failed'));
      const session = createSession();
      gateway.emit(judgeUser);

      await session.ready();

      expect(session.status()).toBe('needsConnection');
    });

    it('drops the role on any other token error', async () => {
      const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      localStorage.setItem('erc.role.u1', 'judge');
      const error = authError('auth/user-token-expired');
      gateway.getIdTokenResult.mockRejectedValue(error);
      const session = createSession();
      gateway.emit(judgeUser);

      await session.ready();

      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBeNull();
      expect(logError).toHaveBeenCalledWith('AuthSession role lookup failed', error);
      logError.mockRestore();
    });

    it('behaves as "no stored role" when storage is unavailable', async () => {
      const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      gateway.getIdTokenResult.mockRejectedValue(authError('auth/network-request-failed'));
      const session = createSession();
      gateway.emit(judgeUser);

      await session.ready();

      expect(session.status()).toBe('needsConnection');
      getItem.mockRestore();
    });
  });

  describe('signIn', () => {
    it('resolves the role before returning ok', async () => {
      gateway.signIn.mockResolvedValue(judgeUser);
      gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
      const session = createSession();
      gateway.emit(null);
      await session.ready();

      await expect(session.signIn('judge@example.com', 'secret')).resolves.toBe('ok');

      expect(gateway.signIn).toHaveBeenCalledWith('judge@example.com', 'secret');
      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBe('judge');
    });

    it.each([
      ['auth/invalid-credential', 'invalidCredentials'],
      ['auth/wrong-password', 'invalidCredentials'],
      ['auth/user-not-found', 'invalidCredentials'],
      ['auth/network-request-failed', 'offline'],
      ['auth/too-many-requests', 'tooManyAttempts'],
      ['auth/internal-error', 'unknown'],
    ])('maps %s to %s', async (code, expected) => {
      gateway.signIn.mockRejectedValue(authError(code));
      const session = createSession();

      await expect(session.signIn('judge@example.com', 'secret')).resolves.toBe(expected);
    });

    it('maps a non-Firebase error to unknown', async () => {
      gateway.signIn.mockRejectedValue('boom');
      const session = createSession();

      await expect(session.signIn('judge@example.com', 'secret')).resolves.toBe('unknown');
    });
  });

  describe('signInWithGoogle', () => {
    it('resolves the role before returning ok', async () => {
      gateway.signInWithGoogle.mockResolvedValue(judgeUser);
      gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
      const session = createSession();
      gateway.emit(null);
      await session.ready();

      await expect(session.signInWithGoogle()).resolves.toBe('ok');

      expect(gateway.signInWithGoogle).toHaveBeenCalled();
      expect(gateway.signIn).not.toHaveBeenCalled();
      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBe('judge');
    });

    it('signs in an account without a role claim with no role', async () => {
      gateway.signInWithGoogle.mockResolvedValue(judgeUser);
      gateway.getIdTokenResult.mockResolvedValue(tokenWithRole(undefined));
      const session = createSession();

      await expect(session.signInWithGoogle()).resolves.toBe('ok');

      expect(session.status()).toBe('signedIn');
      expect(session.user()?.role).toBeNull();
    });

    it.each([
      ['auth/admin-restricted-operation', 'notInvited'],
      ['auth/popup-closed-by-user', 'cancelled'],
      ['auth/cancelled-popup-request', 'cancelled'],
      ['auth/popup-blocked', 'popupBlocked'],
      ['auth/network-request-failed', 'offline'],
      ['auth/too-many-requests', 'tooManyAttempts'],
      ['auth/internal-error', 'unknown'],
    ])('maps %s to %s', async (code, expected) => {
      gateway.signInWithGoogle.mockRejectedValue(authError(code));
      const session = createSession();

      await expect(session.signInWithGoogle()).resolves.toBe(expected);
      expect(session.user()).toBeNull();
    });
  });

  it('signOut clears the stored role and reports signedOut', async () => {
    gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
    const session = createSession();
    gateway.emit(judgeUser);
    await session.ready();
    expect(localStorage.getItem('erc.role.u1')).toBe('judge');

    await session.signOut();

    expect(gateway.signOut).toHaveBeenCalled();
    expect(localStorage.getItem('erc.role.u1')).toBeNull();
    expect(session.status()).toBe('signedOut');
    expect(session.user()).toBeNull();
  });

  it('reports a session that ended without signOut, until the next sign-in', async () => {
    gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
    const session = createSession();
    gateway.emit(null);
    expect(session.ended()).toBe(false);

    gateway.emit(judgeUser);
    await session.ready();
    gateway.emit(null);
    await session.ready();
    expect(session.ended()).toBe(true);
    expect(session.status()).toBe('signedOut');

    gateway.emit(judgeUser);
    expect(session.ended()).toBe(false);
  });

  it('reports a session that ended while the app was closed, once', async () => {
    localStorage.setItem('erc.role.u1', 'judge');
    const session = createSession();
    gateway.emit(null);
    await session.ready();

    expect(session.ended()).toBe(true);
    expect(localStorage.getItem('erc.role.u1')).toBeNull();
  });

  it('does not report the judge signing out as an ended session', async () => {
    gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
    gateway.signOut.mockImplementation(async () => gateway.emit(null));
    const session = createSession();
    gateway.emit(judgeUser);
    await session.ready();

    await session.signOut();

    expect(session.ended()).toBe(false);
  });

  it('does not restore the stored role when a token lookup finishes after signOut', async () => {
    gateway.getIdTokenResult.mockResolvedValue(tokenWithRole('judge'));
    const session = createSession();
    gateway.emit(judgeUser);
    await session.ready();

    let finishLookup: (token: IdTokenResult) => void = () => undefined;
    gateway.getIdTokenResult.mockImplementationOnce(
      () => new Promise<IdTokenResult>((resolve) => (finishLookup = resolve)),
    );
    gateway.emit(judgeUser);

    await session.signOut();
    finishLookup(tokenWithRole('judge'));
    await session.ready();

    expect(localStorage.getItem('erc.role.u1')).toBeNull();
    expect(session.status()).toBe('signedOut');
  });
});
