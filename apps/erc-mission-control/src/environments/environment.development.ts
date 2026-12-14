import { Environment } from './environment.model';

/** `nx serve` (development build): the default local emulators from firebase.json. */
export const environment: Environment = {
  syncProbe: false,
  firebase: {
    firebase: {
      projectId: 'demo-erc-mission-control',
      apiKey: 'demo-key',
      appId: 'demo-app',
    },
    emulators: {
      auth: { host: '127.0.0.1', port: 9099 },
      firestore: { host: '127.0.0.1', port: 8080 },
    },
  },
};
