import {
  EnvironmentProviders,
  InjectionToken,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import { FirebaseOptions, initializeApp } from 'firebase/app';
import {
  Firestore,
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

export interface FirestoreClientConfig {
  firebase: FirebaseOptions;
  emulator?: { host: string; port: number };
}

export const FIRESTORE_CLIENT_CONFIG = new InjectionToken<FirestoreClientConfig>(
  'FIRESTORE_CLIENT_CONFIG',
);

/**
 * The app's single Firestore instance, created lazily on first injection with the
 * persistent offline cache. Requires `provideFirestoreClient` in the app config.
 */
export const FIRESTORE = new InjectionToken<Firestore>('FIRESTORE', {
  providedIn: 'root',
  factory: () => createFirestore(inject(FIRESTORE_CLIENT_CONFIG)),
});

export function provideFirestoreClient(config: FirestoreClientConfig): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: FIRESTORE_CLIENT_CONFIG, useValue: config }]);
}

function createFirestore(config: FirestoreClientConfig): Firestore {
  const app = initializeApp(config.firebase);
  const firestore = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (config.emulator) {
    connectFirestoreEmulator(firestore, config.emulator.host, config.emulator.port);
  }
  return firestore;
}
