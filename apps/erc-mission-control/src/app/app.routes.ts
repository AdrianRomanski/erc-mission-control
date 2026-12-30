import { Route } from '@angular/router';
import { environment } from '../environments/environment';
import {
  signedInAsHeadJudge,
  signedInAsReviewer,
  signedInWithRole,
  signedInWithoutRole,
  signedOut,
} from './auth/auth.guards';
import type { CompetitionEdit } from './competition/competition-edit';
import { knownEditSection } from './competition/edit-sections';
import { kitchenSinkRoutes } from './kitchen-sink/kitchen-sink.routes';
import { syncProbeRoutes } from './sync-probe/sync-probe.routes';

export const appRoutes: Route[] = [
  // Test-only page for the offline sync e2e; registered only in the `emulator` build.
  ...(environment.syncProbe ? syncProbeRoutes : []),
  {
    path: 'login',
    canMatch: [signedOut],
    loadComponent: () => import('./login/login').then((m) => m.Login),
  },
  {
    path: 'no-access',
    canMatch: [signedInWithoutRole],
    loadComponent: () => import('./no-access/no-access').then((m) => m.NoAccess),
  },
  {
    path: '',
    pathMatch: 'full',
    canMatch: [signedInWithRole],
    loadComponent: () => import('./home/home').then((m) => m.Home),
  },
  {
    path: 'score/:editionId/:runId',
    canMatch: [signedInWithRole],
    loadComponent: () => import('./scoring/score-page').then((m) => m.ScorePage),
  },
  {
    path: 'qualification',
    canMatch: [signedInAsReviewer],
    loadComponent: () =>
      import('./qualification/qualification-page').then((m) => m.QualificationPage),
  },
  {
    path: 'judges',
    canMatch: [signedInAsHeadJudge],
    loadComponent: () => import('./judges/judges-page').then((m) => m.JudgesPage),
  },
  {
    path: 'competition/import',
    canMatch: [signedInAsHeadJudge],
    loadComponent: () =>
      import('./competition/competition-import').then((m) => m.CompetitionImport),
  },
  { path: 'competition/edit', pathMatch: 'full', redirectTo: 'competition/edit/teams' },
  {
    path: 'competition/edit/:section',
    canMatch: [signedInAsHeadJudge, knownEditSection],
    canDeactivate: [(page: CompetitionEdit) => page.canLeave()],
    loadComponent: () => import('./competition/competition-edit').then((m) => m.CompetitionEdit),
  },
  { path: 'competition/edit/:unknown', redirectTo: 'competition/edit/teams' },
  // Shared-component review page; non-empty only in the `development` and `emulator` builds.
  ...kitchenSinkRoutes,
  { path: '**', redirectTo: '' },
];
