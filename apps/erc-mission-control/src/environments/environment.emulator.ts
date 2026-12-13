import { Environment } from './environment.model';

export const environment: Environment = {
  syncProbe: true,
  firestore: {
    firebase: {
      projectId: 'demo-erc-mission-control',
      apiKey: 'demo-key',
      appId: 'demo-app',
    },
    emulator: { host: '127.0.0.1', port: 8180 },
  },
};
