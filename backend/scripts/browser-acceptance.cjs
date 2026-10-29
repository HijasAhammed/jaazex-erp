'use strict';
// Separate, opt-in disposable environment. Importing this module performs no I/O.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '../..');
const { validateLedgerSources } = require('./browser-ledger-sources.cjs');
const STORE = path.join(ROOT, 'node_modules/.cache/browser-acceptance.local');
const PIN = Object.freeze({ cluster: '7693253845535830348', host: '127.0.0.1', port: 5432, backend: 5101, frontend: 3002 });
const MIGRATIONS = Object.freeze({
  '20261005185020_init_foundation': '462bafeda06d186ce2e0fcda8ffb289d395d5d6d24e2c006aa253e29422f329a',
  '20261006151044_phase2_auth_security': '03de084c91e09de58110fd7474ce5b48b42a4f562fd209f72bd466d32cc78dce',
  '20261006180641_phase4a_saas_control_center': '17e39b266c67e03670dc04af92f454cf65830d837f0a218b52814cdbb2e69b95',
  '20261007114331_phase4b1_core_master_data': '2101f25b232ab4f3242b09c6c6ee374bd2491c35e4235af193a981c921d60d99',
  '20261007180657_phase4b2_inventory_warehousing': '1b7a959cbfb78c810c9b4903a6111b027fb549b630ac051dfb51f7a3d95863c1',
  '20261008154735_phase4b3_sales_invoices_payments': '6235a5c6c11ac0e2372ba3c83ce6b0bf05e48a3ebd4e540fc1ae5d1349a61e1c',
  '20261008163557_phase4c_tax_engine': '727d84c86bfef307d837847feec32abc6ecf6a2bee7785e802b2d5b98de75a7a',
  '20261009221823_add_purchasing_relations': 'df2a42299994f2cae5f2d3d5bbff3adf9de1eaf2eac1afae97e1d0828b28bc91',
  '20261012120000_security_migration_prerequisites': '4f88ac67fc1500cb2e84c3e63cb0569af8478d39b8bc880007eeacc52fd4618a',
  '20261013130000_po_goods_receiving': 'c0d8605bc59e74383aa8a30ce0e5264d353e3366490c4290d8642f05e0a9cf43',
  '20261013160000_supplier_invoice_drafts': 'c9c89aa8fb1ded6150a976d347ac53ec52d8f447409b8dd0a14e4c58f01c98e0',
  '20261013180000_tenant_user_permission_grants': '807a20d80964be4441d8e13c67a84d3082af49329712f5054a9d46ff9cdf034d',
  '20261013200000_supplier_payment_idempotency': '599fed40db2f38a77d0bd39311be2e7c08db1e394d3414f88fe8071f346e3141',
});
class GuardError extends Error { constructor(code) { super(code); this.safeCode = code; } }
const guard = (ok, code) => { if (!ok) throw new GuardError(code); };
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
function authorize(args, env) {
  guard(['prepare', 'backend', 'frontend', 'verify'].includes(args[0]), 'INVALID_COMMAND');
  guard(JSON.stringify(args.slice(1)) === JSON.stringify(args[0] === 'prepare' ? ['--confirm-new-disposable'] : []), 'EXPLICIT_COMMAND_REQUIRED');
  guard(env.JAAZEX_BROWSER_ACCEPTANCE_APPROVED === '4D-3G8-STAGE2', 'STAGE2_APPROVAL_REQUIRED');
  guard(!env.DATABASE_URL && !env.TEST_DATABASE_URL && !env.DIRECT_URL && !env.NODE_OPTIONS
    && !env.JAAZEX_ISOLATED_DEV && env.NODE_ENV !== 'production'
    && !Object.keys(env).some(k => /^PRISMA_.*(BINARY|LIBRARY|URL|SCHEMA)/.test(k)), 'UNEXPECTED_ENVIRONMENT');
  return args[0];
}
function adminURL(value) {
  let u; try { u = new URL(value); } catch { throw new GuardError('EXPLICIT_CATALOG_CREDENTIAL_REQUIRED'); }
  guard(['postgres:', 'postgresql:'].includes(u.protocol) && u.hostname === PIN.host && (u.port || '5432') === '5432'
    && u.pathname === '/postgres' && u.username === 'postgres' && u.password && !u.hash
    && [...u.searchParams.keys()].every(k => k === 'schema') && (u.searchParams.get('schema') || 'public') === 'public', 'INVALID_CATALOG_CREDENTIAL');
  return u;
}
function validName(name) { guard(/^jaazex_erp_test_[0-9]{13}_[a-f0-9]{8}$/.test(name), 'INVALID_NEW_DATABASE_NAME'); return name; }
function validateCheckpoint(c) {
  guard(c && c.version === 1 && c.state === 'ready' && c.cluster === PIN.cluster && c.host === PIN.host && c.port === PIN.port, 'INVALID_CHECKPOINT');
  validName(c.database);
  guard(/^[1-9][0-9]*$/.test(c.oid) && c.migrationRole === 'jzx_browser_m_' + c.database.slice(16)
    && c.runtimeRole === 'jzx_browser_r_' + c.database.slice(16) && c.baseline && Array.isArray(c.fixtures) && c.fixtures.length === 3, 'INVALID_CHECKPOINT_IDENTITY');
  guard(JSON.stringify(c.migrations) === JSON.stringify(MIGRATIONS), 'CHECKPOINT_MIGRATION_MISMATCH');
  guard(c.baseline.invariant && INVARIANTS.every(t => Number.isSafeInteger(c.baseline.invariant[t]?.count)
    && c.baseline.invariant[t].count >= 0 && /^[a-f0-9]{64}$/.test(c.baseline.invariant[t].hash))
    && Array.isArray(c.baseline.valuation) && c.baseline.valuation.every(v => /^[a-f0-9-]{36}$/.test(v.companyId)
      && ['INR', 'AED'].includes(v.currency) && /^\d+\.\d{2}$/.test(v.amount)), 'INVALID_CHECKPOINT_BASELINE');
  const ledger = c.baseline.ledger;
  guard(ledger && Number.isSafeInteger(ledger.journalCount) && ledger.journalCount >= 0
    && Number.isSafeInteger(ledger.postedCount) && ledger.postedCount >= 0
    && ledger.postedCount <= ledger.journalCount && Array.isArray(ledger.postedTotals)
    && ledger.postedTotals.every(v => /^[a-f0-9-]{36}$/.test(v.companyId)
      && ['INR', 'AED'].includes(v.currency) && /^(0|[1-9][0-9]*)\.\d{2}$/.test(v.amount)),
  'INVALID_CHECKPOINT_LEDGER');
  guard(c.fixtures.every(f => /^[a-f0-9-]{36}$/.test(f.companyId) && /^[a-f0-9-]{36}$/.test(f.userId)
    && ((f.country === 'INDIA' && f.currency === 'INR') || (f.country === 'UAE' && f.currency === 'AED'))), 'INVALID_CHECKPOINT_FIXTURES');
  return c;
}
function checkCluster(i) {
  guard(i.database === 'postgres' && i.role === 'postgres' && i.address === PIN.host && i.port === PIN.port
    && i.version >= 160000 && i.version < 170000 && i.cluster === PIN.cluster && i.superuser === true, 'CLUSTER_IDENTITY_MISMATCH');
}
function checkIdentity(i, c, role) {
  guard(i.database === c.database && String(i.oid) === c.oid && i.role === role, 'DATABASE_IDENTITY_MISMATCH');
}
function checkVacant(rows) { guard(Array.isArray(rows) && rows.length === 0, 'DATABASE_ALREADY_EXISTS'); }
function credentialFile(value) {
  guard(typeof value === 'string' && path.isAbsolute(value) && !/[\r\n\0]/.test(value), 'PROTECTED_CREDENTIAL_FILE_REQUIRED');
  return value;
}
function checkMigrations(rows) {
  guard(rows.length === 13 && rows.every(r => MIGRATIONS[r.migration_name] === r.checksum && r.completed && !r.rolled_back)
    && new Set(rows.map(r => r.migration_name)).size === 13, 'MIGRATION_STATE_MISMATCH');
}
function localMigrations() {
  const directory = path.join(ROOT, 'backend/prisma/migrations');
  const names = fs.readdirSync(directory).filter(n => fs.existsSync(path.join(directory, n, 'migration.sql'))).sort();
  guard(JSON.stringify(names) === JSON.stringify(Object.keys(MIGRATIONS)), 'UNEXPECTED_LOCAL_MIGRATION');
  for (const name of names) guard(hash(fs.readFileSync(path.join(directory, name, 'migration.sql'))) === MIGRATIONS[name], 'LOCAL_CHECKSUM_MISMATCH');
}
function safeEnvironment() {
  const env = {};
  for (const k of ['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'PATH', 'Path', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec', 'COMSPEC', 'PATHEXT']) if (process.env[k]) env[k] = process.env[k];
  return env;
}
function databaseURL(c, role, password) {
  guard(role === c.runtimeRole || role === c.migrationRole, 'ROLE_MISMATCH');
  validName(c.database);
  const u = new URL('postgresql://127.0.0.1:5432/postgres?schema=public');
  u.username = role; u.password = password; u.pathname = '/' + c.database;
  return u.toString();
}
function runtimeEnvironment(c, secrets) {
  validateCheckpoint(c);
  guard(secrets && ['access', 'refresh', 'salt', 'runtimePassword', 'migrationPassword', 'key'].every(k => /^[a-f0-9]{64}$/.test(secrets[k]))
    && new Set(Object.values(secrets)).size === Object.values(secrets).length, 'INVALID_PRIVATE_SECRETS');
  const url = databaseURL(c, c.runtimeRole, secrets.runtimePassword);
  return { ...safeEnvironment(), NODE_ENV: 'test', HOST: PIN.host, PORT: '5101', API_PREFIX: '/api/v1', CORS_ORIGIN: 'http://127.0.0.1:3002',
    DATABASE_URL: url, TEST_DATABASE_URL: url, JWT_ACCESS_SECRET: secrets.access, JWT_REFRESH_SECRET: secrets.refresh,
    ACTIVATION_CODE_SALT: secrets.salt, LOG_LEVEL: 'error' };
}
function frontendOptions() {
  return { root: path.join(ROOT, 'frontend'), configFile: false, envFile: false, server: {
    host: PIN.host, port: PIN.frontend, strictPort: true,
    fs: { allow: [path.join(ROOT, 'frontend'), path.join(ROOT, 'node_modules')], deny: ['**/.env', '**/.env.*', '**/.git/**', '**/*.pem', '**/*.key', '**/*.p12', '**/*.pfx', '**/*.crt', '**/*.cer', '**/*.credentials', '**/browser-acceptance.local/**', '**/.isolated-dev-manifest.local.json'] },
    proxy: { '/api': { target: 'http://127.0.0.1:5101', changeOrigin: true } },
  }, define: { 'import.meta.env.VITE_API_URL': JSON.stringify('http://127.0.0.1:5101/api/v1') }, cacheDir: path.join(STORE, 'vite-cache') };
}
function protectedPath(file, create = false) {
  if (create) fs.mkdirSync(file, { recursive: false, mode: 0o700 });
  guard(!fs.lstatSync(file).isSymbolicLink(), 'UNSAFE_PRIVATE_PATH');
  if (process.platform !== 'win32') { guard((fs.statSync(file).mode & 0o077) === 0, 'PRIVATE_ACCESS_REQUIRED'); return; }
  const literal = "'" + file.replace(/'/g, "''") + "'";
  // Only current Windows SID and SYSTEM; never shell-interpolate credential material.
  const code = `$p=${literal}; $me=[Security.Principal.WindowsIdentity]::GetCurrent().User; ` + (create
    ? `$acl=New-Object Security.AccessControl.DirectorySecurity; $acl.SetAccessRuleProtection($true,$false); foreach($sid in @($me,(New-Object Security.Principal.SecurityIdentifier 'S-1-5-18'))){$acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))}; Set-Acl -LiteralPath $p -AclObject $acl; ` : '')
    + `$a=Get-Acl -LiteralPath $p; if(!$a.AreAccessRulesProtected -and (Get-Item -LiteralPath $p).PSIsContainer){exit 1}; foreach($r in $a.Access){$s=$r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value; if($r.AccessControlType -eq 'Allow' -and $s -notin @($me.Value,'S-1-5-18')){exit 1}}`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { windowsHide: true, stdio: 'pipe', env: safeEnvironment() });
  guard(!result.error && result.status === 0, 'PRIVATE_ACCESS_REQUIRED');
}
function writePrivate(name, value) {
  fs.writeFileSync(path.join(STORE, name), JSON.stringify(value, null, 2), { flag: 'wx', mode: 0o600 });
  protectedPath(path.join(STORE, name));
}
function signed(c, key) { return { checkpoint: c, mac: crypto.createHmac('sha256', key).update(JSON.stringify(c)).digest('hex') }; }
function verifySigned(envelope, key) {
  guard(envelope && envelope.checkpoint && /^[a-f0-9]{64}$/.test(envelope.mac || ''), 'INVALID_CHECKPOINT_SIGNATURE');
  const expected = signed(envelope.checkpoint, key).mac;
  guard(crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(envelope.mac)), 'INVALID_CHECKPOINT_SIGNATURE');
  return validateCheckpoint(envelope.checkpoint);
}
function loadCheckpoint() {
  protectedPath(STORE);
  for (const name of ['secrets.json', 'checkpoint.json']) protectedPath(path.join(STORE, name));
  const secrets = JSON.parse(fs.readFileSync(path.join(STORE, 'secrets.json')));
  const c = verifySigned(JSON.parse(fs.readFileSync(path.join(STORE, 'checkpoint.json'))), secrets.key);
  runtimeEnvironment(c, secrets); return { c, secrets };
}
async function portFree(port) {
  await new Promise((resolve, reject) => { const server = net.createServer(); server.once('error', () => reject(new GuardError('TEST_PORT_UNAVAILABLE'))); server.listen(port, PIN.host, () => server.close(resolve)); });
}
function client(url) { const { PrismaClient } = require('@prisma/client'); return new PrismaClient({ datasources: { db: { url } }, log: [] }); }
async function catalog(env) {
  // Explicit file supplied by operator; no .env parsing, credential fallback or arbitrary target option.
  const file = credentialFile(env.JAAZEX_BROWSER_ADMIN_CREDENTIAL_FILE);
  protectedPath(file);
  const u = adminURL(JSON.parse(fs.readFileSync(file)).url);
  const db = client(u.toString());
  try {
    const [i] = await db.$queryRawUnsafe("SELECT current_database() database,current_user role,host(inet_server_addr()) address,inet_server_port() port,current_setting('server_version_num')::int version,p.system_identifier::text cluster,r.rolsuper superuser FROM pg_control_system() p JOIN pg_roles r ON r.rolname=current_user");
    checkCluster(i); return db;
  } catch (e) { await db.$disconnect(); throw e; }
}
async function target(db, c, role) {
  const [i] = await db.$queryRawUnsafe('SELECT current_database() database,current_user role,d.oid::text oid FROM pg_database d WHERE datname=current_database()');
  checkIdentity(i, c, role);
  const [r] = await db.$queryRawUnsafe('SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit,EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid) memberships FROM pg_roles WHERE rolname=current_user');
  guard(r && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole && !r.rolreplication && !r.rolbypassrls && !r.rolinherit && !r.memberships, 'UNEXPECTED_ROLE_AUTHORITY');
}
async function migrationState(db) {
  const rows = await db.$queryRawUnsafe('SELECT migration_name,checksum,finished_at IS NOT NULL completed,rolled_back_at IS NOT NULL rolled_back FROM "_prisma_migrations" ORDER BY migration_name');
  checkMigrations(rows);
}
const { validateLedgerSnapshot } = require('./browser-ledger-contract.cjs');
const INVARIANTS = ['inventory_stocks', 'stock_movements', 'PurchaseOrder', 'PurchaseOrderLine', 'GoodsReceipt', 'GoodsReceiptLine', 'roles', 'permissions', 'role_permissions', 'user_permission_grants'];
async function snapshot(tx) {
  const invariant = {};
  for (const table of INVARIANTS) {
    const rows = await tx.$queryRawUnsafe('SELECT * FROM "' + table + '" ORDER BY id');
    invariant[table] = { count: rows.length, hash: hash(JSON.stringify(rows)) };
  }
  const invoices = await tx.supplierInvoice.findMany({ orderBy: { id: 'asc' }, select: { id: true, companyId: true, supplierId: true, currency: true, status: true, totalAmount: true, paidAmount: true, balanceAmount: true, invoiceDate: true, dueDate: true } });
  const payments = await tx.supplierPayment.findMany({ orderBy: { id: 'asc' }, select: { id: true, companyId: true, supplierId: true, currency: true, supplierInvoiceId: true, amount: true, paymentDate: true } });
  const audits = await tx.auditLog.findMany({ select: { companyId: true, event: true, details: true } });
  guard(payments.every(p => invoices.some(i => i.id === p.supplierInvoiceId)), 'FINANCIAL_RECONCILIATION_FAILED');
  guard(payments.every(p => audits.filter(a => a.event === 'SUPPLIER_PAYMENT_RECORDED' && a.companyId === p.companyId
    && a.details?.paymentId === p.id && a.details?.invoiceId === p.supplierInvoiceId).length === 1), 'PAYMENT_AUDIT_RECONCILIATION_FAILED');
  for (const bill of invoices) {
    const entries = payments.filter(p => p.supplierInvoiceId === bill.id);
    guard(entries.every(p => p.companyId === bill.companyId && p.supplierId === bill.supplierId && p.currency === bill.currency && p.amount.gt(0)), 'FINANCIAL_RECONCILIATION_FAILED');
    const paid = entries.reduce((sum, p) => sum.add(p.amount), new (require('@prisma/client').Prisma.Decimal)(0));
    guard(bill.paidAmount.eq(paid) && bill.balanceAmount.eq(bill.totalAmount.sub(paid)) && bill.balanceAmount.gte(0), 'FINANCIAL_RECONCILIATION_FAILED');
    guard(['DRAFT', 'FINALIZED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'].includes(bill.status)
      && (bill.status !== 'PAID' || bill.balanceAmount.eq(0))
      && (bill.status !== 'PARTIALLY_PAID' || (paid.gt(0) && bill.balanceAmount.gt(0)))
      && (!['DRAFT', 'FINALIZED', 'CANCELLED'].includes(bill.status) || paid.eq(0)), 'FINANCIAL_STATUS_MISMATCH');
  }
  guard(payments.every(p => p.paymentDate.toISOString().endsWith('T00:00:00.000Z')), 'PAYMENT_BUSINESS_DATE_MISMATCH');
  const valuation = await tx.$queryRawUnsafe('SELECT s."companyId",c.currency,sum(s.quantity*s."averageCost")::numeric(20,2)::text amount FROM inventory_stocks s JOIN companies c ON c.id=s."companyId" GROUP BY s."companyId",c.currency ORDER BY s."companyId"');
  // The enclosing caller opens a read-only transaction. The validator
  // compares complete per-tenant ledger entries, accounts and existing audits.
  // Do not silently omit these models on an outdated database schema.
  const journals = await tx.journalEntry.findMany({
    orderBy: { id: 'asc' },
    include: { lines: { select: { accountId: true, debit: true, credit: true } } },
  });
  const sourceDocuments = {
    supplierInvoices: invoices,
    supplierPayments: payments,
    salesInvoices: await tx.salesInvoice.findMany({ select: {
      id: true, companyId: true, currency: true, status: true, totalAmount: true, invoiceDate: true, customerId: true,
    } }),
    customerPayments: await tx.customerPayment.findMany({ select: {
      id: true, companyId: true, currency: true, amount: true, paymentDate: true, salesInvoiceId: true, customerId: true,
    } }),
  };
  const ledgerSourceCheck = validateLedgerSources({ journals, sourceDocuments });
  const ledger = validateLedgerSnapshot({
    companies: await tx.company.findMany({ select: { id: true, currency: true } }),
    accounts: await tx.account.findMany({ select: { id: true, companyId: true, isGroup: true } }),
    journals,
    audits,
  });
  return { invariant, ledgerSourceCheck, financial: { invoices, payments, auditCount: audits.length,
    auditEvents: audits.reduce((out, a) => { out[a.event] = (out[a.event] || 0) + 1; return out; }, {}) }, valuation, ledger };
}
function sameInvariants(before, after) {
  guard(JSON.stringify(before.invariant) === JSON.stringify(after.invariant) && JSON.stringify(before.valuation) === JSON.stringify(after.valuation), 'INVENTORY_OR_PERMISSION_DRIFT');
}
async function attached(c, secrets, operation) {
  const admin = await catalog(process.env);
  let db;
  try {
    const [i] = await admin.$queryRawUnsafe('SELECT oid::text oid,pg_get_userbyid(datdba) owner FROM pg_database WHERE datname=$1', c.database);
    guard(i && i.oid === c.oid && i.owner === c.migrationRole, 'DATABASE_IDENTITY_MISMATCH');
    db = client(databaseURL(c, c.runtimeRole, secrets.runtimePassword));
    await target(db, c, c.runtimeRole);
    return await operation(db);
  } finally { if (db) await db.$disconnect(); await admin.$disconnect(); }
}
async function prepare() {
  localMigrations();
  guard(!fs.existsSync(STORE), 'EXISTING_CHECKPOINT_OR_ATTEMPT');
  await portFree(PIN.backend); await portFree(PIN.frontend);
  const admin = await catalog(process.env);
  let migration, fixtureModule;
  try {
    const database = validName('jaazex_erp_test_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex'));
    checkVacant(await admin.$queryRawUnsafe('SELECT oid FROM pg_database WHERE datname=$1', database));
    const c = { version: 1, state: 'preparing', database, oid: '', host: PIN.host, port: PIN.port, cluster: PIN.cluster,
      migrationRole: 'jzx_browser_m_' + database.slice(16), runtimeRole: 'jzx_browser_r_' + database.slice(16), migrations: MIGRATIONS };
    const secrets = Object.fromEntries(['access', 'refresh', 'salt', 'runtimePassword', 'migrationPassword', 'key'].map(k => [k, crypto.randomBytes(32).toString('hex')]));
    protectedPath(STORE, true); writePrivate('secrets.json', secrets); writePrivate('attempt.json', { database, state: 'preparing' });
    // Only internally generated identifiers and hex passwords, never operator input in DDL.
    for (const [role, password] of [[c.migrationRole, secrets.migrationPassword], [c.runtimeRole, secrets.runtimePassword]]) {
      guard(/^jzx_browser_[mr]_[0-9]{13}_[a-f0-9]{8}$/.test(role), 'ROLE_MISMATCH');
      await admin.$executeRawUnsafe('CREATE ROLE "' + role + '" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD \'' + password + '\'');
    }
    await admin.$executeRawUnsafe('CREATE DATABASE "' + database + '" OWNER "' + c.migrationRole + '" TEMPLATE template0');
    const [created] = await admin.$queryRawUnsafe('SELECT oid::text oid FROM pg_database WHERE datname=$1', database); c.oid = created.oid;
    writePrivate('created.json', { database, oid: c.oid, cluster: PIN.cluster });
    migration = client(databaseURL(c, c.migrationRole, secrets.migrationPassword)); await target(migration, c, c.migrationRole);
    guard(!(await migration.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length, 'TARGET_NOT_EMPTY');
    // Scratch schema excludes .env discovery; exactly the pinned thirteen migration files.
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jaazex-browser-migrations-'));
    fs.copyFileSync(path.join(ROOT, 'backend/prisma/schema.prisma'), path.join(scratch, 'schema.prisma'));
    fs.mkdirSync(path.join(scratch, 'migrations'));
    fs.writeFileSync(path.join(scratch, 'migrations/migration_lock.toml'), 'provider = "postgresql"\n');
    for (const name of Object.keys(MIGRATIONS)) { fs.mkdirSync(path.join(scratch, 'migrations', name)); fs.copyFileSync(path.join(ROOT, 'backend/prisma/migrations', name, 'migration.sql'), path.join(scratch, 'migrations', name, 'migration.sql')); }
    const deployed = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', path.join(scratch, 'schema.prisma')], {
      cwd: scratch, env: { ...safeEnvironment(), DATABASE_URL: databaseURL(c, c.migrationRole, secrets.migrationPassword) }, encoding: 'utf8', windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    guard(!deployed.error && deployed.status === 0, 'TEST_MIGRATION_FAILED');
    await migration.$disconnect(); migration = client(databaseURL(c, c.migrationRole, secrets.migrationPassword));
    await target(migration, c, c.migrationRole); await migrationState(migration);
    // Grant only inside the new database. Grant-table writes remain internal migration-role work.
    await migration.$executeRawUnsafe('GRANT CONNECT ON DATABASE "' + database + '" TO "' + c.runtimeRole + '"');
    await migration.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO "' + c.runtimeRole + '"');
    await migration.$executeRawUnsafe('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO "' + c.runtimeRole + '"');
    await migration.$executeRawUnsafe('REVOKE INSERT,UPDATE,DELETE ON public.user_permission_grants FROM "' + c.runtimeRole + '"');
    await migration.$executeRawUnsafe('REVOKE ALL ON public._prisma_migrations FROM "' + c.runtimeRole + '"');
    await migration.$executeRawUnsafe('GRANT SELECT ON public._prisma_migrations TO "' + c.runtimeRole + '"');
    const fixtureEnv = { ...safeEnvironment(), NODE_ENV: 'test', HOST: PIN.host, PORT: '5101', CORS_ORIGIN: 'http://127.0.0.1:3002',
      DATABASE_URL: databaseURL(c, c.migrationRole, secrets.migrationPassword), TEST_DATABASE_URL: databaseURL(c, c.migrationRole, secrets.migrationPassword),
      JWT_ACCESS_SECRET: secrets.access, JWT_REFRESH_SECRET: secrets.refresh, ACTIVATION_CODE_SALT: secrets.salt, LOG_LEVEL: 'error' };
    Object.keys(process.env).forEach(k => { delete process.env[k]; }); Object.assign(process.env, fixtureEnv);
    // Prevent the application's normal dotenv call from opening backend/.env in this test-only process.
    require('dotenv').config = () => ({ parsed: {} }); require('tsx/cjs/api').register();
    fixtureModule = require('./browser-acceptance-fixtures.cjs');
    const result = await fixtureModule.initialize(); c.fixtures = result.publicFixtures;
    writePrivate('fixture-logins.json', result.logins);
    c.baseline = await migration.$transaction(async tx => { await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY'); return snapshot(tx); });
    c.state = 'ready'; validateCheckpoint(c); writePrivate('checkpoint.json', signed(c, secrets.key));
    console.log(JSON.stringify({ status: 'PREPARED', database, migrations: 13, fixtures: c.fixtures, logins: 'protected fixture-logins.json; never paste into chat' }));
  } finally { if (fixtureModule) await fixtureModule.disconnect(); if (migration) await migration.$disconnect(); await admin.$disconnect(); }
}
async function main(args = process.argv.slice(2), env = process.env) {
  const command = authorize(args, env); localMigrations();
  credentialFile(env.JAAZEX_BROWSER_ADMIN_CREDENTIAL_FILE);
  if (command === 'prepare') return prepare();
  const { c, secrets } = loadCheckpoint();
  await attached(c, secrets, async db => { await migrationState(db); });
  if (command === 'verify') {
    const report = await attached(c, secrets, db => db.$transaction(async tx => { await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY'); return snapshot(tx); }));
    sameInvariants(c.baseline, report);
    // Preserve each verification stage; no database writes and no overwrite of the baseline.
    writePrivate('verification-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex') + '.json', report);
    console.log(JSON.stringify({ status: 'RECONCILED', database: c.database, migrations: 13, invoices: report.financial.invoices.length, payments: report.financial.payments.length, valuation: report.valuation }));
    return;
  }
  if (command === 'backend') {
    await portFree(PIN.backend);
    const runtime = runtimeEnvironment(c, secrets);
    Object.keys(process.env).forEach(k => { delete process.env[k]; }); Object.assign(process.env, runtime);
    require('dotenv').config = () => ({ parsed: {} }); require('tsx/cjs/api').register();
    const security = require('../src/config/security.ts'); guard(security.securitySchema.safeParse(runtime).success, 'RUNTIME_SECURITY_REJECTED');
    console.log(JSON.stringify({ status: 'BACKEND_START', database: c.database, port: PIN.backend, serviceHash: hash(fs.readFileSync(path.join(ROOT, 'backend/src/services/supplier-payment.service.ts'))) }));
    require('../src/server.ts');
  } else {
    await portFree(PIN.frontend);
    const publicEnvironment = { ...safeEnvironment(), NODE_ENV: 'development' };
    Object.keys(process.env).forEach(k => { delete process.env[k]; }); Object.assign(process.env, publicEnvironment);
    const { createServer } = await import('vite'); const react = (await import('@vitejs/plugin-react')).default;
    const server = await createServer({ ...frontendOptions(), plugins: [react()] }); await server.listen();
    console.log('BROWSER_ACCEPTANCE_FRONTEND http://127.0.0.1:3002 -> http://127.0.0.1:5101/api/v1');
    const stop = async () => { await server.close(); process.exit(0); }; process.once('SIGINT', stop); process.once('SIGTERM', stop);
  }
}
function safeFailure(error) { return { status: 'STOPPED', code: error instanceof GuardError ? error.safeCode : 'PRIVATE_DIAGNOSTICS_SUPPRESSED' }; }
if (require.main === module) main().catch(error => { console.error(JSON.stringify(safeFailure(error))); process.exitCode = 1; });
module.exports = { PIN, MIGRATIONS, GuardError, authorize, adminURL, validName, validateCheckpoint, checkCluster, checkIdentity, checkMigrations,
  runtimeEnvironment, frontendOptions, signed, verifySigned, sameInvariants, safeFailure, main, checkVacant, credentialFile, snapshot };
