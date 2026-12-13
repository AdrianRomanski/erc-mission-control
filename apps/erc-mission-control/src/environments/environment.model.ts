import { FirestoreClientConfig } from '@erc-mission-control/data-access';

/** Shape shared by every environment file (swapped via fileReplacements). */
export interface Environment {
  /** Registers the test-only `/__sync-probe` route. */
  syncProbe: boolean;
  /** Firestore client config; `null` leaves Firestore unprovided. */
  firestore: FirestoreClientConfig | null;
}
