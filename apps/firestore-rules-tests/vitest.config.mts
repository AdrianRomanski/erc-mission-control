import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'firestore-rules-tests',
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    // One emulator instance is shared, so spec files must not clear each other's data.
    fileParallelism: false,
  },
});
