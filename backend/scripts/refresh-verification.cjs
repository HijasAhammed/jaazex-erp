'use strict';
// Import-safe, single-use verification. Never invokes historical preparation.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { MIGRATIONS } = require('./browser-acceptance.cjs');
const ROOT = path.resolve(__dirname, '../..');
const PIN = Object.freeze({ database: 'jaazex_erp_test_1792159200000_4e2a7c91', cluster: '7693253845535830348', host: '127.0.0.1', port: 5432,
  migrationRole: 'jzx_refresh_m_1792159200000_4e2a7c91', runtimeRole: 'jzx_refresh_r_1792159200000_4e2a7c91' });
const STORE = path.join(ROOT, 'node_modules/.cache/refresh-verification-4e2.local');
const MARKER = '4E-2:' + PIN.database;
const RESUME_MARKER = '4E-2:RESUME:' + PIN.database;
const AUDIT_GRANT_MARKER = '4E-2:AUDIT-COLUMN-SELECT-AND-RESUME:' + PIN.database;
const hash = b => crypto.createHash('sha256').update(b).digest('hex');
class Refusal extends Error { constructor(code) { super(code); this.safeCode = code; } }
function guard(ok, code) { if (!ok) throw new Refusal(code); }
function authorize(args, env) {
  guard(args.length === 1 && ['--create-and-verify', '--resume-and-verify', '--grant-audit-select-and-resume'].includes(args[0]), 'EXACT_COMMAND_REQUIRED');
  const marker = args[0] === '--resume-and-verify' ? RESUME_MARKER : args[0] === '--grant-audit-select-and-resume' ? AUDIT_GRANT_MARKER : MARKER;
  guard(env.JAAZEX_REFRESH_VERIFICATION_APPROVED === marker, 'EXACT_APPROVAL_REQUIRED');
  guard(!['DATABASE_URL', 'TEST_DATABASE_URL', 'DIRECT_URL', 'NODE_OPTIONS', 'JAAZEX_ISOLATED_DEV'].some(k => env[k])
    && env.NODE_ENV !== 'production' && !Object.keys(env).some(k => /^PRISMA_.*(BINARY|LIBRARY|URL|SCHEMA)/.test(k)), 'INHERITED_CONFIGURATION_REJECTED');
  guard(typeof env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE === 'string'
    && path.isAbsolute(env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE)
    && !/[\r\n\0]/.test(env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE), 'EXPLICIT_PROTECTED_CREDENTIAL_REQUIRED');
}
function diagnostic(error, stage, operation) {
  const prismaCode = /^P[0-9]{4}$/.test(error?.code || '') ? error.code : 'NOT AVAILABLE';
  const sqlstate = /^[0-9A-Z]{5}$/.test(error?.meta?.code || '') ? error.meta.code : 'NOT AVAILABLE';
  return { prismaCode, sqlstate, stage, operation,
    category: error instanceof Refusal ? 'SAFETY_REFUSAL' : prismaCode !== 'NOT AVAILABLE' ? 'DATABASE_ERROR' : error?.code === 'ERR_ASSERTION' ? 'ASSERTION_FAILURE' : 'INFRASTRUCTURE_OR_TEST_FAILURE',
    safeCode: error instanceof Refusal ? error.safeCode : 'PRIVATE_DIAGNOSTICS_SUPPRESSED' };
}
function resumeIdentity(c) {
  guard(c && c.database === PIN.database && c.oid === '104108' && c.cluster === PIN.cluster && c.host === PIN.host && c.port === PIN.port
    && c.migrationRole === PIN.migrationRole && c.runtimeRole === PIN.runtimeRole, 'RESUME_CHECKPOINT_IDENTITY_MISMATCH');
}
function resumeState(counts, tables) {
  guard(Array.isArray(tables) && tables.includes('_prisma_migrations')
    && JSON.stringify(Object.keys(counts).sort()) === JSON.stringify([...tables].sort()) && counts._prisma_migrations === 13
    && Object.entries(counts).every(([table, count]) => table === '_prisma_migrations' || count === 0), 'UNEXPECTED_PRE_FIXTURE_DATA');
}
function resumeFile(id, suffix) {
  guard(/^resume-[0-9TZ]+-[a-f0-9]{8}$/.test(id) && ['attempt.json', 'preflight.json', 'audit-grant.json', 'secrets.json', 'amendment.json', 'verification.json', 'failure.json'].includes(suffix), 'INVALID_RESUME_EVIDENCE_NAME');
  return id + '.' + suffix;
}
function readCheckpoint(secrets) {
  const bytes = fs.readFileSync(path.join(STORE, 'checkpoint.json'));
  const envelope = JSON.parse(bytes);
  guard(envelope.checkpoint && /^[a-f0-9]{64}$/.test(envelope.mac || ''), 'CHECKPOINT_SIGNATURE_INVALID');
  const mac = crypto.createHmac('sha256', secrets.signing).update(JSON.stringify(envelope.checkpoint)).digest('hex');
  guard(crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(envelope.mac)), 'CHECKPOINT_SIGNATURE_INVALID');
  resumeIdentity(envelope.checkpoint);
  return { checkpoint: envelope.checkpoint, hash: hash(bytes) };
}
function catalogURL(value) {
  let u; try { u = new URL(value); } catch { throw new Refusal('INVALID_CATALOG_CREDENTIAL'); }
  guard(['postgres:', 'postgresql:'].includes(u.protocol) && u.hostname === PIN.host && (u.port || '5432') === '5432'
    && u.pathname === '/postgres' && u.username === 'postgres' && u.password && !u.hash
    && [...u.searchParams.keys()].every(k => k === 'schema') && (u.searchParams.get('schema') || 'public') === 'public', 'INVALID_CATALOG_CREDENTIAL');
  return u;
}
function identifier(value) {
  guard([PIN.database, PIN.migrationRole, PIN.runtimeRole].includes(value) && /^[a-z0-9_]+$/.test(value), 'UNAPPROVED_IDENTIFIER');
  return '"' + value + '"';
}
function cluster(i) {
  guard(i && i.database === 'postgres' && i.role === 'postgres' && i.address === PIN.host && i.port === PIN.port
    && i.version >= 160000 && i.version < 170000 && i.cluster === PIN.cluster && i.superuser, 'CLUSTER_IDENTITY_MISMATCH');
}
function migrations(rows) {
  guard(rows.length === 13 && new Set(rows.map(r => r.migration_name)).size === 13 && rows.every(r =>
    MIGRATIONS[r.migration_name] === r.checksum && r.completed && !r.rolled_back), 'MIGRATION_MISMATCH');
}
function vacant(databaseRows, roleRows, evidenceExists) {
  guard(!databaseRows.length && !roleRows.length && !evidenceExists, 'EXISTING_TARGET_OR_EVIDENCE');
}
function safeEnvironment() {
  return Object.fromEntries(['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'PATH', 'Path', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec', 'COMSPEC', 'PATHEXT']
    .filter(k => process.env[k]).map(k => [k, process.env[k]]));
}
function privatePath(file, create = false) {
  if (create) fs.mkdirSync(file, { mode: 0o700 });
  guard(!fs.lstatSync(file).isSymbolicLink(), 'UNSAFE_PRIVATE_PATH');
  if (process.platform !== 'win32') { guard((fs.statSync(file).mode & 0o077) === 0, 'PRIVATE_ACL_REQUIRED'); return; }
  const literal = "'" + file.replace(/'/g, "''") + "'";
  const code = `$p=${literal};$me=[Security.Principal.WindowsIdentity]::GetCurrent().User;` + (create
    ? `$a=New-Object Security.AccessControl.DirectorySecurity;$a.SetAccessRuleProtection($true,$false);foreach($s in @($me,(New-Object Security.Principal.SecurityIdentifier 'S-1-5-18'))){$a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule($s,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))};Set-Acl -LiteralPath $p -AclObject $a;` : '')
    + `$a=Get-Acl -LiteralPath $p;if((Get-Item -LiteralPath $p).PSIsContainer -and !$a.AreAccessRulesProtected){exit 1};foreach($r in $a.Access){$s=$r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value;if($r.AccessControlType -eq 'Allow' -and $s -notin @($me.Value,'S-1-5-18')){exit 1}}`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { env: safeEnvironment(), windowsHide: true, stdio: 'pipe' });
  guard(!r.error && r.status === 0, 'PRIVATE_ACL_REQUIRED');
}
function writePrivate(name, data) {
  fs.writeFileSync(path.join(STORE, name), JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 });
  privatePath(path.join(STORE, name));
}
function targetURL(role, password) {
  identifier(role); guard(role !== PIN.database && /^[a-f0-9]{64}$/.test(password), 'INVALID_ROLE_CREDENTIAL');
  const u = new URL('postgresql://127.0.0.1:5432/' + PIN.database + '?schema=public');
  u.username = role; u.password = password; return u.toString();
}
async function target(db, checkpoint, role) {
  const [i] = await db.$queryRawUnsafe('SELECT current_database() database,current_user role,d.oid::text oid,host(inet_server_addr()) address,inet_server_port() port,current_setting(\'server_version_num\')::int version FROM pg_database d WHERE datname=current_database()');
  guard(checkpoint.database === PIN.database && checkpoint.cluster === PIN.cluster && /^[1-9][0-9]*$/.test(checkpoint.oid)
    && i.database === PIN.database && i.oid === checkpoint.oid && i.role === role && i.address === PIN.host && i.port === PIN.port
    && i.version >= 160000 && i.version < 170000, 'TARGET_IDENTITY_MISMATCH');
  return i;
}
async function migrationRows(db) {
  const rows = await db.$queryRawUnsafe('SELECT migration_name,checksum,finished_at IS NOT NULL completed,rolled_back_at IS NOT NULL rolled_back FROM "_prisma_migrations" ORDER BY migration_name');
  migrations(rows); return rows;
}
function auditReturningColumns(c) {
  const { Prisma } = require('@prisma/client');
  const model = Prisma.dmmf.datamodel.models.find(m => m.name === 'AuditLog');
  guard(model?.dbName === 'audit_logs', 'AUDIT_MODEL_MISMATCH');
  const columns = model.fields.filter(f => f.kind === 'scalar' || f.kind === 'enum').map(f => f.dbName || f.name);
  const expected = ['id', 'companyId', 'userId', 'event', 'details', 'ipAddress', 'userAgent', 'createdAt'];
  const physical = c.schemaColumns.filter(f => f.table_name === 'audit_logs').map(f => f.column_name);
  guard(JSON.stringify(columns) === JSON.stringify(expected) && JSON.stringify(physical) === JSON.stringify(expected), 'AUDIT_RETURNING_COLUMNS_MISMATCH');
  guard(model.fields.find(f => f.name === 'id')?.default?.name === 'uuid', 'AUDIT_ID_DEFAULT_MISMATCH');
  return columns;
}
function auditGrantSQL(columns) {
  const allowed = ['id', 'companyId', 'userId', 'event', 'details', 'ipAddress', 'userAgent', 'createdAt'];
  guard(columns.length > 0 && new Set(columns).size === columns.length && columns.every(c => allowed.includes(c)), 'UNAPPROVED_AUDIT_COLUMN');
  return 'GRANT SELECT (' + columns.map(c => '"' + c + '"').join(', ') + ') ON TABLE public."audit_logs" TO ' + identifier(PIN.runtimeRole);
}
function readAuditDelta(name, key, checkpointHash) {
  guard(typeof name === 'string' && /^resume-[0-9TZ]+-[a-f0-9]{8}\.audit-grant\.json$/.test(name), 'SIGNED_AUDIT_DELTA_REQUIRED');
  const file = path.join(STORE, name); privatePath(file);
  const envelope = JSON.parse(fs.readFileSync(file));
  const mac = crypto.createHmac('sha256', key).update(JSON.stringify(envelope.delta)).digest('hex');
  guard(/^[a-f0-9]{64}$/.test(envelope.mac || '') && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(envelope.mac)), 'AUDIT_DELTA_SIGNATURE_INVALID');
  const d = envelope.delta;
  guard(d.database === PIN.database && d.oid === '104108' && d.cluster === PIN.cluster && d.role === PIN.runtimeRole
    && d.checkpointHash === checkpointHash && d.authorizedPrivilegeBaselineChange === true
    && d.sql === auditGrantSQL(d.columns) && d.columns.length === 8, 'AUDIT_DELTA_IDENTITY_MISMATCH');
  return { file: name, hash: hash(fs.readFileSync(file)), delta: d };
}
async function aclSnapshot(db) {
  const objects = await db.$queryRawUnsafe("SELECT c.relname,c.relkind::text,c.relacl::text FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname");
  const columns = await db.$queryRawUnsafe("SELECT c.relname,a.attname,a.attacl::text FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname,a.attnum");
  const schema = await db.$queryRawUnsafe("SELECT nspacl::text FROM pg_namespace WHERE nspname='public'");
  const database = await db.$queryRawUnsafe('SELECT datacl::text FROM pg_database WHERE datname=current_database()');
  const memberships = await db.$queryRawUnsafe('SELECT roleid::text,member::text,grantor::text,admin_option FROM pg_auth_members ORDER BY roleid,member,grantor');
  return { objects, columns, schema, database, memberships };
}
async function grantAuditColumns(owner, runtime, c, columns, context) {
  await target(owner, c, PIN.migrationRole); await target(runtime, c, PIN.runtimeRole);
  const before = await aclSnapshot(owner);
  const sql = auditGrantSQL(columns);
  await owner.$transaction(async tx => { await target(tx, c, PIN.migrationRole); await tx.$executeRawUnsafe(sql); });
  const after = await aclSnapshot(owner);
  for (const key of ['objects', 'schema', 'database', 'memberships']) guard(JSON.stringify(before[key]) === JSON.stringify(after[key]), 'UNEXPECTED_OBJECT_PRIVILEGE_DELTA');
  const unrelated = rows => rows.filter(r => r.relname !== 'audit_logs' || !columns.includes(r.attname));
  guard(JSON.stringify(unrelated(before.columns)) === JSON.stringify(unrelated(after.columns)), 'UNEXPECTED_COLUMN_PRIVILEGE_DELTA');
  const actual = await owner.$queryRawUnsafe("SELECT a.attname,pg_get_userbyid(x.grantee) grantee,pg_get_userbyid(x.grantor) grantor,x.privilege_type,x.is_grantable FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x WHERE a.attrelid='public.audit_logs'::regclass AND a.attnum>0 ORDER BY a.attnum");
  guard(actual.length === columns.length && actual.every(r => columns.includes(r.attname) && r.grantee === PIN.runtimeRole && r.grantor === PIN.migrationRole && r.privilege_type === 'SELECT' && !r.is_grantable), 'UNEXPECTED_AUDIT_COLUMN_ACL');
  const checks = [];
  for (const column of columns) {
    const [r] = await runtime.$queryRawUnsafe('SELECT has_column_privilege(current_user,\'public.audit_logs\',$1,\'SELECT\') allowed', column);
    guard(r.allowed, 'AUDIT_COLUMN_SELECT_MISSING_AFTER_GRANT'); checks.push({ column, select: r.allowed });
  }
  const [r] = await runtime.$queryRawUnsafe("SELECT has_table_privilege(current_user,'public.audit_logs','SELECT') table_select,has_table_privilege(current_user,'public.audit_logs','UPDATE') audit_update,has_table_privilege(current_user,'public.audit_logs','DELETE') audit_delete");
  guard(!r.table_select && !r.audit_update && !r.audit_delete, 'UNAUTHORIZED_AUDIT_TABLE_PRIVILEGE');
  await target(runtime, c, PIN.runtimeRole); await migrationRows(owner);
  for (const table of Object.keys(context.baseline.counts)) {
    const [r] = await owner.$queryRawUnsafe('SELECT count(*)::int count FROM public."' + table + '"'); guard(r.count === context.baseline.counts[table], 'BUSINESS_DATA_CHANGED_DURING_GRANT');
  }
  return { ...context, database: PIN.database, oid: c.oid, cluster: PIN.cluster, role: PIN.runtimeRole,
    authorizedPrivilegeBaselineChange: true, authorization: 'minimum audit RETURNING column SELECT only', table: 'public."audit_logs"', columns, sql,
    before, after, columnChecks: checks, tableChecks: r, createdAt: new Date().toISOString() };
}
async function resume(grantAudit = false) {
  let stage = 'protected evidence', operation = 'validate checkpoint', admin, owner, runtime, attemptId;
  const preflight = {};
  try {
    privatePath(STORE);
    for (const name of ['secrets.json', 'checkpoint.json', 'verification.json', 'attempt.json', 'created.json']) privatePath(path.join(STORE, name));
    const secrets = JSON.parse(fs.readFileSync(path.join(STORE, 'secrets.json')));
    const original = readCheckpoint(secrets), c = original.checkpoint;
    const auditColumns = auditReturningColumns(c);
    const auditDelta = grantAudit ? undefined : process.env.JAAZEX_REFRESH_AUDIT_GRANT_RECORD ? readAuditDelta(process.env.JAAZEX_REFRESH_AUDIT_GRANT_RECORD, secrets.signing, original.hash) : undefined;
    const previous = JSON.parse(fs.readFileSync(path.join(STORE, 'verification.json')));
    guard(previous.overall === 'FAIL' && previous.failureCode === 'P2010' && previous.tests.length === 0 && previous.sessions.length === 0, 'UNEXPECTED_PRIOR_ATTEMPT');
    guard(hash(fs.readFileSync(path.join(ROOT, 'backend/src/services/auth.service.ts'))) === c.source['backend/src/services/auth.service.ts']
      && hash(fs.readFileSync(path.join(ROOT, 'backend/prisma/schema.prisma'))) === c.schemaHash, 'PRODUCTION_SOURCE_CHANGED');
    const dir = path.join(ROOT, 'backend/prisma/migrations');
    const names = fs.readdirSync(dir).filter(n => fs.existsSync(path.join(dir, n, 'migration.sql'))).sort();
    guard(JSON.stringify(names) === JSON.stringify(Object.keys(MIGRATIONS)), 'LOCAL_MIGRATION_INVENTORY_MISMATCH');
    for (const n of names) guard(hash(fs.readFileSync(path.join(dir, n, 'migration.sql'))) === MIGRATIONS[n], 'LOCAL_MIGRATION_CHECKSUM_MISMATCH');
    attemptId = 'resume-' + new Date().toISOString().replace(/[^0-9TZ]/g, '') + '-' + crypto.randomBytes(4).toString('hex');
    const preserved = Object.fromEntries(fs.readdirSync(STORE).filter(n => fs.statSync(path.join(STORE, n)).isFile()).map(n => [n, hash(fs.readFileSync(path.join(STORE, n)))]));
    const changed = ['backend/scripts/refresh-verification.cjs', 'backend/tests/refresh-postgres-verification.cjs', 'backend/tests/refresh-verification-guards.test.cjs'];
    const source = Object.fromEntries(changed.map(f => [f, hash(fs.readFileSync(path.join(ROOT, f)))]));
    const revision = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    guard(revision.status === 0 && /^[a-f0-9]{40}\s*$/.test(revision.stdout), 'SOURCE_REVISION_UNAVAILABLE');
    const status = spawnSync('git', ['status', '--porcelain=v1', '--', ...changed], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    writePrivate(resumeFile(attemptId, 'attempt.json'), { database: c.database, oid: c.oid, checkpointHash: original.hash, preserved, source,
      sourceRevision: revision.stdout.trim(), workingTreeChanges: status.stdout.trim().split(/\r?\n/), startedAt: new Date().toISOString() });
    stage = 'read-only preflight'; operation = 'neutral catalog identity';
    privatePath(process.env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE);
    const url = catalogURL(JSON.parse(fs.readFileSync(process.env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE)).url);
    const { PrismaClient } = require('@prisma/client');
    admin = new PrismaClient({ datasources: { db: { url: url.toString() } }, log: [] });
    const catalog = await admin.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      const [i] = await tx.$queryRawUnsafe("SELECT current_database() database,current_user role,host(inet_server_addr()) address,inet_server_port() port,current_setting('server_version_num')::int version,p.system_identifier::text cluster,r.rolsuper superuser FROM pg_control_system() p JOIN pg_roles r ON r.rolname=current_user");
      cluster(i);
      const [d] = await tx.$queryRawUnsafe('SELECT oid::text oid,pg_get_userbyid(datdba) owner FROM pg_database WHERE datname=$1', PIN.database);
      guard(d && d.oid === '104108' && d.owner === PIN.migrationRole, 'CATALOG_TARGET_MISMATCH'); return i;
    });
    preflight.catalog = catalog;
    await admin.$disconnect(); admin = undefined;
    owner = new PrismaClient({ datasources: { db: { url: targetURL(PIN.migrationRole, secrets.migration) } }, log: [] });
    runtime = new PrismaClient({ datasources: { db: { url: targetURL(PIN.runtimeRole, secrets.runtime) } }, log: [] });
    operation = 'migration owner and schema verification';
    const baseline = await owner.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      await target(tx, c, PIN.migrationRole); const installed = await migrationRows(tx);
      const columns = await tx.$queryRawUnsafe("SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position");
      guard(JSON.stringify(columns) === JSON.stringify(c.schemaColumns), 'SCHEMA_CHANGED');
      const [auditSequence] = await tx.$queryRawUnsafe("SELECT pg_get_serial_sequence('public.audit_logs','id') sequence");
      guard(auditSequence.sequence === null, 'UNEXPECTED_AUDIT_SEQUENCE_REQUIREMENT');
      const counts = {};
      for (const table of [...new Set(columns.map(r => r.table_name))]) {
        guard(/^[A-Za-z0-9_]+$/.test(table), 'UNSAFE_SCHEMA_IDENTIFIER');
        const [r] = await tx.$queryRawUnsafe('SELECT count(*)::int count FROM public."' + table + '"'); counts[table] = r.count;
      }
      resumeState(counts, [...new Set(c.schemaColumns.map(r => r.table_name))]);
      const roles = await tx.$queryRawUnsafe('SELECT rolname,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit,EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid) memberships FROM pg_roles WHERE rolname IN ($1,$2) ORDER BY rolname', PIN.migrationRole, PIN.runtimeRole);
      guard(roles.length === 2 && roles.every(r => Object.entries(r).every(([k,v]) => k === 'rolname' || v === false)), 'UNEXPECTED_ROLE_AUTHORITY');
      return { installed, counts, roles };
    });
    preflight.database = PIN.database; preflight.oid = c.oid; preflight.signedCheckpoint = 'PASS'; preflight.baseline = baseline;
    operation = 'runtime privilege verification';
    const privileges = await runtime.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY'); await target(tx, c, PIN.runtimeRole);
      const [p] = await tx.$queryRawUnsafe(`SELECT to_regclass('public."SupplierPayment"')::text supplier_payment_table,
        has_table_privilege(current_user,'public."SupplierPayment"','INSERT') finance_write,
        (has_table_privilege(current_user,'public.refresh_tokens','SELECT') AND has_table_privilege(current_user,'public.refresh_tokens','INSERT') AND has_table_privilege(current_user,'public.refresh_tokens','UPDATE')) token_access,
        has_table_privilege(current_user,'public.refresh_tokens','DELETE') token_delete,
        has_table_privilege(current_user,'public.audit_logs','INSERT') audit_insert,
        has_table_privilege(current_user,'public.audit_logs','SELECT') audit_returning_select,
        has_column_privilege(current_user,'public.users','lastLoginAt','UPDATE') login_update,
        has_column_privilege(current_user,'public.users','updatedAt','UPDATE') updated_at_update,
        has_table_privilege(current_user,'public.users','UPDATE') broad_user_update,
        has_schema_privilege(current_user,'public','CREATE') schema_create`);
      preflight.privileges = p;
      guard(p.supplier_payment_table && !p.finance_write && p.token_access && !p.token_delete && p.audit_insert
        && p.login_update && p.updated_at_update && !p.broad_user_update && !p.schema_create, 'RUNTIME_PRIVILEGE_MISMATCH');
      // AuditService uses Prisma create() with its default returned record.
      // INSERT ... RETURNING also requires SELECT on the returned columns.
      guard(!p.audit_returning_select, 'UNAUTHORIZED_TABLE_WIDE_AUDIT_SELECT');
      const columnPrivileges = [];
      for (const column of auditColumns) {
        const [r] = await tx.$queryRawUnsafe('SELECT has_column_privilege(current_user,\'public.audit_logs\',$1,\'SELECT\') allowed', column);
        columnPrivileges.push({ column, select: r.allowed });
      }
      preflight.auditColumnPrivileges = columnPrivileges;
      if (grantAudit) guard(columnPrivileges.every(r => !r.select), 'UNEXPECTED_PRE_GRANT_AUDIT_SELECT');
      else guard(auditDelta && columnPrivileges.every(r => r.select), 'AUDIT_RETURNING_SELECT_MISSING');
      for (const table of ['companies', 'users', 'roles', 'permissions', 'role_permissions', 'user_permission_grants']) {
        const [r] = await tx.$queryRawUnsafe('SELECT has_table_privilege(current_user,$1,\'SELECT\') allowed', 'public.' + table);
        guard(r.allowed, 'AUTHENTICATION_READ_PRIVILEGE_MISSING');
      }
      const allowed = { companies: ['SELECT'], users: ['SELECT'], roles: ['SELECT'], permissions: ['SELECT'], role_permissions: ['SELECT'], user_permission_grants: ['SELECT'], refresh_tokens: ['SELECT', 'INSERT', 'UPDATE'], audit_logs: ['INSERT'] };
      for (const table of Object.keys(baseline.counts)) {
        for (const privilege of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
          const [r] = await tx.$queryRawUnsafe('SELECT has_table_privilege(current_user,$1,$2) allowed', 'public."' + table + '"', privilege);
          guard(r.allowed === Boolean(allowed[table]?.includes(privilege)), 'UNEXPECTED_TABLE_PRIVILEGE');
        }
      }
      return p;
    });
    writePrivate(resumeFile(attemptId, 'preflight.json'), preflight);
    if (grantAudit) {
      stage = 'authorized audit column grant'; operation = 'grant and verify exact column privilege delta';
      const delta = await grantAuditColumns(owner, runtime, c, auditColumns, { checkpointHash: original.hash, baseline, privilegesBefore: privileges, source,
        sourceRevision: revision.stdout.trim(), preserved });
      const record = resumeFile(attemptId, 'audit-grant.json');
      writePrivate(record, { delta, mac: crypto.createHmac('sha256', secrets.signing).update(JSON.stringify(delta)).digest('hex') });
      await owner.$disconnect(); owner = undefined; await runtime.$disconnect(); runtime = undefined;
      readAuditDelta(record, secrets.signing, original.hash);
      stage = 'fresh guarded resume'; operation = 'execute resume-and-verify with signed privilege amendment';
      const run = spawnSync(process.execPath, [__filename, '--resume-and-verify'], { cwd: ROOT,
        env: { ...safeEnvironment(), JAAZEX_REFRESH_VERIFICATION_APPROVED: RESUME_MARKER, JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE: process.env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE, JAAZEX_REFRESH_AUDIT_GRANT_RECORD: record },
        encoding: 'utf8', windowsHide: true, timeout: 300000, maxBuffer: 4 * 1024 * 1024 });
      guard(!run.error && run.status === 0, 'RESUME_FAILED_SEE_ADDITIVE_EVIDENCE');
      console.log(JSON.stringify({ status: 'VERIFIED', database: PIN.database, oid: c.oid, auditGrantRecord: record, evidence: STORE }));
      return;
    }
    await owner.$disconnect(); owner = undefined; await runtime.$disconnect(); runtime = undefined;
    operation = 'write additive authorization amendment';
    const authSecrets = Object.fromEntries(['access', 'refresh', 'salt', 'fixturePassword'].map(k => [k, crypto.randomBytes(32).toString('hex')]));
    writePrivate(resumeFile(attemptId, 'secrets.json'), authSecrets);
    const amendment = { attemptId, database: PIN.database, oid: '104108', cluster: PIN.cluster, checkpointHash: original.hash,
      source, baseline, privileges, catalog, preserved, auditDelta, preflight: 'PASS' };
    writePrivate(resumeFile(attemptId, 'amendment.json'), { amendment, mac: crypto.createHmac('sha256', secrets.signing).update(JSON.stringify(amendment)).digest('hex') });
    stage = 'authentication tests'; operation = 'execute existing focused runner';
    const runtimeURL = targetURL(PIN.runtimeRole, secrets.runtime);
    const run = spawnSync(process.execPath, [path.join(ROOT, 'backend/tests/refresh-postgres-verification.cjs')], { cwd: ROOT,
      env: { ...safeEnvironment(), NODE_ENV: 'test', DATABASE_URL: runtimeURL, TEST_DATABASE_URL: runtimeURL,
        JWT_ACCESS_SECRET: authSecrets.access, JWT_REFRESH_SECRET: authSecrets.refresh, ACTIVATION_CODE_SALT: authSecrets.salt,
        JAAZEX_REFRESH_TEST_APPROVED: RESUME_MARKER, JAAZEX_REFRESH_RESUME_ID: attemptId },
      encoding: 'utf8', windowsHide: true, timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
    guard(!run.error && run.status === 0, 'VERIFICATION_FAILED_SEE_PROTECTED_REPORT');
    console.log(JSON.stringify({ status: 'VERIFIED', database: PIN.database, oid: c.oid, resumeAttempt: attemptId, evidence: STORE }));
  } catch (error) {
    if (attemptId) {
      if (!fs.existsSync(path.join(STORE, resumeFile(attemptId, 'preflight.json')))) writePrivate(resumeFile(attemptId, 'preflight.json'), preflight);
      writePrivate(resumeFile(attemptId, 'failure.json'), diagnostic(error, stage, operation));
    }
    throw error;
  } finally { await admin?.$disconnect(); await owner?.$disconnect(); await runtime?.$disconnect(); }
}
async function main() {
  authorize(process.argv.slice(2), process.env);
  if (process.argv[2] === '--grant-audit-select-and-resume') return resume(true);
  if (process.argv[2] === '--resume-and-verify') return resume();
  guard(!fs.existsSync(STORE), 'EXISTING_TARGET_OR_EVIDENCE');
  const dir = path.join(ROOT, 'backend/prisma/migrations');
  const names = fs.readdirSync(dir).filter(n => fs.existsSync(path.join(dir, n, 'migration.sql'))).sort();
  guard(JSON.stringify(names) === JSON.stringify(Object.keys(MIGRATIONS)), 'LOCAL_MIGRATION_INVENTORY_MISMATCH');
  for (const n of names) guard(hash(fs.readFileSync(path.join(dir, n, 'migration.sql'))) === MIGRATIONS[n], 'LOCAL_MIGRATION_CHECKSUM_MISMATCH');
  privatePath(process.env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE);
  const url = catalogURL(JSON.parse(fs.readFileSync(process.env.JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE)).url);
  const { PrismaClient } = require('@prisma/client');
  const admin = new PrismaClient({ datasources: { db: { url: url.toString() } }, log: [] });
  let owner;
  try {
    const [i] = await admin.$transaction(async tx => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
      return tx.$queryRawUnsafe("SELECT current_database() database,current_user role,host(inet_server_addr()) address,inet_server_port() port,current_setting('server_version_num')::int version,p.system_identifier::text cluster,r.rolsuper superuser FROM pg_control_system() p JOIN pg_roles r ON r.rolname=current_user");
    });
    cluster(i);
    const catalogBefore = (await admin.$queryRawUnsafe('SELECT datname FROM pg_database ORDER BY datname')).map(r => r.datname);
    vacant(await admin.$queryRawUnsafe('SELECT oid FROM pg_database WHERE datname=$1', PIN.database),
      await admin.$queryRawUnsafe('SELECT oid FROM pg_roles WHERE rolname IN ($1,$2)', PIN.migrationRole, PIN.runtimeRole), fs.existsSync(STORE));
    privatePath(STORE, true);
    const secrets = Object.fromEntries(['migration', 'runtime', 'access', 'refresh', 'salt', 'signing', 'fixturePassword'].map(k => [k, crypto.randomBytes(32).toString('hex')]));
    writePrivate('secrets.json', secrets);
    writePrivate('attempt.json', { ...PIN, startedAt: new Date().toISOString(), migrations: MIGRATIONS });
    for (const [role, password] of [[PIN.migrationRole, secrets.migration], [PIN.runtimeRole, secrets.runtime]]) {
      await admin.$executeRawUnsafe('CREATE ROLE ' + identifier(role) + " LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '" + password + "'");
    }
    await admin.$executeRawUnsafe('CREATE DATABASE ' + identifier(PIN.database) + ' OWNER ' + identifier(PIN.migrationRole) + ' TEMPLATE template0');
    const [created] = await admin.$queryRawUnsafe('SELECT oid::text oid,pg_get_userbyid(datdba) owner FROM pg_database WHERE datname=$1', PIN.database);
    guard(created.owner === PIN.migrationRole, 'OWNER_MISMATCH');
    const c = { ...PIN, oid: created.oid, createdAt: new Date().toISOString(), migrations: MIGRATIONS };
    writePrivate('created.json', c);
    const catalogAfter = (await admin.$queryRawUnsafe('SELECT datname FROM pg_database ORDER BY datname')).map(r => r.datname);
    guard(JSON.stringify(catalogAfter.filter(n => n !== PIN.database)) === JSON.stringify(catalogBefore), 'UNEXPECTED_DATABASE_CREATION');
    c.onlyApprovedDatabaseCreated = true;
    owner = new PrismaClient({ datasources: { db: { url: targetURL(PIN.migrationRole, secrets.migration) } }, log: [] });
    await target(owner, c, PIN.migrationRole);
    guard(!(await owner.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'")).length, 'TARGET_NOT_EMPTY');
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'jaazex-refresh-migrations-'));
    fs.copyFileSync(path.join(ROOT, 'backend/prisma/schema.prisma'), path.join(scratch, 'schema.prisma'));
    fs.mkdirSync(path.join(scratch, 'migrations'));
    fs.writeFileSync(path.join(scratch, 'migrations/migration_lock.toml'), 'provider = "postgresql"\n');
    for (const n of names) {
      fs.mkdirSync(path.join(scratch, 'migrations', n));
      const sql = fs.readFileSync(path.join(dir, n, 'migration.sql'));
      guard(hash(sql) === MIGRATIONS[n], 'LOCAL_MIGRATION_CHECKSUM_MISMATCH');
      fs.writeFileSync(path.join(scratch, 'migrations', n, 'migration.sql'), sql);
    }
    const r = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy', '--schema', path.join(scratch, 'schema.prisma')],
      { cwd: scratch, env: { ...safeEnvironment(), DATABASE_URL: targetURL(PIN.migrationRole, secrets.migration) }, windowsHide: true, encoding: 'utf8' });
    guard(!r.error && r.status === 0, 'MIGRATION_FAILED');
    await owner.$disconnect();
    owner = new PrismaClient({ datasources: { db: { url: targetURL(PIN.migrationRole, secrets.migration) } }, log: [] });
    await target(owner, c, PIN.migrationRole); c.installed = await migrationRows(owner);
    c.schemaColumns = await owner.$queryRawUnsafe("SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position");
    await owner.$executeRawUnsafe('REVOKE CONNECT,TEMPORARY ON DATABASE ' + identifier(PIN.database) + ' FROM PUBLIC');
    await owner.$executeRawUnsafe('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
    await owner.$executeRawUnsafe('GRANT CONNECT ON DATABASE ' + identifier(PIN.database) + ' TO ' + identifier(PIN.runtimeRole));
    await owner.$executeRawUnsafe('GRANT USAGE ON SCHEMA public TO ' + identifier(PIN.runtimeRole));
    await owner.$executeRawUnsafe('GRANT SELECT ON companies,users,roles,permissions,role_permissions,user_permission_grants TO ' + identifier(PIN.runtimeRole));
    await owner.$executeRawUnsafe('GRANT SELECT,INSERT,UPDATE ON refresh_tokens TO ' + identifier(PIN.runtimeRole));
    await owner.$executeRawUnsafe('GRANT UPDATE ("lastLoginAt","updatedAt") ON users TO ' + identifier(PIN.runtimeRole));
    await owner.$executeRawUnsafe('GRANT INSERT ON audit_logs TO ' + identifier(PIN.runtimeRole));
    const tracked = ['backend/src/services/auth.service.ts', 'backend/scripts/refresh-verification.cjs', 'backend/tests/refresh-postgres-verification.cjs'];
    c.source = Object.fromEntries(tracked.map(f => [f, hash(fs.readFileSync(path.join(ROOT, f)))]));
    c.schemaHash = hash(fs.readFileSync(path.join(ROOT, 'backend/prisma/schema.prisma')));
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
    guard(head.status === 0 && /^[a-f0-9]{40}\s*$/.test(head.stdout), 'SOURCE_REVISION_UNAVAILABLE'); c.head = head.stdout.trim();
    writePrivate('checkpoint.json', { checkpoint: c, mac: crypto.createHmac('sha256', secrets.signing).update(JSON.stringify(c)).digest('hex') });
    await owner.$disconnect(); await admin.$disconnect();
    // Test child has no administrator credentials or inherited application configuration.
    const env = { ...safeEnvironment(), NODE_ENV: 'test', DATABASE_URL: targetURL(PIN.runtimeRole, secrets.runtime), TEST_DATABASE_URL: targetURL(PIN.runtimeRole, secrets.runtime),
      JWT_ACCESS_SECRET: secrets.access, JWT_REFRESH_SECRET: secrets.refresh, ACTIVATION_CODE_SALT: secrets.salt, JAAZEX_REFRESH_TEST_APPROVED: MARKER };
    const run = spawnSync(process.execPath, [path.join(ROOT, 'backend/tests/refresh-postgres-verification.cjs')],
      { cwd: ROOT, env, windowsHide: true, encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024 });
    guard(!run.error && run.status === 0, 'VERIFICATION_FAILED_SEE_PROTECTED_REPORT');
    console.log(JSON.stringify({ status: 'VERIFIED', database: PIN.database, oid: c.oid, evidence: STORE }));
  } finally { await owner?.$disconnect(); await admin.$disconnect(); }
}
if (require.main === module) main().catch(e => { console.error(JSON.stringify({ status: 'STOPPED', code: e instanceof Refusal ? e.safeCode : 'PRIVATE_DIAGNOSTICS_SUPPRESSED', evidence: fs.existsSync(STORE) ? STORE : undefined })); process.exitCode = 1; });
module.exports = { PIN, STORE, MARKER, RESUME_MARKER, AUDIT_GRANT_MARKER, Refusal, guard, authorize, catalogURL, identifier, cluster, migrations, vacant, privatePath, writePrivate, targetURL, target, migrationRows, hash, diagnostic, resumeIdentity, resumeState, resumeFile, readCheckpoint, auditReturningColumns, auditGrantSQL, readAuditDelta, main };
