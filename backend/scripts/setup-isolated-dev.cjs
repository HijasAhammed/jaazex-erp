// Explicit operator setup. Creates fresh development objects only; never drops or resets.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, execFileSync } = require('node:child_process');
const { PrismaClient } = require('@prisma/client');
const { parse } = require('dotenv');
const { backendRoot, developmentFiles, validateDevelopmentConfig } = require('./isolated-dev-config.cjs');

const manifestPath = path.join(backendRoot, '.isolated-dev-manifest.local.json');
const identifier = value => {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(value)) throw new Error('Invalid generated identifier.');
  return '"' + value + '"';
};
function writeProtected(file, contents) {
  fs.closeSync(fs.openSync(file, 'wx', 0o600));
  if (process.platform === 'win32') {
    const sid = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'], { encoding: 'utf8', windowsHide: true }).trim();
    execFileSync('icacls.exe', [file, '/inheritance:r', '/grant:r', '*' + sid + ':(F)', '*S-1-5-18:(F)'], { stdio: 'pipe', windowsHide: true });
  }
  // No secret bytes are written until access restrictions succeed.
  fs.writeFileSync(file, contents, { mode: 0o600 });
}
function run(action) {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'isolated-dev.cjs'), action], {
    cwd: backendRoot, env: { ...process.env, NODE_ENV: 'development' }, stdio: 'inherit', windowsHide: true,
  });
  if (result.error || result.status !== 0) throw new Error('Guarded development setup command failed.');
}
async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== '--create-fresh' || process.env.NODE_ENV === 'production') {
    throw new Error('Explicit fresh local development setup is required.');
  }
  if ([...Object.values(developmentFiles), manifestPath].some(file => fs.existsSync(file))) {
    throw new Error('Development configuration already exists; nothing will be overwritten.');
  }
  const suffix = new Date().toISOString().slice(0, 10).replace(/-/g, '') + '_' + crypto.randomBytes(4).toString('hex');
  const databaseName = 'jaazex_erp_dev_' + suffix;
  const migrationRole = 'jaazex_dev_migrate_' + suffix;
  const runtimeRole = 'jaazex_dev_runtime_' + suffix;
  const randomSecret = () => crypto.randomBytes(32).toString('base64url');
  const adminConfig = parse(fs.readFileSync(path.join(backendRoot, '.env')));
  const adminUrl = new URL(adminConfig.DATABASE_URL);
  if (!['postgresql:', 'postgres:'].includes(adminUrl.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(adminUrl.hostname)) {
    throw new Error('Setup is restricted to local PostgreSQL.');
  }
  adminUrl.pathname = '/postgres'; adminUrl.search = '?schema=public';
  const runtimeUrl = new URL(adminUrl), migrationUrl = new URL(adminUrl);
  for (const url of [runtimeUrl, migrationUrl]) url.pathname = '/' + databaseName;
  runtimeUrl.username = runtimeRole; runtimeUrl.password = randomSecret();
  migrationUrl.username = migrationRole; migrationUrl.password = randomSecret();
  const common = { JAAZEX_ISOLATED_DEV: 'true', NODE_ENV: 'development', HOST: '127.0.0.1', PORT: '5100',
    API_PREFIX: '/api/v1', APP_NAME: 'Jaazex ERP Isolated Development', CORS_ORIGIN: 'http://127.0.0.1:3001',
    DEV_DATABASE_NAME: databaseName, DEV_RUNTIME_ROLE: runtimeRole, DEV_MIGRATION_ROLE: migrationRole,
    JWT_ACCESS_SECRET: randomSecret(), JWT_REFRESH_SECRET: randomSecret(), ACTIVATION_CODE_SALT: randomSecret(),
    JWT_ACCESS_EXPIRY: '15m', JWT_REFRESH_EXPIRY: '7d', LOG_LEVEL: 'info' };
  const runtime = validateDevelopmentConfig({ ...common, JAAZEX_DEV_MODE: 'runtime', DATABASE_URL: runtimeUrl.toString() }, 'runtime');
  const migration = validateDevelopmentConfig({ ...common, JAAZEX_DEV_MODE: 'migration', DATABASE_URL: migrationUrl.toString() }, 'migration');
  require('tsx/cjs/api').register();
  if (!require('../src/config/security.ts').securitySchema.safeParse(common).success) throw new Error('Generated secrets failed validation.');
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } }, log: [] });
  try {
    const existing = await admin.$queryRaw`SELECT datname FROM pg_database WHERE datname = ${databaseName}`;
    const roles = await admin.$queryRaw`SELECT rolname FROM pg_roles WHERE rolname IN (${runtimeRole}, ${migrationRole})`;
    if (existing.length || roles.length) throw new Error('Generated target already exists.');
    const serialize = config => Object.entries(config).map(([key, value]) => key + '=' + JSON.stringify(value)).join('\n') + '\n';
    writeProtected(developmentFiles.runtime, serialize(runtime));
    writeProtected(developmentFiles.migration, serialize(migration));
    writeProtected(manifestPath, JSON.stringify({ databaseName, runtimeRole, migrationRole, status: 'prepared', createdAt: new Date().toISOString() }, null, 2) + '\n');
    await admin.$executeRawUnsafe("SET password_encryption = 'scram-sha-256'");
    for (const [role, password] of [[migrationRole, migrationUrl.password], [runtimeRole, runtimeUrl.password]]) {
      if (!/^[A-Za-z0-9_-]{40,}$/.test(password)) throw new Error('Invalid generated password.');
      await admin.$executeRawUnsafe(`CREATE ROLE ${identifier(role)} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${password}'`);
    }
    await admin.$executeRawUnsafe(`CREATE DATABASE ${identifier(databaseName)} OWNER ${identifier(migrationRole)} TEMPLATE template0`);
    await admin.$executeRawUnsafe(`REVOKE ALL ON DATABASE ${identifier(databaseName)} FROM PUBLIC`);
    await admin.$executeRawUnsafe(`GRANT CONNECT ON DATABASE ${identifier(databaseName)} TO ${identifier(runtimeRole)}`);
  } finally { await admin.$disconnect(); }
  run('migrate');
  run('seed');
  const owner = new PrismaClient({ datasources: { db: { url: migrationUrl.toString() } }, log: [] });
  try {
    const [{ database }] = await owner.$queryRaw`SELECT current_database() AS database`;
    if (database !== databaseName || !database.startsWith('jaazex_erp_dev_')) throw new Error('Grant target mismatch.');
    await owner.$executeRawUnsafe('REVOKE ALL ON SCHEMA public FROM PUBLIC');
    await owner.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${identifier(runtimeRole)}`);
    const tables = await owner.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    for (const { tablename } of tables) {
      if (!/^[A-Za-z_]+$/.test(tablename)) throw new Error('Unexpected table identifier.');
      if (tablename === '_prisma_migrations') continue;
      const table = 'public."' + tablename + '"';
      const grants = tablename === 'activation_bridge_policy' ? 'SELECT'
        : tablename === 'audit_logs' ? 'SELECT, INSERT' : 'SELECT, INSERT, UPDATE';
      await owner.$executeRawUnsafe(`GRANT ${grants} ON TABLE ${table} TO ${identifier(runtimeRole)}`);
    }
    for (const table of ['plan_modules', 'company_module_overrides', 'sales_order_lines', 'sales_invoice_lines', 'PurchaseOrderLine']) {
      await owner.$executeRawUnsafe(`GRANT DELETE ON TABLE public."${table}" TO ${identifier(runtimeRole)}`);
    }
    // Future tables get no implicit runtime grants: review each migration explicitly.
    await owner.$executeRawUnsafe('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC');
    const counts = await Promise.all([owner.user.count(), owner.company.count(), owner.activationCode.count(), owner.refreshToken.count(), owner.activationBridgePolicy.count()]);
    if (counts.some(count => count !== 0)) throw new Error('Fresh development environment unexpectedly contains customer records.');
  } finally { await owner.$disconnect(); }
  run('check');
  fs.writeFileSync(manifestPath, JSON.stringify({ databaseName, runtimeRole, migrationRole, status: 'verified', createdAt: new Date().toISOString(), referenceDataOnly: true }, null, 2) + '\n');
  console.log(JSON.stringify({ databaseName, runtimeRole, migrationRole, migrationsApplied: true, referenceDataSeeded: true,
    users: 0, companies: 0, activationRecords: 0, refreshTokens: 0, legacyBridgeConfigured: false,
    runtimeEnvironment: developmentFiles.runtime, migrationEnvironment: developmentFiles.migration }));
}
main().catch(() => {
  console.error('Fresh development setup stopped. Sensitive diagnostics suppressed. Existing objects were never reset or dropped; inspect protected local setup state before retrying.');
  process.exitCode = 1;
});
