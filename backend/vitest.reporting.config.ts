import { defineConfig } from 'vitest/config';
export default defineConfig({ root: __dirname, envDir: false, test: {
  environment: 'node', fileParallelism: false,
  include: ['tests/unit/report-unit.test.ts', 'tests/unit/report-authorization.test.ts', 'tests/unit/report-tenant-queries.test.ts', 'tests/unit/report-correctness.test.ts'],
} });
