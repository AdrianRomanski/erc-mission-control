import { InjectionToken, inject } from '@angular/core';
import {
  Auth,
  browserLocalPersistence,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import { FIREBASE_APP, FIREBASE_CLIENT_CONFIG } from './firebase-app';

/**
 * The app's single Auth instance on the shared Firebase app, created lazily on first
 * injection. Sessions persist in IndexedDB (falling back to localStorage), so a signed-in
 * user survives reloads and restarts. Requires `provideFirebaseClient` in the app config.
 */
export const AUTH = new InjectionToken<Auth>('AUTH', {
  providedIn: 'root',
  factory: () => {
    const auth = initializeAuth(inject(FIREBASE_APP), {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
    const emulator = inject(FIREBASE_CLIENT_CONFIG).emulators?.auth;
    if (emulator) {
      connectAuthEmulator(auth, `http://${emulator.host}:${emulator.port}`, {
        disableWarnings: true,
      });
    }
    return auth;
  },
});
