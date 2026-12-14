import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'seed-judges',
    environment: 'node',
    include: ['*.spec.ts'],
    // One Auth emulator instance is shared, so spec files must not clear each other's users.
    fileParallelism: false,
  },
});
