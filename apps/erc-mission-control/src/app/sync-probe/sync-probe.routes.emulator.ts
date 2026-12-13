import { Route } from '@angular/router';

/** Probe routes for the `emulator` build; replaces `sync-probe.routes.ts`. */
export const syncProbeRoutes: Route[] = [
  {
    path: '__sync-probe',
    loadComponent: () => import('./sync-probe').then((m) => m.SyncProbe),
  },
];
