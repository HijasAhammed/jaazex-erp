'use strict';
// Explicit standalone runner: not included by normal Vitest discovery.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const h = require('../scripts/refresh-verification.cjs');
const evidence = { tests: [], sessions: [], protectedDatabasesAccessed: 0, servicesRestarted: 0 };
let owner, runtime, originalTransaction, secrets, checkpoint;
let stage = 'authorization', operation = 'validate runner approval';
const resumeId = process.env.JAAZEX_REFRESH_RESUME_ID;
let reportName = 'verification.json';
const rawSecrets = [];
const logs = [];
const savedConsole = {};
function latch() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  // Attach a handler immediately; test orchestration still observes rejection.
  promise.catch(() => {});
  const timer = setTimeout(() => reject(new Error('BARRIER_TIMEOUT')), 6000);
  return { promise, release: () => { clearTimeout(timer); resolve(); } };
}
async function blocked(waiter, blocker) {
  const end = Date.now() + 4000;
  while (Date.now() < end) {
    const [r] = await owner.$queryRawUnsafe('SELECT pg_blocking_pids($1::int) blockers', waiter);
    if (r.blockers.includes(blocker)) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error('EXPECTED_DATABASE_BLOCK_NOT_OBSERVED');
}
function instrument(hooks = {}) {
  let index = 0;
  runtime.$transaction = (callback, options) => originalTransaction(async tx => {
    const n = index++;
    const [session] = await tx.$queryRawUnsafe('SELECT pg_backend_pid() pid,current_database() database,current_user role');
    assert.equal(session.database, h.PIN.database); assert.equal(session.role, h.PIN.runtimeRole);
    evidence.sessions.push(session);
    hooks.session?.(n, session.pid);
    const model = new Proxy(tx.refreshToken, { get(model, key) {
      if (key === 'findUnique') return async args => { const row = await model.findUnique(args); await hooks.read?.(n, row); return row; };
      if (key === 'updateMany') return async args => {
        await hooks.beforeUpdate?.(n, args);
        const result = await model.updateMany(args);
        await hooks.afterUpdate?.(n, args, result); return result;
      };
      if (key === 'create') return async args => {
        const changed = hooks.create ? await hooks.create(n, args) : args;
        return model.create(changed);
      };
      const value = model[key]; return typeof value === 'function' ? value.bind(model) : value;
    } });
    const proxy = new Proxy(tx, { get(target, key) { if (key === 'refreshToken') return model; const value = target[key]; return typeof value === 'function' ? value.bind(target) : value; } });
    return callback(proxy);
  }, { ...options, timeout: 15000, maxWait: 5000 });
  return () => { runtime.$transaction = originalTransaction; };
}
async function test(name, body) {
  stage = 'authentication tests'; operation = name;
  try { const result = await body(); evidence.tests.push({ name, status: 'PASS', ...result }); }
  catch (error) {
    evidence.tests.push({ name, status: 'FAIL', diagnostic: h.diagnostic(error, stage, operation) });
    throw error;
  } finally { if (runtime && originalTransaction) runtime.$transaction = originalTransaction; }
}
async function main() {
  h.guard(process.env.JAAZEX_REFRESH_TEST_APPROVED === (resumeId ? h.RESUME_MARKER : h.MARKER) && process.argv.length === 2, 'EXACT_TEST_APPROVAL_REQUIRED');
  if (resumeId) reportName = h.resumeFile(resumeId, 'verification.json');
  stage = 'protected evidence'; operation = 'verify original checkpoint and amendment';
  h.privatePath(h.STORE);
  h.guard(!fs.existsSync(path.join(h.STORE, reportName)), 'EXISTING_VERIFICATION_EVIDENCE');
  for (const file of ['checkpoint.json', 'secrets.json']) h.privatePath(path.join(h.STORE, file));
  secrets = JSON.parse(fs.readFileSync(path.join(h.STORE, 'secrets.json')));
  const envelope = JSON.parse(fs.readFileSync(path.join(h.STORE, 'checkpoint.json')));
  const mac = crypto.createHmac('sha256', secrets.signing).update(JSON.stringify(envelope.checkpoint)).digest('hex');
  h.guard(/^[a-f0-9]{64}$/.test(envelope.mac) && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(envelope.mac)), 'CHECKPOINT_SIGNATURE_INVALID');
  checkpoint = envelope.checkpoint;
  h.guard(checkpoint.database === h.PIN.database && checkpoint.cluster === h.PIN.cluster, 'CHECKPOINT_TARGET_INVALID');
  let source = checkpoint.source, amendment;
  if (resumeId) {
    const name = path.join(h.STORE, h.resumeFile(resumeId, 'amendment.json')); h.privatePath(name);
    const signed = JSON.parse(fs.readFileSync(name)); amendment = signed.amendment;
    const expected = crypto.createHmac('sha256', secrets.signing).update(JSON.stringify(amendment)).digest('hex');
    h.guard(/^[a-f0-9]{64}$/.test(signed.mac || '') && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signed.mac)), 'AMENDMENT_SIGNATURE_INVALID');
    h.resumeIdentity(checkpoint);
    h.guard(amendment.attemptId === resumeId && amendment.database === h.PIN.database && amendment.oid === '104108'
      && amendment.cluster === h.PIN.cluster && amendment.preflight === 'PASS'
      && amendment.checkpointHash === h.hash(fs.readFileSync(path.join(h.STORE, 'checkpoint.json'))), 'AMENDMENT_IDENTITY_MISMATCH');
    h.guard(amendment.auditDelta, 'SIGNED_AUDIT_DELTA_REQUIRED');
    const delta = h.readAuditDelta(amendment.auditDelta.file, secrets.signing, amendment.checkpointHash);
    h.guard(delta.hash === amendment.auditDelta.hash, 'AUDIT_DELTA_CHANGED');
    evidence.auditPrivilegeDelta = { file: delta.file, hash: delta.hash, table: delta.delta.table, columns: delta.delta.columns, sql: delta.delta.sql };
    for (const [name, hash] of Object.entries(amendment.preserved)) h.guard(h.hash(fs.readFileSync(path.join(h.STORE, name))) === hash, 'ORIGINAL_EVIDENCE_CHANGED');
    source = { ...amendment.source, 'backend/src/services/auth.service.ts': checkpoint.source['backend/src/services/auth.service.ts'] };
    const secretName = path.join(h.STORE, h.resumeFile(resumeId, 'secrets.json')); h.privatePath(secretName);
    secrets = { ...secrets, ...JSON.parse(fs.readFileSync(secretName)) };
    evidence.resumeId = resumeId; evidence.preflight = amendment.baseline; evidence.preflightPrivileges = amendment.privileges;
  }
  for (const [file, hash] of Object.entries(source)) h.guard(h.hash(fs.readFileSync(path.resolve(__dirname, '../..', file))) === hash, 'SOURCE_CHANGED');
  h.guard(process.env.DATABASE_URL === h.targetURL(h.PIN.runtimeRole, secrets.runtime) && process.env.TEST_DATABASE_URL === process.env.DATABASE_URL, 'RUNTIME_CONFIGURATION_MISMATCH');
  for (const key of Object.keys(process.env)) h.guard(!/ADMIN|MIGRATION/.test(key), 'ADMIN_ENVIRONMENT_REJECTED');
  for (const key of ['error', 'warn', 'info', 'debug', 'log']) {
    savedConsole[key] = console[key]; console[key] = (...args) => { logs.push(args.map(v => typeof v === 'string' ? v : JSON.stringify(v)).join(' ')); };
  }
  rawSecrets.push(...Object.values(secrets), process.env.DATABASE_URL);
  // Prevent dotenv from reading any local application environment file.
  require('dotenv').config = () => ({ parsed: {} });
  require('tsx/cjs/api').register();
  const { PrismaClient } = require('@prisma/client');
  stage = 'runner preflight'; operation = 'owner identity and migrations';
  owner = new PrismaClient({ datasources: { db: { url: h.targetURL(h.PIN.migrationRole, secrets.migration) } }, log: [] });
  await h.target(owner, checkpoint, h.PIN.migrationRole); await h.migrationRows(owner);
  const { prisma } = require('../src/config/database.ts'); runtime = prisma;
  operation = 'runtime identity and privilege verification';
  await h.target(runtime, checkpoint, h.PIN.runtimeRole);
  originalTransaction = runtime.$transaction.bind(runtime);
  const [privileges] = await runtime.$queryRawUnsafe(`SELECT rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolinherit,
    EXISTS(SELECT 1 FROM pg_auth_members WHERE member=pg_roles.oid) memberships,
    has_table_privilege(current_user,'public."SupplierPayment"','INSERT') finance_write,
    has_table_privilege(current_user,'public.refresh_tokens','DELETE') token_delete FROM pg_roles WHERE rolname=current_user`);
  assert(Object.values(privileges).every(v => v === false)); evidence.runtimePrivileges = privileges;
  const { PasswordService } = require('../src/services/password.service.ts');
  const { AuthService } = require('../src/services/auth.service.ts');
  const { TokenService } = require('../src/services/token.service.ts');
  stage = 'synthetic fixtures'; operation = 'verify empty state and create minimum authentication fixtures';
  assert.equal(await owner.company.count(), 0);
  assert.equal(await owner.user.count(), 0);
  assert.equal(await owner.refreshToken.count(), 0);
  const company = await owner.company.create({ data: { companyCode: 'REFRESH-4E2', name: 'Synthetic refresh verification', country: 'INDIA', currency: 'INR' } });
  const role = await owner.role.create({ data: { name: 'COMPANY_ADMIN' } });
  const permission = await owner.permission.create({ data: { name: 'users.read', module: 'users' } });
  await owner.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  const user = await owner.user.create({ data: { companyId: company.id, roleId: role.id, email: 'refresh-4e2@example.test', fullName: 'Synthetic verification user', passwordHash: await PasswordService.hash(secrets.fixturePassword) } });
  evidence.fixtures = { companies: 1, users: 1, roles: 1, permissions: 1, rolePermissions: 1 };
  async function login() {
    const result = await AuthService.login({ email: user.email, password: secrets.fixturePassword });
    rawSecrets.push(result.tokens.refreshToken, result.tokens.accessToken);
    return result.tokens.refreshToken;
  }
  async function record(token) { return owner.refreshToken.findUniqueOrThrow({ where: { tokenHash: TokenService.hashToken(token) } }); }
  async function family(id) { return owner.refreshToken.findMany({ where: { familyId: id }, orderBy: { createdAt: 'asc' } }); }
  async function refresh(token) { const result = await AuthService.refresh(token); rawSecrets.push(result.refreshToken, result.accessToken); return result; }
  async function rejectReuse(token) { await assert.rejects(refresh(token), e => e.code === 'TOKEN_REVOKED' && e.statusCode === 401); }
  await test('normal rotation', async () => {
    const token = await login(), before = await record(token); const result = await refresh(token);
    assert.equal((await record(token)).isRevoked, true);
    const rows = await family(before.familyId); assert.equal(rows.length, 2);
    assert.equal((await record(result.refreshToken)).isRevoked, false);
    assert.equal(typeof result.accessToken, 'string');
    return { originalRevoked: true, replacements: 1 };
  });
  await test('concurrent same-token rotation', async () => {
    const token = await login(), old = await record(token);
    const bothRead = latch(), winnerUpdated = latch(), releaseWinner = latch(); let reads = 0; const pids = [];
    instrument({ session(n, pid) { pids[n] = pid; }, async read() { if (++reads === 2) bothRead.release(); await bothRead.promise; },
      async afterUpdate(n, args, result) { if (args.where.id && result.count === 1) { evidence.winner = n; winnerUpdated.release(); await releaseWinner.promise; } } });
    const operations = [refresh(token), refresh(token)]; const settled = Promise.allSettled(operations);
    await winnerUpdated.promise;
    assert.notEqual(pids[0], pids[1]); await blocked(pids[1 - evidence.winner], pids[evidence.winner]); releaseWinner.release();
    const results = await settled;
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const loser = results.find(r => r.status === 'rejected'); assert.equal(loser.reason.code, 'TOKEN_REVOKED');
    assert.equal(loser.reason.statusCode, 401);
    runtime.$transaction = originalTransaction;
    const rows = await family(old.familyId); assert.equal(rows.length, 2); assert(rows.every(r => r.isRevoked));
    const winner = results.find(r => r.status === 'fulfilled'); await rejectReuse(winner.value.refreshToken);
    return { successes: 1, authenticationRejections: 1, replacements: 1, replacementUsable: false, distinctSessions: true, lockWaitObserved: true };
  });
  await test('replacement-write rollback', async () => {
    const token = await login(), old = await record(token);
    instrument({ create(n, args) { return { ...args, data: { ...args.data, tokenHash: old.tokenHash } }; } });
    await assert.rejects(refresh(token), e => { evidence.deliberateWriteFailure = h.diagnostic(e, stage, operation); return e.code === 'P2002'; });
    runtime.$transaction = originalTransaction;
    assert.equal((await record(token)).isRevoked, false); assert.equal((await family(old.familyId)).length, 1);
    await refresh(token); assert.equal((await family(old.familyId)).length, 2);
    return { databaseError: 'P2002', originalUsableAfterRollback: true, retrySucceeded: true };
  });
  let unrelatedToken, unrelatedBefore;
  await test('consumed-token reuse', async () => {
    const token = await login(), old = await record(token); unrelatedToken = await login(); unrelatedBefore = await record(unrelatedToken);
    await refresh(token); await rejectReuse(token);
    assert((await family(old.familyId)).every(r => r.isRevoked)); assert.equal((await family(old.familyId)).length, 2);
    assert.deepEqual(await record(unrelatedToken), unrelatedBefore);
    return { reuseCode: 'TOKEN_REVOKED', familyRevoked: true, replacements: 1 };
  });
  await test('unrelated-family preservation', async () => {
    assert.deepEqual(await record(unrelatedToken), unrelatedBefore); await refresh(unrelatedToken);
    return { unrelatedRowUnchangedByRevocation: true, unrelatedUsable: true };
  });
  await test('winner rollback with waiting request', async () => {
    const token = await login(), old = await record(token); const firstConsumed = latch(), releaseFailure = latch(); const pids = [];
    instrument({ session(n, pid) { pids[n] = pid; }, async afterUpdate(n, args, result) {
      if (n === 0 && args.where.id && result.count === 1) { firstConsumed.release(); await releaseFailure.promise; }
    }, create(n, args) { return n === 0 ? { ...args, data: { ...args.data, tokenHash: old.tokenHash } } : args; } });
    const first = refresh(token); const firstResult = first.then(value => ({ value }), error => ({ error })); await firstConsumed.promise;
    const second = refresh(token); const both = Promise.allSettled([first, second]);
    const pidReady = Date.now() + 4000; while (!pids[1] && Date.now() < pidReady) await new Promise(resolve => setImmediate(resolve));
    await blocked(pids[1], pids[0]); releaseFailure.release();
    const results = await both; assert.equal((await firstResult).error.code, 'P2002'); assert.equal(results[1].status, 'fulfilled');
    runtime.$transaction = originalTransaction;
    const rows = await family(old.familyId); assert.equal(rows.length, 2); assert.equal(rows.filter(r => !r.isRevoked).length, 1);
    return { failedWriter: 'P2002', waitingWriterSucceeded: true, validReplacements: 1, lockWaitObserved: true };
  });
  await test('family/descendant concurrency', async () => {
    const parent = await login(), old = await record(parent), child = await refresh(parent);
    const childConsumed = latch(), releaseChild = latch(); const pids = [];
    instrument({ session(n, pid) { pids[n] = pid; }, async afterUpdate(n, args, result) {
      if (n === 0 && args.where.id && result.count === 1) { childConsumed.release(); await releaseChild.promise; }
    } });
    const descendant = refresh(child.refreshToken); const outcome = descendant.then(value => ({ value }), error => ({ error })); await childConsumed.promise;
    const reuse = refresh(parent); const resultsPromise = Promise.allSettled([descendant, reuse]);
    const end = Date.now() + 4000; while (!pids[1] && Date.now() < end) await new Promise(resolve => setImmediate(resolve));
    await blocked(pids[1], pids[0]); releaseChild.release();
    const results = await resultsPromise; assert.equal(results[0].status, 'fulfilled'); assert.equal(results[1].status, 'rejected');
    assert.equal(results[1].reason.code, 'TOKEN_REVOKED'); runtime.$transaction = originalTransaction;
    const rows = await family(old.familyId); const escaped = rows.filter(r => !r.isRevoked).length;
    evidence.familyRace = { familyRows: rows.length, revoked: rows.filter(r => r.isRevoked).length, escaped, descendantCreated: Boolean((await outcome).value) };
    // Record the security finding without concealing it or aborting reconciliation.
    if (escaped) return { status: 'FAIL', confirmedDefect: 'CONCURRENT_DESCENDANT_ESCAPES_FAMILY_REVOCATION', ...evidence.familyRace };
    return { ...evidence.familyRace };
  });
  await test('nondisclosure', async () => {
    const audits = await owner.auditLog.findMany();
    const diagnostic = JSON.stringify({ logs, audits, diagnostics: evidence });
    assert(!/postgres(?:ql)?:\/\//i.test(diagnostic));
    for (const secret of rawSecrets) assert(!diagnostic.includes(secret));
    evidence.auditCounts = audits.reduce((counts, a) => { counts[a.event] = (counts[a.event] || 0) + 1; return counts; }, {});
    return { capturedLogEntries: logs.length, auditRows: audits.length, rawSecretMatches: 0 };
  });
  await h.migrationRows(owner);
  stage = 'final reconciliation'; operation = 'identity migrations privileges fixtures and evidence';
  await h.target(owner, checkpoint, h.PIN.migrationRole); await h.target(runtime, checkpoint, h.PIN.runtimeRole);
  const business = {};
  for (const model of ['supplierInvoice', 'supplierPayment', 'purchaseOrder', 'goodsReceipt', 'inventoryStock', 'stockMovement']) { business[model] = await owner[model].count(); assert.equal(business[model], 0); }
  evidence.businessRecords = business;
  evidence.tablePrivileges = await owner.$queryRawUnsafe("SELECT table_name,privilege_type FROM information_schema.role_table_grants WHERE grantee=$1 AND table_schema='public' ORDER BY table_name,privilege_type", h.PIN.runtimeRole);
  evidence.auditColumnPrivileges = [];
  for (const column of h.auditReturningColumns(checkpoint)) {
    const [r] = await runtime.$queryRawUnsafe('SELECT has_column_privilege(current_user,\'public.audit_logs\',$1,\'SELECT\') allowed', column);
    assert.equal(r.allowed, true); evidence.auditColumnPrivileges.push({ column, select: r.allowed });
  }
  const [auditTable] = await runtime.$queryRawUnsafe("SELECT has_table_privilege(current_user,'public.audit_logs','SELECT') table_select,has_table_privilege(current_user,'public.audit_logs','UPDATE') audit_update,has_table_privilege(current_user,'public.audit_logs','DELETE') audit_delete");
  assert(Object.values(auditTable).every(v => v === false)); evidence.auditTablePrivileges = auditTable;
  const expectedPrivileges = {
    companies: ['SELECT'], users: ['SELECT'], roles: ['SELECT'], permissions: ['SELECT'], role_permissions: ['SELECT'], user_permission_grants: ['SELECT'],
    refresh_tokens: ['INSERT', 'SELECT', 'UPDATE'], audit_logs: ['INSERT'],
  };
  for (const row of evidence.tablePrivileges) assert(expectedPrivileges[row.table_name]?.includes(row.privilege_type));
  evidence.onlyApprovedDatabaseCreated = checkpoint.onlyApprovedDatabaseCreated;
  evidence.migrations = 13; evidence.database = h.PIN.database; evidence.oid = checkpoint.oid; evidence.cluster = h.PIN.cluster;
  evidence.refreshTokens = await owner.refreshToken.count(); evidence.userGrants = await owner.userPermissionGrant.count(); assert.equal(evidence.userGrants, 0);
  evidence.authenticationCounts = { users: await owner.user.count(), companies: await owner.company.count(), roles: await owner.role.count(), permissions: await owner.permission.count(), rolePermissions: await owner.rolePermission.count(), auditLogs: await owner.auditLog.count() };
  if (amendment) {
    for (const [name, hash] of Object.entries(amendment.preserved)) assert.equal(h.hash(fs.readFileSync(path.join(h.STORE, name))), hash);
    evidence.originalEvidencePreserved = true;
  }
  evidence.overall = evidence.tests.some(t => t.status !== 'PASS') ? 'FAIL' : 'PASS';
}
main().catch(error => {
  evidence.overall = 'FAIL'; evidence.stopped = true;
  evidence.failureCode = /^[A-Z0-9_]+$/.test(error.safeCode || error.code || '') ? (error.safeCode || error.code) : 'PRIVATE_DIAGNOSTICS_SUPPRESSED';
  evidence.failure = h.diagnostic(error, stage, operation);
}).finally(async () => {
  await runtime?.$disconnect(); await owner?.$disconnect();
  for (const [key, fn] of Object.entries(savedConsole)) console[key] = fn;
  try { h.writePrivate(reportName, evidence); } catch { process.exitCode = 1; return; }
  console.log(JSON.stringify({ status: evidence.overall, tests: evidence.tests.map(t => ({ name: t.name, status: t.status })), evidence: h.STORE }));
  if (evidence.overall !== 'PASS') process.exitCode = 1;
});
