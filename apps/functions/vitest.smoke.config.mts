import { defineConfig } from 'vitest/config';

// Runs inside `firebase emulators:exec` (see the `emulator-smoke` target), against the built bundle.
export default defineConfig({
  root: import.meta.dirname,
  test: {
    name: 'functions-smoke',
    environment: 'node',
    include: ['smoke/**/*.spec.ts'],
  },
});
