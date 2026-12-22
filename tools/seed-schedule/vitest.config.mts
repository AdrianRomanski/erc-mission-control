import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'seed-schedule',
    environment: 'node',
    include: ['*.spec.ts'],
    // One Firestore emulator instance is shared, so spec files must not clear each other's data.
    fileParallelism: false,
  },
});
