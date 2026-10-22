import { defineConfig } from 'vitest/config';

// Pure offline unit test config: no dotenv, credentials, or DB required.
export default defineConfig({
  root: __dirname,
  test: {
    environment: 'node',
    include: [
      'tests/unit/invoice-pdf.test.ts',
      'tests/unit/quotation-unit.test.ts',
    ],
    fileParallelism: false,
  },
});

