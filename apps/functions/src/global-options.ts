import { setGlobalOptions } from 'firebase-functions/v2';

// Lives in its own module so main.ts can import it before any function module:
// imports are hoisted, so a setGlobalOptions call in main.ts itself would run
// after onRequest() had already captured the default region (us-central1).
setGlobalOptions({ region: 'europe-central2', maxInstances: 1 });
