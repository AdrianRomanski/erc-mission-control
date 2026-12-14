import { Environment } from './environment.model';

/**
 * Production: the real `erc-mission-control` project. The Firebase web config is public by
 * design (see context/foundation/infrastructure.md); access is enforced by Auth and rules.
 */
export const environment: Environment = {
  syncProbe: false,
  firebase: {
    firebase: {
      apiKey: 'AIzaSyA6smq86EVxKc36VAxtd_2_G6AbjeFGaoI',
      authDomain: 'erc-mission-control.firebaseapp.com',
      projectId: 'erc-mission-control',
      storageBucket: 'erc-mission-control.firebasestorage.app',
      messagingSenderId: '616767265519',
      appId: '1:616767265519:web:0f206ce9f1f87efcd4991a',
    },
  },
};
