import { FirebaseClientConfig } from '@erc-mission-control/data-access';

/** Shape shared by every environment file (swapped via fileReplacements). */
export interface Environment {
  /** Registers the test-only `/__sync-probe` route. */
  syncProbe: boolean;
  /** Opens the app without a network; needs `serviceWorker` in the build's configuration too. */
  serviceWorker: boolean;
  /** Firebase client config (app, Auth, Firestore); `null` leaves Firebase unprovided. */
  firebase: FirebaseClientConfig | null;
}
