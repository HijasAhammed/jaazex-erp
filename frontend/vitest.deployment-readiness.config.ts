import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: __dirname,
  envDir: false,
  esbuild: { jsx: 'automatic' },
  test: { environment: 'node', include: ['tests/health-readiness.test.tsx', 'tests/health-service.test.ts'] },
});
