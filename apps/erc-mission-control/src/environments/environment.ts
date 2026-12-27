import { Environment } from './environment.model';

/**
 * Production: the real `erc-mission-control` project. The Firebase web config is public by
 * design (see context/foundation/infrastructure.md); access is enforced by Auth and rules.
 */
export const environment: Environment = {
  syncProbe: false,
  serviceWorker: true,
  firebase: {
    firebase: {
      apiKey: 'AIzaSyA6smq86EVxKc36VAxtd_2_G6AbjeFGaoI',
      // The app's own Hosting domain, so the Google popup's handler (/__/auth/handler) is
      // same-site and survives browsers that block third-party storage (mobile Safari).
      authDomain: 'erc-mission-control.web.app',
      projectId: 'erc-mission-control',
      storageBucket: 'erc-mission-control.firebasestorage.app',
      messagingSenderId: '616767265519',
      appId: '1:616767265519:web:0f206ce9f1f87efcd4991a',
    },
  },
};
