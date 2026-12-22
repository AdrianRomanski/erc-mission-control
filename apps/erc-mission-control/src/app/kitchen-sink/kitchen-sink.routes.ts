import { Route } from '@angular/router';

/**
 * Kitchen-sink routes for the default and production builds: none. The `development` and
 * `emulator` builds swap this file for `kitchen-sink.routes.emulator.ts` (fileReplacements in
 * project.json), so the page's lazy chunk never enters the production module graph. esbuild
 * discovers dynamic imports before dead-code elimination, so an environment flag alone would
 * still emit the chunk.
 */
export const kitchenSinkRoutes: Route[] = [];
