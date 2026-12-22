import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'ui-literals',
    environment: 'node',
    include: ['*.spec.ts'],
  },
});
