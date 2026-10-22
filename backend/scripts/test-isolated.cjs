// Creates a fresh LOCAL test database. Never resets or drops any database.
const { PrismaClient } = require('@prisma/client');
const { parse } = require('dotenv');
const { readFileSync, existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');

async function main() {
  const file = resolve(__dirname, '../.env');
  const applicationUrl = process.env.DATABASE_URL || (existsSync(file) ? parse(readFileSync(file)).DATABASE_URL : undefined);
  if (!applicationUrl) throw new Error('Configure local DATABASE_URL first.');
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL || applicationUrl;
  const target = new URL(adminUrl);
  if (
  !['postgresql:', 'postgres:'].includes(target.protocol) ||
  target.hostname !== '127.0.0.1' ||
  target.port !== '55432' ||
  target.pathname !== '/jaazex_int_20261022' ||
  target.username !== 'jaazex_test' ||
  target.searchParams.get('schema') !== 'public'
) {
  throw new Error(
    'STOP: Integration testing is restricted to the isolated Jaazex Docker PostgreSQL database.'
  );
}
  const name = `jaazex_erp_test_${Date.now()}_${randomBytes(4).toString('hex')}`;
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl } } });
  try { await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`); }
  finally { await admin.$disconnect(); }
  target.pathname = '/' + name;
  target.search = '?schema=public';
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: applicationUrl, TEST_DATABASE_URL: target.toString() };
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'ACTIVATION_CODE_SALT']) env[key] = randomBytes(32).toString('base64url');
  console.log(`Isolated database created: ${name}. Retained for inspection; no existing records changed.`);
  const run = (entry, args, commandEnv = env) => {
    const result = spawnSync(process.execPath, [require.resolve(entry), ...args], { cwd: resolve(__dirname, '..'), env: commandEnv, stdio: 'inherit' });
    if (result.error || result.status !== 0) throw new Error('Isolated verification command failed. Database retained.');
  };
  run('prisma/build/index.js', ['migrate', 'deploy'], { ...env, DATABASE_URL: target.toString() });
  run('vitest/vitest.mjs', ['run', ...process.argv.slice(2)]);
}
main().catch(() => { console.error('Isolated verification failed. Check PostgreSQL availability, database-creation permissions and the command output. No database was reset or dropped.'); process.exitCode = 1; });
