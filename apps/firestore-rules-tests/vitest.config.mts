import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const DATA_ACCESS = resolve(import.meta.dirname, '../../libs/data-access');

export default defineConfig({
  root: import.meta.dirname,
  resolve: {
    // For the app's gateways. The first match wins, and the shorter path also matches the longer one.
    alias: {
      '@erc-mission-control/data-access/firestore': `${DATA_ACCESS}/firestore/src/index.ts`,
      '@erc-mission-control/data-access': `${DATA_ACCESS}/src/index.ts`,
    },
  },
  test: {
    name: 'firestore-rules-tests',
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // One emulator instance is shared, so spec files must not clear each other's data.
    fileParallelism: false,
  },
});
