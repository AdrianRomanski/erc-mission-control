import { Environment } from './environment.model';

export const environment: Environment = {
  syncProbe: true,
  serviceWorker: true,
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
      auth: { host: '127.0.0.1', port: 9190 },
      firestore: { host: '127.0.0.1', port: 8180 },
      functions: { host: '127.0.0.1', port: 5190 },
    },
  },
};
