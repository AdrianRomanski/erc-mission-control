import { InjectionToken, inject } from '@angular/core';
import { FIREBASE_APP, FIREBASE_CLIENT_CONFIG } from '@erc-mission-control/data-access';
import { Functions, connectFunctionsEmulator, getFunctions } from 'firebase/functions';

/** Where every function runs (apps/functions/src/global-options.ts). */
const REGION = 'europe-central2';

/**
 * The app's Cloud Functions client on the shared Firebase app. Requires `provideFirebaseClient` in
 * the app config. A secondary entry point, like FIRESTORE, so only the views that call a function
 * load `firebase/functions`.
 */
export const FUNCTIONS = new InjectionToken<Functions>('FUNCTIONS', {
  providedIn: 'root',
  factory: () => {
    const functions = getFunctions(inject(FIREBASE_APP), REGION);
    const emulator = inject(FIREBASE_CLIENT_CONFIG).emulators?.functions;
    if (emulator) {
      connectFunctionsEmulator(functions, emulator.host, emulator.port);
    }
    return functions;
  },
});
