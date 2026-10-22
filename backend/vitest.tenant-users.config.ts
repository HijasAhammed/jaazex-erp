import { defineConfig } from 'vitest/config';

// Database-independent only: no dotenv, database setup, migrations or application bootstrap.
export default defineConfig({
  root: __dirname,
  test: { environment: 'node', include: ['tests/unit/tenant-users*.test.ts'], fileParallelism: false },
});
