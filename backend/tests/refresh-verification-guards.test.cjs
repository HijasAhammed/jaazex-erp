'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const h = require('../scripts/refresh-verification.cjs');
const env = () => ({ JAAZEX_REFRESH_VERIFICATION_APPROVED: h.MARKER, JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE: __filename });
test('exact approval and command required', () => {
  assert.doesNotThrow(() => h.authorize(['--create-and-verify'], env()));
  for (const args of [[], ['prepare'], ['--create-and-verify', '--database', h.PIN.database]]) assert.throws(() => h.authorize(args, env()));
  for (const marker of ['', '4D-3G8-STAGE2', '4E-2:other']) assert.throws(() => h.authorize(['--create-and-verify'], { ...env(), JAAZEX_REFRESH_VERIFICATION_APPROVED: marker }));
});
test('inherited connection/configuration rejected', () => {
  for (const key of ['DATABASE_URL', 'TEST_DATABASE_URL', 'DIRECT_URL', 'NODE_OPTIONS', 'JAAZEX_ISOLATED_DEV', 'PRISMA_QUERY_ENGINE_BINARY']) {
    assert.throws(() => h.authorize(['--create-and-verify'], { ...env(), [key]: 'unexpected' }));
  }
});
test('explicit absolute credential path required', () => {
  for (const value of [undefined, '', 'relative.credentials', 'bad\npath']) assert.throws(() => h.authorize(['--create-and-verify'], { ...env(), JAAZEX_REFRESH_ADMIN_CREDENTIAL_FILE: value }));
});
test('catalog and administrator pinned; no secret-bearing rejection text', () => {
  const password = 'synthetic-private-value';
  assert.equal(h.catalogURL(`postgresql://postgres:${password}@127.0.0.1:5432/postgres`).pathname, '/postgres');
  for (const url of [`postgresql://postgres:${password}@localhost:5432/postgres`, `postgresql://postgres:${password}@127.0.0.1:5433/postgres`,
    `postgresql://postgres:${password}@127.0.0.1:5432/jaazex_erp`, `postgresql://other:${password}@127.0.0.1:5432/postgres`, 'invalid']) {
    assert.throws(() => h.catalogURL(url), e => !e.message.includes(password));
  }
});
test('only exact identifiers accepted including injection refusal', () => {
  assert.equal(h.identifier(h.PIN.database), '"' + h.PIN.database + '"');
  for (const value of ['jaazex_erp', 'jaazex_erp_dev_20261012_5862a873', 'jaazex_erp_test_1792049170361_fc362c72', 'jaazex_erp_dev_recovery_1', h.PIN.database + ';DROP DATABASE postgres']) assert.throws(() => h.identifier(value));
});
test('cluster/version/catalog mismatch rejected', () => {
  const c = { database: 'postgres', role: 'postgres', address: '127.0.0.1', port: 5432, version: 160000, cluster: h.PIN.cluster, superuser: true };
  assert.doesNotThrow(() => h.cluster(c));
  for (const change of [{ database: h.PIN.database }, { role: 'other' }, { version: 170000 }, { cluster: '1' }, { port: 5433 }, { superuser: false }]) assert.throws(() => h.cluster({ ...c, ...change }));
});
test('collision or existing evidence refuses setup', () => {
  assert.doesNotThrow(() => h.vacant([], [], false));
  for (const args of [[[{}], [], false], [[], [{}], false], [[], [], true]]) assert.throws(() => h.vacant(...args));
});
test('incorrect migration inventory/checksums rejected', () => {
  const { MIGRATIONS } = require('../scripts/browser-acceptance.cjs');
  const rows = Object.entries(MIGRATIONS).map(([migration_name, checksum]) => ({ migration_name, checksum, completed: true, rolled_back: false }));
  assert.doesNotThrow(() => h.migrations(rows));
  assert.throws(() => h.migrations(rows.slice(1)));
  assert.throws(() => h.migrations(rows.map((r, i) => i ? r : { ...r, checksum: 'wrong' })));
  assert.throws(() => h.migrations(rows.map((r, i) => i ? r : { ...r, completed: false })));
});
test('real process refuses before credential loading or database initialization', () => {
  const child = spawnSync(process.execPath, [require.resolve('../scripts/refresh-verification.cjs'), '--create-and-verify'], { env: {}, encoding: 'utf8' });
  assert.equal(child.status, 1);
  assert.match(child.stderr, /EXACT_APPROVAL_REQUIRED/);
});
test('resume authorization cannot authorize creation or arbitrary targets', () => {
  const approved = { ...env(), JAAZEX_REFRESH_VERIFICATION_APPROVED: h.RESUME_MARKER };
  assert.doesNotThrow(() => h.authorize(['--resume-and-verify'], approved));
  assert.throws(() => h.authorize(['--create-and-verify'], approved));
  assert.throws(() => h.authorize(['--resume-and-verify'], env()));
  assert.throws(() => h.authorize(['--resume-and-verify', '--database', 'other'], approved));
  for (const key of ['DATABASE_URL', 'TEST_DATABASE_URL', 'DIRECT_URL', 'NODE_OPTIONS']) assert.throws(() => h.authorize(['--resume-and-verify'], { ...approved, [key]: 'redirect' }));
});
test('resume identity requires exact database oid cluster roles and endpoint', () => {
  const c = { ...h.PIN, oid: '104108' }; assert.doesNotThrow(() => h.resumeIdentity(c));
  for (const value of [undefined, {}, { ...c, database: 'jaazex_erp' }, { ...c, oid: '100631' }, { ...c, cluster: '1' }, { ...c, runtimeRole: c.migrationRole }, { ...c, host: 'localhost' }]) assert.throws(() => h.resumeIdentity(value));
});
test('resume rejects any unexpected fixture data or table inventory', () => {
  const counts = { _prisma_migrations: 13, users: 0, companies: 0 };
  const tables = Object.keys(counts);
  assert.doesNotThrow(() => h.resumeState(counts, tables));
  for (const changed of [{ ...counts, users: 1 }, { ...counts, _prisma_migrations: 12 }, { ...counts, extra: 0 }]) assert.throws(() => h.resumeState(changed, tables));
});
test('safe diagnostics retain Prisma and SQLSTATE without raw details', () => {
  const result = h.diagnostic({ code: 'P2010', message: 'password=private token=private', meta: { code: '42P01', message: 'postgresql://private', parameters: ['private'] } }, 'preflight', 'privilege check');
  assert.equal(result.prismaCode, 'P2010'); assert.equal(result.sqlstate, '42P01');
  assert.equal(result.stage, 'preflight'); assert.equal(result.operation, 'privilege check');
  assert(!JSON.stringify(result).includes('private'));
  assert.equal(h.diagnostic({ code: 'P2002', meta: {} }, 'test', 'fault injection').sqlstate, 'NOT AVAILABLE');
});
test('resume evidence names are additive and cannot overwrite original files', () => {
  assert.match(h.resumeFile('resume-20261016T123456Z-ab123456', 'verification.json'), /^resume-/);
  for (const id of ['', '../checkpoint', 'verification', 'resume-abc']) assert.throws(() => h.resumeFile(id, 'verification.json'));
  assert.throws(() => h.resumeFile('resume-20261016T123456Z-ab123456', 'checkpoint.json'));
});
test('resume source has no creation migration grant reset or cleanup execution', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../scripts/refresh-verification.cjs'), 'utf8');
  const resume = source.slice(source.indexOf('async function resume('), source.indexOf('async function main()'));
  assert(!/CREATE DATABASE|DROP DATABASE|CREATE ROLE|DROP ROLE|migrate.*deploy/.test(resume));
  // Privilege inspection must mention UPDATE/TRUNCATE/etc.; reject execution,
  // not those read-only has_table_privilege arguments.
  assert(!/\$executeRaw(?:Unsafe)?\(\s*['"`]\s*(?:CREATE|DROP|ALTER|GRANT|REVOKE|TRUNCATE|INSERT|UPDATE|DELETE)\b/i.test(resume));
  assert(!/['"]\.env(?:\.|['"])|TEST_DATABASE_ADMIN_URL/.test(resume));
  assert.match(resume, /readCheckpoint/);
  assert.match(source, /flag: 'wx'/);
});
test('resume real process rejects missing confirmation before any I/O', () => {
  const child = spawnSync(process.execPath, [require.resolve('../scripts/refresh-verification.cjs'), '--resume-and-verify'], { env: {}, encoding: 'utf8' });
  assert.equal(child.status, 1); assert.match(child.stderr, /EXACT_APPROVAL_REQUIRED/);
});
test('audit grant requires its own exact approval and cannot authorize creation', () => {
  const approved = { ...env(), JAAZEX_REFRESH_VERIFICATION_APPROVED: h.AUDIT_GRANT_MARKER };
  assert.doesNotThrow(() => h.authorize(['--grant-audit-select-and-resume'], approved));
  assert.throws(() => h.authorize(['--create-and-verify'], approved));
  assert.throws(() => h.authorize(['--grant-audit-select-and-resume'], { ...approved, JAAZEX_REFRESH_VERIFICATION_APPROVED: h.RESUME_MARKER }));
});
test('audit grant permits only known RETURNING columns on exact table and role', () => {
  const columns = ['id', 'companyId', 'userId', 'event', 'details', 'ipAddress', 'userAgent', 'createdAt'];
  assert.equal(h.auditGrantSQL(columns), 'GRANT SELECT ("id", "companyId", "userId", "event", "details", "ipAddress", "userAgent", "createdAt") ON TABLE public."audit_logs" TO "jzx_refresh_r_1792159200000_4e2a7c91"');
  for (const cols of [[], ['password'], ['id', 'id'], ['id);DROP TABLE users;--']]) assert.throws(() => h.auditGrantSQL(cols));
});
