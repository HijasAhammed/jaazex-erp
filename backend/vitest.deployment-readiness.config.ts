import { defineConfig } from 'vitest/config';

// Explicitly isolated from the database-backed default Vitest configuration.
export default defineConfig({
  root: __dirname,
  envDir: false,
  test: {
    environment: 'node',
    fileParallelism: false,
    include: ['tests/unit/deployment-readiness.test.ts', 'tests/unit/database-health-sanitization.test.ts'],
  },
});
