import { defineConfig } from 'vitest/config';
// Offline mocked suites only. Never loads the database-backed test configuration.
export default defineConfig({ root: __dirname,
  test: { environment: 'node', include: ['tests/unit/expense*.test.ts'], fileParallelism: false } });
