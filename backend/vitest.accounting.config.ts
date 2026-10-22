import { defineConfig } from 'vitest/config';

// Pure offline unit test config: zero DB connections, zero env secrets, isolated mock execution.
export default defineConfig({
  root: __dirname,
  envDir: false,
  test: {
    environment: 'node',
    include: [
      'tests/unit/accounting-unit.test.ts',
      'tests/unit/accounting-audit.test.ts',
      'tests/unit/accounting-replay.test.ts',
      'tests/unit/invoice-pdf.test.ts',
      'tests/unit/quotation-unit.test.ts',
      'tests/unit/financial-report.test.ts',
    ],
    fileParallelism: false,
  },
});

