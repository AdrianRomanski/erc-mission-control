import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { AuthSession } from './auth-session';

/** Matches only for a signed-in user with a valid role; everyone else goes to login or no-access. */
export const signedInWithRole: CanMatchFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ready();
  switch (session.status()) {
    case 'signedIn':
      return session.user()?.role ? true : router.createUrlTree(['/no-access']);
    case 'needsConnection':
      return router.createUrlTree(['/no-access']);
    default:
      return router.createUrlTree(['/login']);
  }
};

/** Matches only for the head judge; other judges go home. A UI hint: the rules check the claim. */
export const signedInAsHeadJudge: CanMatchFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ready();
  // Home sends signed-out users and users without a role on to the right page.
  return session.user()?.role === 'headJudge' ? true : router.createUrlTree(['/']);
};

/** Matches for task main judges and the head judge (qualification review, S-06). */
export const signedInAsReviewer: CanMatchFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ready();
  const role = session.user()?.role;
  return role === 'taskMainJudge' || role === 'headJudge' ? true : router.createUrlTree(['/']);
};

/** Matches for a signed-in user without a usable role (no claim, or not yet resolvable offline). */
export const signedInWithoutRole: CanMatchFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ready();
  switch (session.status()) {
    case 'signedIn':
      return session.user()?.role ? router.createUrlTree(['/']) : true;
    case 'needsConnection':
      return true;
    default:
      return router.createUrlTree(['/login']);
  }
};

/** Matches only for a signed-out visitor; a signed-in user goes home. */
export const signedOut: CanMatchFn = async () => {
  const session = inject(AuthSession);
  const router = inject(Router);
  await session.ready();
  return session.status() === 'signedOut' ? true : router.createUrlTree(['/']);
};
