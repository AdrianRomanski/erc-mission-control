import { Environment } from './environment.model';

export const environment: Environment = {
  syncProbe: true,
  firebase: {
    firebase: {
      projectId: 'demo-erc-mission-control',
      apiKey: 'demo-key',
      appId: 'demo-app',
    },
    emulators: {
      auth: { host: '127.0.0.1', port: 9190 },
      firestore: { host: '127.0.0.1', port: 8180 },
    },
  },
};
