import { Route } from '@angular/router';

/** Kitchen-sink routes for the `development` and `emulator` builds; replaces `kitchen-sink.routes.ts`. */
export const kitchenSinkRoutes: Route[] = [
  {
    path: '__kitchen-sink',
    loadComponent: () => import('./kitchen-sink').then((m) => m.KitchenSink),
  },
];
