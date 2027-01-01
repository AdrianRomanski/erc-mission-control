import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'agent-hooks',
    environment: 'node',
    include: ['*.test.ts'],
  },
});
