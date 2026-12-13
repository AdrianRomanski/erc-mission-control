import { Route } from '@angular/router';

/**
 * Probe routes for the default and production builds: none. The `emulator` build swaps
 * this file for `sync-probe.routes.emulator.ts` (fileReplacements in project.json), so the
 * probe's lazy chunk never enters the production module graph. esbuild discovers dynamic
 * imports before dead-code elimination, so an `environment.syncProbe` check alone would
 * still emit the chunk.
 */
export const syncProbeRoutes: Route[] = [];
