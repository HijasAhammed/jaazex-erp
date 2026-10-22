'use strict';
// Deliberately single-target and single-migration. No inherited database URL or target overrides.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const APPROVAL = Object.freeze({
  database: 'jaazex_erp_dev_recovery_20261014_000437', oid: '91317',
  systemIdentifier: '7693253845535830348', host: '127.0.0.1', port: 5432,
  role: 'postgres', migration: '20261013200000_supplier_payment_idempotency',
  migrationHash: '599fed40db2f38a77d0bd39311be2e7c08db1e394d3414f88fe8071f346e3141',
  backupHash: 'da21d69b9a0189013c5e8b1d89adb8944ef69a6318e868a509ee3c87d9307dbc',
  reportHash: 'f3056d12b5181f09b2027d131001eacebca5e83579f0a129b0ef0f94dd87fdcb',
});
const directory = path.resolve(root, '../Security Backups/Supplier-Payments-20261014_000428-155b45');
const migrationDirectory = path.join(root, 'backend/prisma/migrations');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failureStage = 'operator authorization';
class RecoveryGuardError extends Error { constructor(code) { super(code); this.safeCode = code; } }
const requireGuard = (condition, code) => { if (!condition) throw new RecoveryGuardError(code); };

function authorize(argv, environment) {
  requireGuard((argv.length === 3 || (argv.length === 4 && ['--check-only','--verify-only'].includes(argv[3])))
    && argv[0] === '--recovery-database' && argv[1] === APPROVAL.database
    && argv[2] === '--confirm-migration13', 'EXPLICIT_RECOVERY_CONFIRMATION_REQUIRED');
  requireGuard(environment.JAAZEX_RECOVERY_MIGRATION_AUTHORIZED === APPROVAL.database, 'OPERATOR_AUTHORIZATION_REQUIRED');
  requireGuard(environment.NODE_ENV !== 'production' && !environment.DATABASE_URL
    && !environment.DIRECT_URL && !environment.NODE_OPTIONS
    && !Object.keys(environment).some(k => /^PRISMA_.*(BINARY|LIBRARY|URL|SCHEMA)/.test(k)), 'UNEXPECTED_EXECUTION_ENVIRONMENT');
  return APPROVAL.database;
}

function protectedConnection(readFile = fs.readFileSync) {
  let config, connection;
  try {
    config = require('dotenv').parse(readFile(path.join(root, 'backend/.env')));
    connection = new URL(config.DATABASE_URL);
  } catch { throw new RecoveryGuardError('PROTECTED_CREDENTIAL_UNAVAILABLE'); }
  requireGuard(['postgres:', 'postgresql:'].includes(connection.protocol)
    && ['localhost', APPROVAL.host].includes(connection.hostname)
    && (connection.port || '5432') === String(APPROVAL.port)
    && decodeURIComponent(connection.username) === APPROVAL.role
    && connection.password && !connection.hash
    && [...connection.searchParams.keys()].every(k => k === 'schema')
    && (connection.searchParams.get('schema') || 'public') === 'public', 'PROTECTED_CONNECTION_REJECTED');
  // The source pathname is never used to construct a client or child process.
  connection.hostname = APPROVAL.host;
  connection.pathname = '/' + APPROVAL.database;
  connection.search = '?schema=public';
  return connection.toString();
}

function validateIdentity(identity) {
  requireGuard(identity.database === APPROVAL.database && identity.oid === APPROVAL.oid
    && identity.system_identifier === APPROVAL.systemIdentifier
    && identity.server_address === APPROVAL.host && identity.port === APPROVAL.port
    && identity.version >= 160000 && identity.version < 170000
    && identity.role === APPROVAL.role && identity.owner === APPROVAL.role
    && identity.owns_payment && identity.owns_migrations && identity.can_migrate,
  'RECOVERY_CLUSTER_IDENTITY_OR_AUTHORITY_MISMATCH');
}

function validateMigrationState(rows, files, expected, completed = 12) {
  requireGuard(rows.length === completed && files.length === 13 && expected.length === 12,
    'MIGRATION_COUNT_MISMATCH');
  requireGuard(new Set(files.map(f => f.name)).size === 13
    && new Set(rows.map(r => r.migration_name)).size === completed, 'DUPLICATE_MIGRATION_METADATA');
  const approved = [...expected, {migration_name: APPROVAL.migration, checksum: APPROVAL.migrationHash}];
  requireGuard(files.every(f => approved.some(e => e.migration_name === f.name && e.checksum === f.checksum)),
    'MIGRATION_FILE_CHECKSUM_MISMATCH');
  requireGuard(rows.every(r => r.completed && !r.rolled_back
    && approved.some(e => e.migration_name === r.migration_name && e.checksum === r.checksum)
    && (completed === 13 || r.migration_name !== APPROVAL.migration)), 'MIGRATION_HISTORY_MISMATCH');
  const pending = files.filter(f => !rows.some(r => r.migration_name === f.name)).map(f => f.name);
  requireGuard(same(pending, completed === 12 ? [APPROVAL.migration] : []), 'UNEXPECTED_PENDING_MIGRATION');
}

function migrationFiles() {
  return fs.readdirSync(migrationDirectory).filter(n => fs.existsSync(path.join(migrationDirectory,n,'migration.sql')))
    .sort().map(name => ({name, checksum: hash(fs.readFileSync(path.join(migrationDirectory,name,'migration.sql')))}));
}

function buildChildEnvironment(connection, inherited = process.env) {
  const result = {DATABASE_URL: connection, NODE_ENV:'development', CI:'true', NO_COLOR:'1',
    PRISMA_HIDE_UPDATE_MESSAGE:'true', PRISMA_SKIP_POSTINSTALL_GENERATE:'true'};
  for (const k of ['SystemRoot','SYSTEMROOT','WINDIR','PATH','Path','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','COMSPEC','ComSpec','PATHEXT']) {
    if (inherited[k]) result[k] = inherited[k];
  }
  return result;
}

async function snapshot(client) {
  return client.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout='20000ms'");
    const q = sql => tx.$queryRawUnsafe(sql);
    const [identity] = await q(`SELECT current_database() database,current_user role,
      d.oid::text oid,pg_get_userbyid(d.datdba) owner,host(inet_server_addr()) server_address,
      inet_server_port() port,current_setting('server_version_num')::int version,
      c.system_identifier::text system_identifier,
      pg_has_role(current_user,p.relowner,'MEMBER') owns_payment,
      pg_has_role(current_user,m.relowner,'MEMBER') owns_migrations,
      (r.rolsuper OR (pg_has_role(current_user,d.datdba,'MEMBER')
       AND has_schema_privilege(current_user,'public','CREATE'))) can_migrate
      FROM pg_database d CROSS JOIN pg_control_system() c JOIN pg_roles r ON r.rolname=current_user
      JOIN pg_class p ON p.oid='public."SupplierPayment"'::regclass
      JOIN pg_class m ON m.oid='public._prisma_migrations'::regclass WHERE d.datname=current_database()`);
    validateIdentity(identity);
    const sessions = await q('SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()');
    requireGuard(!sessions.length, 'OTHER_RECOVERY_SESSIONS_PRESENT');
    const tables = await q("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
    const columns = await q("SELECT table_name,column_name,data_type,is_nullable,column_default,character_maximum_length,numeric_precision,numeric_scale FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position");
    const indexes = await q("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname");
    const constraints = await q("SELECT c.relname table_name,x.conname,x.contype::text,pg_get_constraintdef(x.oid) definition,x.convalidated FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,x.conname");
    const grants = await q("SELECT grantee,table_name,privilege_type,is_grantable FROM information_schema.role_table_grants WHERE table_schema='public' ORDER BY grantee,table_name,privilege_type");
    const roles = await q('SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolconnlimit,rolvaliduntil,rolbypassrls,rolconfig FROM pg_roles ORDER BY rolname');
    const memberships = await q('SELECT roleid::text,member::text,grantor::text,admin_option FROM pg_auth_members ORDER BY roleid,member,grantor');
    const acl = await q("SELECT c.relname,c.relkind::text,c.relowner::text,c.relacl::text FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','S') ORDER BY c.relname");
    const schemaAcl = await q("SELECT nspname,nspowner::text,nspacl::text FROM pg_namespace WHERE nspname='public'");
    const databaseAcl = await q('SELECT datacl::text,datdba::text FROM pg_database WHERE datname=current_database()');
    const business = {};
    for (const {tablename} of tables) {
      if (tablename === '_prisma_migrations') continue;
      requireGuard(/^[A-Za-z_]+$/.test(tablename), 'UNEXPECTED_TABLE_NAME');
      const hasId = columns.some(c => c.table_name === tablename && c.column_name === 'id');
      const rows = await q('SELECT * FROM "'+tablename+'" t ORDER BY '+(hasId ? 't.id' : 'to_jsonb(t)::text'));
      business[tablename] = {count:rows.length,sha256:hash(JSON.stringify(rows))};
    }
    const migrations = await q('SELECT migration_name,checksum,finished_at IS NOT NULL completed,rolled_back_at IS NOT NULL rolled_back FROM "_prisma_migrations" ORDER BY migration_name');
    const [inventory] = await q('SELECT sum(quantity*"averageCost")::text valuation FROM inventory_stocks');
    const grn = await q(`SELECT g."grnNumber",g.status,p."poNumber",p.status po_status,l."receivedQuantity"::text quantity,l."unitCost"::text unit_cost FROM "GoodsReceipt" g JOIN "PurchaseOrder" p ON p.id=g."purchaseOrderId" JOIN "GoodsReceiptLine" l ON l."goodsReceiptId"=g.id WHERE g."grnNumber"='JZX-GRN-000001' AND g."companyId"=p."companyId"`);
    const runtime = 'jaazex_dev_runtime_20261012_5862a873';
    const [runtimePrivileges] = await tx.$queryRawUnsafe(`SELECT has_table_privilege($1,'public."SupplierPayment"','SELECT') can_select,
      has_table_privilege($1,'public."SupplierPayment"','INSERT') can_insert,
      has_table_privilege($1,'public."SupplierPayment"','UPDATE') can_update,
      has_table_privilege($1,'public."SupplierPayment"','DELETE') can_delete,
      has_table_privilege($1,'public.user_permission_grants','SELECT') can_read_grants,
      has_table_privilege($1,'public.user_permission_grants','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') can_write_grants`,runtime);
    return {identity,migrations,business,inventoryValuation:inventory.valuation,grn,
      schema:{tables,columns,indexes,constraints,grants},roles,memberships,acl,schemaAcl,databaseAcl,runtimePrivileges};
  }, {isolationLevel:'RepeatableRead',timeout:120000});
}

function validateBaseline(current, baseline) {
  requireGuard(current && baseline && Object.keys(current.business || {}).length === 43
    && Object.keys(baseline.business || {}).length === 43, 'RESTORED_BASELINE_INCOMPLETE');
  for (const k of ['business','inventoryValuation','grn','schema','runtimePrivileges']) {
    requireGuard(current[k] !== undefined && baseline[k] !== undefined && same(current[k],baseline[k]), 'RESTORED_BASELINE_MISMATCH');
  }
}

function verifyRestoredDataAndSchema(before, after) {
  for (const k of ['business','inventoryValuation','grn','runtimePrivileges']) {
    requireGuard(same(before[k],after[k]), 'POST_MIGRATION_RECONCILIATION_FAILED');
  }
  const allowedColumns = ['requestId','payloadHash'];
  const allowedIndexes = ['SupplierPayment_companyId_requestId_key','SupplierPayment_companyId_supplierInvoiceId_paymentDate_idx'];
  const columnAdded = after.schema.columns.filter(c=>c.table_name==='SupplierPayment' && allowedColumns.includes(c.column_name));
  const indexAdded = after.schema.indexes.filter(i=>allowedIndexes.includes(i.indexname));
  const checkAdded = after.schema.constraints.filter(c=>c.conname==='SupplierPayment_request_pair_check');
  requireGuard(columnAdded.length===2 && columnAdded.every(c=>c.data_type==='text' && c.is_nullable==='YES' && c.column_default===null)
    && indexAdded.length===2 && checkAdded.length===1 && checkAdded[0].contype==='c' && checkAdded[0].convalidated,
  'EXPECTED_SUPPLIER_PAYMENT_SCHEMA_MISSING');
  requireGuard(indexAdded.some(i=>i.indexdef==='CREATE UNIQUE INDEX "SupplierPayment_companyId_requestId_key" ON public."SupplierPayment" USING btree ("companyId", "requestId")')
    && indexAdded.some(i=>i.indexdef==='CREATE INDEX "SupplierPayment_companyId_supplierInvoiceId_paymentDate_idx" ON public."SupplierPayment" USING btree ("companyId", "supplierInvoiceId", "paymentDate")'), 'EXPECTED_SUPPLIER_PAYMENT_INDEX_MISMATCH');
  const stripped = {tables:after.schema.tables,
    columns:after.schema.columns.filter(c=>!columnAdded.includes(c)),
    indexes:after.schema.indexes.filter(i=>!indexAdded.includes(i)),
    constraints:after.schema.constraints.filter(c=>!checkAdded.includes(c)),grants:after.schema.grants};
  requireGuard(same(stripped,before.schema), 'UNEXPECTED_SCHEMA_CHANGE');
  return {columnAdded,indexAdded,checkAdded};
}

function verifyPostMigration(before, after, files, expected) {
  validateMigrationState(after.migrations,files,expected,13);
  const added = verifyRestoredDataAndSchema(before,after);
  for (const k of ['identity','roles','memberships','acl','schemaAcl','databaseAcl']) {
    requireGuard(same(before[k],after[k]), 'POST_MIGRATION_PRIVILEGE_RECONCILIATION_FAILED');
  }
  return added;
}

async function freshPostMigrationClient(previous, connection, createClient) {
  // ALTER TABLE invalidates SELECT * prepared-result shapes. Never reuse the old pool after DDL.
  await previous.$disconnect();
  return createClient(connection);
}

async function main(argv = process.argv.slice(2), environment = process.env) {
  authorize(argv,environment); // No credential/config/database imports before operator authorization.
  requireGuard(!fs.existsSync(path.join(directory,'migration13-recovery-verification.json')), 'REHEARSAL_REPORT_ALREADY_EXISTS');
  failureStage = 'protected recovery attestation';
  const reportBytes = fs.readFileSync(path.join(directory,'restore-rehearsal-'+APPROVAL.database+'.json'));
  requireGuard(hash(reportBytes) === APPROVAL.reportHash, 'RECOVERY_ATTESTATION_CHECKSUM_MISMATCH');
  const report = JSON.parse(reportBytes);
  requireGuard(report.success && report.recoveryDatabase===APPROVAL.database && report.recoveryOid===APPROVAL.oid
    && report.restoreExitCode===0 && report.allBusinessCountsAndHashesMatch && report.completedMigrations===12
    && report.backupSha256===APPROVAL.backupHash, 'RECOVERY_ATTESTATION_INVALID');
  const dump = path.join(directory,'jaazex_erp_dev_20261012_5862a873.dump');
  requireGuard(hash(fs.readFileSync(dump))===APPROVAL.backupHash,'BACKUP_CHECKSUM_MISMATCH');
  const files = migrationFiles();
  validateMigrationState(report.restored.migrations,files,report.restored.migrations);
  failureStage = 'protected owner credential';
  const connection = protectedConnection();
  const credentialPaths = ['backend/.env','backend/.env.development.local','backend/.env.development.migration.local'];
  const credentialsBefore = credentialPaths.map(p=>hash(fs.readFileSync(path.join(root,p))));
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient({datasources:{db:{url:connection}},log:[]});
  let lock;
  try {
    // Single-connection pool keeps the advisory lock on this session throughout deployment.
    const lockedUrl = new URL(connection); lockedUrl.searchParams.set('connection_limit','1');
    lock = new PrismaClient({datasources:{db:{url:lockedUrl.toString()}},log:[]});
    await db.$disconnect();
    failureStage = argv[3] === '--verify-only' ? 'read-only post-migration verification' : 'read-only recovery preflight';
    const before = await snapshot(lock);
    if (argv[3] === '--verify-only') {
      validateMigrationState(before.migrations,files,report.restored.migrations,13);
      const added = verifyRestoredDataAndSchema(report.restored,before);
      const checkpointPath = path.join(directory,'migration13-recovery-preflight.json');
      const checkpoint = fs.existsSync(checkpointPath) ? JSON.parse(fs.readFileSync(checkpointPath)) : null;
      if(checkpoint) verifyPostMigration(checkpoint.before,before,files,report.restored.migrations);
      requireGuard(credentialsBefore.every((h,i)=>h===hash(fs.readFileSync(path.join(root,credentialPaths[i])))), 'PROTECTED_CONFIGURATION_CHANGED');
      const output = path.join(directory,'migration13-recovery-verification.json');
      fs.writeFileSync(output,JSON.stringify({success:true,verifiedAt:new Date().toISOString(),database:APPROVAL.database,
        migration:APPROVAL.migration,migrationHash:APPROVAL.migrationHash,completedMigrations:13,allChecksumsMatch:true,
        verificationOnly:true,migrationRetried:false,all43BusinessHashesUnchanged:true,tableAndRuntimePrivilegesUnchanged:true,
        roleAttributeBaselineAvailable:Boolean(checkpoint),roleDdlInMigration:false,credentialsUnchanged:true,
        added,baseline:report.restored,after:before},null,2)+'\n',{flag:'wx'});
      console.log('RECOVERY_MIGRATION_VERIFIED:'+JSON.stringify({database:APPROVAL.database,completedMigrations:13,
        allChecksumsMatch:true,allBusinessHashesUnchanged:true,inventoryValuation:before.inventoryValuation,
        verificationOnly:true,migrationRetried:false,roleAttributeBaselineAvailable:Boolean(checkpoint),
        runtimePrivileges:before.runtimePrivileges,report:output}));
      return;
    }
    validateMigrationState(before.migrations,files,report.restored.migrations);
    validateBaseline(before,report.restored);
    if (argv[3] === '--check-only') {
      console.log('RECOVERY_PREFLIGHT_VERIFIED:'+JSON.stringify({database:APPROVAL.database,
        migrations:12,pending:APPROVAL.migration,allChecksumsMatch:true,restoredBaselineMatches:true,
        clusterAndOidMatch:true,otherSessions:0,migrationRole:APPROVAL.role,runtimePrivileges:before.runtimePrivileges}));
      return;
    }
    const [acquired] = await lock.$queryRawUnsafe('SELECT pg_try_advisory_lock(413132,13) acquired');
    requireGuard(acquired.acquired,'RECOVERY_MIGRATION_ALREADY_RUNNING');
    const scratch = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'jaazex-recovery-13-'));
    fs.writeFileSync(path.join(scratch,'schema.prisma'),'datasource db {\n provider = "postgresql"\n url = env("DATABASE_URL")\n}\n',{flag:'wx'});
    fs.mkdirSync(path.join(scratch,'migrations'));
    fs.writeFileSync(path.join(scratch,'migrations/migration_lock.toml'),'provider = "postgresql"\n',{flag:'wx'});
    for(const f of files) {
      const bytes=fs.readFileSync(path.join(migrationDirectory,f.name,'migration.sql'));
      requireGuard(hash(bytes)===f.checksum,'MIGRATION_CHANGED_BEFORE_EXECUTION');
      fs.mkdirSync(path.join(scratch,'migrations',f.name));
      fs.writeFileSync(path.join(scratch,'migrations',f.name,'migration.sql'),bytes,{flag:'wx'});
    }
    // Independently verify the target, baseline and only-pending migration immediately before the child.
    const immediate = await snapshot(lock);
    validateBaseline(immediate,report.restored);
    validateMigrationState(immediate.migrations,migrationFiles(),report.restored.migrations);
    fs.writeFileSync(path.join(directory,'migration13-recovery-preflight.json'),JSON.stringify({verifiedAt:new Date().toISOString(),before:immediate},null,2)+'\n',{flag:'wx'});
    failureStage = 'approved migration execution';
    const result = spawnSync(process.execPath,[require.resolve('prisma/build/index.js'),'migrate','deploy','--schema',path.join(scratch,'schema.prisma')],
      {cwd:scratch,env:buildChildEnvironment(connection,environment),encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
    // Never echo captured Prisma output: it may include connection details.
    requireGuard(!result.error && result.status===0,'MIGRATION_COMMAND_FAILED_STOP_NO_RETRY');
    failureStage = 'fresh-connection post-migration verification';
    lock = await freshPostMigrationClient(lock,lockedUrl.toString(),url=>new PrismaClient({datasources:{db:{url}},log:[]}));
    const after = await snapshot(lock);
    const added = verifyPostMigration(before,after,migrationFiles(),report.restored.migrations);
    requireGuard(credentialsBefore.every((h,i)=>h===hash(fs.readFileSync(path.join(root,credentialPaths[i])))), 'PROTECTED_CONFIGURATION_CHANGED');
    const output = path.join(directory,'migration13-recovery-verification.json');
    fs.writeFileSync(output,JSON.stringify({success:true,verifiedAt:new Date().toISOString(),database:APPROVAL.database,
      migration:APPROVAL.migration,migrationHash:APPROVAL.migrationHash,backupHash:APPROVAL.backupHash,
      migrationExitCode:result.status,completedMigrations:13,allChecksumsMatch:true,all43BusinessHashesUnchanged:true,
      rolesAndPrivilegesUnchanged:true,credentialsUnchanged:true,added,before,after},null,2)+'\n',{flag:'wx'});
    console.log('RECOVERY_MIGRATION_VERIFIED:'+JSON.stringify({database:APPROVAL.database,migration:APPROVAL.migration,
      completedMigrations:13,allChecksumsMatch:true,businessTables:Object.keys(after.business).length,
      allBusinessHashesUnchanged:true,inventoryValuation:after.inventoryValuation,rolesAndPrivilegesUnchanged:true,
      runtimePrivileges:after.runtimePrivileges,report:output}));
  } finally {
    if(lock) await lock.$disconnect(); // releases session advisory lock, even on failure.
    await db.$disconnect();
  }
}

if(require.main===module) main().catch(error=>{
  const code = error instanceof RecoveryGuardError ? error.safeCode : 'SENSITIVE_DIAGNOSTICS_SUPPRESSED';
  const sqlState = /^[0-9A-Z]{5}$/.test(error.meta?.code || '') ? error.meta.code : undefined;
  console.error('Recovery migration stopped: '+JSON.stringify({stage:failureStage,code,sqlState})+'. No automatic retry, reset or rollback.');
  process.exitCode=1;
});
module.exports={APPROVAL,authorize,protectedConnection,validateIdentity,validateMigrationState,buildChildEnvironment,validateBaseline,verifyPostMigration,verifyRestoredDataAndSchema,freshPostMigrationClient,RecoveryGuardError};
