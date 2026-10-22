import { defineConfig } from 'vitest/config';

// Deliberately independent of vitest.config.ts: no dotenv, credentials or DB setup.
export default defineConfig({
  root: __dirname,
  test: {
    environment: 'node',
    include: ['tests/unit/refresh-rotation.unit.test.ts'],
    fileParallelism: false,
  },
});
