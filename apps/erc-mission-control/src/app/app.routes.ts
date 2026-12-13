import { Route } from '@angular/router';
import { environment } from '../environments/environment';
import { syncProbeRoutes } from './sync-probe/sync-probe.routes';

export const appRoutes: Route[] = [
  // Test-only page for the offline sync e2e; registered only in the `emulator` build.
  ...(environment.syncProbe ? syncProbeRoutes : []),
];
