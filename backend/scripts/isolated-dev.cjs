const path = require('node:path');
const { spawn } = require('node:child_process');
const { PrismaClient } = require('@prisma/client');
const { loadDevelopmentConfig, backendRoot } = require('./isolated-dev-config.cjs');
const { formatDevelopmentFailure } = require('./isolated-dev-diagnostics.cjs');
const { assertOwnerBootstrapAuthorization } = require('./owner-bootstrap-authorization.cjs');
let failureStage = 'command arguments';
const reportStage = stage => { failureStage = stage; };

async function verifyDatabase(config, mode) {
  const db = new PrismaClient({ datasources: { db: { url: config.DATABASE_URL } }, log: [] });
  try {
    const [actual] = await db.$queryRaw`
      SELECT current_database() AS database, current_user AS role,
        r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication, r.rolbypassrls,
        pg_has_role(current_user, d.datdba, 'MEMBER') AS owns_database,
        EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid) AS has_memberships
      FROM pg_roles r JOIN pg_database d ON d.datname = current_database() WHERE r.rolname = current_user`;
    const expectedRole = config[mode === 'runtime' ? 'DEV_RUNTIME_ROLE' : 'DEV_MIGRATION_ROLE'];
    if (!actual || actual.database !== config.DEV_DATABASE_NAME || actual.role !== expectedRole
      || actual.rolsuper || actual.rolcreatedb || actual.rolcreaterole || actual.rolreplication || actual.rolbypassrls
      || actual.has_memberships || actual.owns_database !== (mode === 'migration')) {
      throw new Error('Database identity or privileges do not match isolated development.');
    }
    if (mode === 'runtime') {
      const [schema] = await db.$queryRaw`
        SELECT to_regclass('public.security_rate_limits') IS NOT NULL AS limiter,
          to_regclass('public.activation_bridge_policy') IS NOT NULL AS bridge,
          has_schema_privilege(current_user, 'public', 'CREATE') AS can_create`;
      if (!schema.limiter || !schema.bridge || schema.can_create) throw new Error('Development schema is missing or runtime has DDL privileges.');
      if (await db.activationBridgePolicy.count()) throw new Error('Legacy bridge must remain unconfigured in development.');
    }
  } finally { await db.$disconnect(); }
}

function child(entry, args, environment, cwd) {
  return new Promise((resolve, reject) => {
    const processChild = spawn(process.execPath, [entry, ...args], { cwd, env: environment, stdio: 'inherit', windowsHide: true });
    const interrupt = () => processChild.kill('SIGINT');
    const terminate = () => processChild.kill('SIGTERM');
    process.on('SIGINT', interrupt); process.on('SIGTERM', terminate);
    const cleanup = () => { process.off('SIGINT', interrupt); process.off('SIGTERM', terminate); };
    processChild.once('error', () => { cleanup(); reject(new Error('Development child process failed.')); });
    processChild.once('exit', code => { cleanup(); code === 0 || code === null ? resolve() : reject(new Error('Development command failed.')); });
  });
}

function parseDevelopmentCommand(argv, environment = process.env) {
  const [action, ...args] = argv;
  if (!['backend', 'frontend', 'migrate', 'seed', 'check', 'owner'].includes(action)
    || (action !== 'owner' && args.length) || environment.NODE_ENV === 'production') {
    throw new Error('Use an explicit isolated development command outside production.');
  }
  if (action === 'owner') assertOwnerBootstrapAuthorization(args, environment);
  return { action, args };
}

function buildDevelopmentEnvironment(config, inherited = process.env) {
  const environment = { ...inherited, ...config };
  // Bootstrap authorization comes only from the operator's current process,
  // never from a configuration file that grants or overrides that approval.
  if (inherited.OWNER_BOOTSTRAP_AUTHORIZED === undefined) delete environment.OWNER_BOOTSTRAP_AUTHORIZED;
  else environment.OWNER_BOOTSTRAP_AUTHORIZED = inherited.OWNER_BOOTSTRAP_AUTHORIZED;
  delete environment.ACTIVATION_LEGACY_SALT;
  delete environment.ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED;
  delete environment.TEST_DATABASE_URL;
  delete environment.TEST_DATABASE_ADMIN_URL;
  return environment;
}

async function main() {
  const { action, args } = parseDevelopmentCommand(process.argv.slice(2));
  reportStage('TypeScript loader');
  require('tsx/cjs/api').register();
  if (action === 'owner') {
    reportStage('owner arguments');
    // This module imports no application configuration or database at load time.
    const { parseOwnerArgs } = require('../src/scripts/provision-owner.ts');
    const owner = parseOwnerArgs(args);
    if (!owner.email || !owner.fullName) throw new Error('Provide --email and --name explicitly.');
  }
  const mode = ['migrate', 'seed'].includes(action) ? 'migration' : 'runtime';
  reportStage('configuration loading');
  const config = loadDevelopmentConfig(mode);
  reportStage('secret validation');
  const { securitySchema } = require('../src/config/security.ts');
  if (!securitySchema.safeParse(config).success) throw new Error('Development secrets failed security validation.');
  if (action === 'frontend') {
    reportStage('frontend startup');
    // Vite receives public routing settings, never database/JWT credentials.
    const publicEnvironment = { ...process.env, NODE_ENV: 'development', JAAZEX_ISOLATED_DEV: 'true', VITE_API_URL: 'http://127.0.0.1:5100/api/v1' };
    for (const key of Object.keys(publicEnvironment)) {
      if (/SECRET|SALT|DATABASE_URL|PASSWORD|TOKEN|CREDENTIAL|JAAZEX_DEV_MODE|DEV_.*ROLE|DEV_DATABASE_NAME|CUTOVER/i.test(key)) delete publicEnvironment[key];
    }
    for (const key of Object.keys(process.env)) if (!(key in publicEnvironment)) delete process.env[key];
    Object.assign(process.env, publicEnvironment);
    const { createServer } = await import('vite');
    const vite = await createServer({ root: path.resolve(backendRoot, '../frontend'),
      server: { host: '127.0.0.1', port: 3001, strictPort: true } });
    await vite.listen();
    vite.printUrls();
    const stop = async () => { await vite.close(); process.exit(0); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    return;
  }
  reportStage('database preflight');
  await verifyDatabase(config, mode); // Mandatory before any migration, seed or server startup.
  if (action === 'check') { console.log('Isolated runtime database, privileges, schema and disabled legacy bridge verified.'); return; }
  reportStage('environment loading');
  const environment = buildDevelopmentEnvironment(config);
  if (action === 'migrate') {
    reportStage('migration');
    await child(require.resolve('prisma/build/index.js'), ['migrate', 'deploy'], environment, backendRoot);
  } else {
    // tsx registers TypeScript in this same process; Ctrl+C stops the backend directly.
    Object.assign(process.env, environment);
    delete process.env.ACTIVATION_LEGACY_SALT;
    delete process.env.ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED;
    delete process.env.TEST_DATABASE_URL;
    delete process.env.TEST_DATABASE_ADMIN_URL;
    if (action === 'owner') {
      await require('../src/scripts/provision-owner.ts').provisionOwner(args, reportStage);
    } else {
      reportStage(action === 'seed' ? 'reference seed' : 'server startup');
      require(action === 'seed' ? '../prisma/seed.ts' : '../src/server.ts');
    }
  }
}

if (require.main === module) main().catch(error => {
  console.error(formatDevelopmentFailure(failureStage, error));
  process.exitCode = 1;
});
module.exports = { verifyDatabase, parseDevelopmentCommand, buildDevelopmentEnvironment };
