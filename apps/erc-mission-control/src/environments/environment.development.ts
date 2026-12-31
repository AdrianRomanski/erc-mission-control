import { Environment } from './environment.model';

/** `nx serve` (development build): the default local emulators from firebase.json. */
export const environment: Environment = {
  syncProbe: false,
  serviceWorker: false,
  firebase: {
    firebase: {
      projectId: 'demo-erc-mission-control',
      apiKey: 'demo-key',
      appId: 'demo-app',
      // Required by the SDK for popup sign-in; with the Auth emulator the popup is served by
      // the emulator, so this host is never contacted.
      authDomain: 'demo-erc-mission-control.firebaseapp.com',
    },
    emulators: {
      auth: { host: '127.0.0.1', port: 9099 },
      firestore: { host: '127.0.0.1', port: 8080 },
      functions: { host: '127.0.0.1', port: 5001 },
    },
  },
};
