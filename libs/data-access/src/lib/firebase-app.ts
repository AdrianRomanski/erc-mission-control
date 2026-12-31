import {
  EnvironmentProviders,
  InjectionToken,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import { FirebaseApp, FirebaseOptions, initializeApp } from 'firebase/app';

export interface EmulatorAddress {
  host: string;
  port: number;
}

export interface FirebaseClientConfig {
  firebase: FirebaseOptions;
  /** Local emulator addresses; each configured service connects to its emulator. */
  emulators?: {
    auth?: EmulatorAddress;
    firestore?: EmulatorAddress;
    functions?: EmulatorAddress;
  };
}

export const FIREBASE_CLIENT_CONFIG = new InjectionToken<FirebaseClientConfig>(
  'FIREBASE_CLIENT_CONFIG',
);

/**
 * The app's single Firebase app, created lazily on first injection and shared by Auth
 * and Firestore. Requires `provideFirebaseClient` in the app config.
 */
export const FIREBASE_APP = new InjectionToken<FirebaseApp>('FIREBASE_APP', {
  providedIn: 'root',
  factory: () => initializeApp(inject(FIREBASE_CLIENT_CONFIG).firebase),
});

export function provideFirebaseClient(config: FirebaseClientConfig): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: FIREBASE_CLIENT_CONFIG, useValue: config }]);
}
