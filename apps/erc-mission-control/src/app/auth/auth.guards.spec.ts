import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  CanMatchFn,
  PartialMatchRouteSnapshot,
  Route,
  Router,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { JudgeRole } from '@erc-mission-control/data-access';
import { AuthSession, AuthStatus, SessionUser } from './auth-session';
import {
  signedInAsHeadJudge,
  signedInWithRole,
  signedInWithoutRole,
  signedOut,
} from './auth.guards';

describe('auth guards', () => {
  const status = signal<AuthStatus>('loading');
  const user = signal<SessionUser | null>(null);
  const ready = vi.fn<() => Promise<void>>(async () => undefined);

  function setState(next: AuthStatus, role: JudgeRole | null = null): void {
    status.set(next);
    user.set(
      next === 'signedOut'
        ? null
        : { uid: 'u1', email: 'judge@example.com', displayName: null, role },
    );
  }

  async function run(guard: CanMatchFn): Promise<unknown> {
    const result = await TestBed.runInInjectionContext(() =>
      guard({} as Route, [], {} as PartialMatchRouteSnapshot),
    );
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;
  }

  beforeEach(() => {
    ready.mockClear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthSession, useValue: { status, user, ready } }],
    });
  });

  describe('signedInAsHeadJudge', () => {
    it('lets the head judge through', async () => {
      setState('signedIn', 'headJudge');
      await expect(run(signedInAsHeadJudge)).resolves.toBe(true);
      expect(ready).toHaveBeenCalled();
    });

    it.each(['judge', 'taskMainJudge', null] as const)('sends role %s home', async (role) => {
      setState('signedIn', role);
      await expect(run(signedInAsHeadJudge)).resolves.toBe('/');
    });

    it('sends a signed-out visitor home, which leads to login', async () => {
      setState('signedOut');
      await expect(run(signedInAsHeadJudge)).resolves.toBe('/');
    });
  });

  describe('signedInWithRole', () => {
    it('sends a signed-out visitor to /login', async () => {
      setState('signedOut');
      await expect(run(signedInWithRole)).resolves.toBe('/login');
      expect(ready).toHaveBeenCalled();
    });

    it('sends a user without a role to /no-access', async () => {
      setState('signedIn', null);
      await expect(run(signedInWithRole)).resolves.toBe('/no-access');
    });

    it('sends a user whose role needs a connection to /no-access', async () => {
      setState('needsConnection');
      await expect(run(signedInWithRole)).resolves.toBe('/no-access');
    });

    it('lets a user with a role through', async () => {
      setState('signedIn', 'judge');
      await expect(run(signedInWithRole)).resolves.toBe(true);
    });
  });

  describe('signedInWithoutRole', () => {
    it('sends a signed-out visitor to /login', async () => {
      setState('signedOut');
      await expect(run(signedInWithoutRole)).resolves.toBe('/login');
    });

    it('lets a user without a role through', async () => {
      setState('signedIn', null);
      await expect(run(signedInWithoutRole)).resolves.toBe(true);
    });

    it('lets a user whose role needs a connection through', async () => {
      setState('needsConnection');
      await expect(run(signedInWithoutRole)).resolves.toBe(true);
    });

    it('sends a user with a role home', async () => {
      setState('signedIn', 'headJudge');
      await expect(run(signedInWithoutRole)).resolves.toBe('/');
    });
  });

  describe('signedOut', () => {
    it('lets a signed-out visitor through', async () => {
      setState('signedOut');
      await expect(run(signedOut)).resolves.toBe(true);
    });

    it('sends a signed-in user home', async () => {
      setState('signedIn', 'judge');
      await expect(run(signedOut)).resolves.toBe('/');
    });

    it('sends a user without a role home (which routes on to /no-access)', async () => {
      setState('signedIn', null);
      await expect(run(signedOut)).resolves.toBe('/');
    });
  });
});
