import { defineConfig } from 'vitest/config';
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import { assertIsolatedTestDatabase } from './src/config/test-database';

const localPath = resolve(__dirname, '.env');
const applicationUrl = process.env.DATABASE_URL || (existsSync(localPath) ? parse(readFileSync(localPath)).DATABASE_URL : undefined);
const testUrl = assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL, applicationUrl);
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testUrl;
for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'ACTIVATION_CODE_SALT', 'ACTIVATION_LEGACY_SALT']) {
  process.env[key] = randomBytes(32).toString('base64url');
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    fileParallelism: false,
    hookTimeout: 30000,
    testTimeout: 30000,
  },
});
