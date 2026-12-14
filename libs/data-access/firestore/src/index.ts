import { InjectionToken, inject } from '@angular/core';
import { FIREBASE_APP, FIREBASE_CLIENT_CONFIG } from '@erc-mission-control/data-access';
import {
  Firestore,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

/**
 * The app's single Firestore instance on the shared Firebase app, created lazily on first
 * injection with the persistent offline cache. Requires `provideFirebaseClient` in the app
 * config. Lives in a secondary entry point so `firebase/firestore` stays out of any bundle
 * that only needs the app or Auth.
 */
export const FIRESTORE = new InjectionToken<Firestore>('FIRESTORE', {
  providedIn: 'root',
  factory: () => {
    const firestore = initializeFirestore(inject(FIREBASE_APP), {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
    const emulator = inject(FIREBASE_CLIENT_CONFIG).emulators?.firestore;
    if (emulator) {
      connectFirestoreEmulator(firestore, emulator.host, emulator.port);
    }
    return firestore;
  },
});
