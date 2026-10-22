/**
 * Phase 4E-2B Approach A1 — Offline Policy Unit Tests (v2 — Hardened)
 * Tests REFUSE-01 through REFUSE-06 and associated validation rules.
 * Adversarial tests A01–A06 and A16–A27 added in correction pass.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../scripts/refresh-family-a1-policy.cjs');

// ── Original tests (REFUSE-01 through REFUSE-06 and baseline validations) ─────

test('REFUSE-01: Protected port 5432 is rejected', () => {
  const res = policy.validateHostAndPort('127.0.0.1', 5432);
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'REFUSE_01_PROTECTED_PORT');
  assert.deepEqual(res.details, { redacted: true });
});

test('REFUSE-02: Protected cluster system identifier is rejected', () => {
  const res = policy.validateProtectedClusterExclusion('7693253845535830348');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'REFUSE_02_PROTECTED_CLUSTER_ID');
});

test('REFUSE-03: Protected database names are rejected (exact match & patterns)', () => {
  const protectedDbs = [
    'jaazex_erp',
    'jaazex_erp_dev_20261012_5862a873',
    'jaazex_erp_test_1792049170361_fc362c72',
    'jaazex_erp_test_1792159200000_4e2a7c91',
    'jaazex_erp_dev_recovery_20261013_161326'
  ];

  for (const db of protectedDbs) {
    const res = policy.validateDatabaseName(db);
    assert.equal(res.allowed, false);
    assert.equal(res.reasonCode, 'REFUSE_03_PROTECTED_DB_NAME');
  }

  // Pattern check
  const resDev = policy.validateDatabaseName('jaazex_erp_dev_arbitrary_suffix');
  assert.equal(resDev.allowed, false);
  assert.equal(resDev.reasonCode, 'REFUSE_03_PROTECTED_DB_PATTERN');
});

test('REFUSE-05: Inherited DATABASE_URL configuration is rejected', () => {
  const res1 = policy.validateNoInheritedDatabaseUrl({ DATABASE_URL: 'postgresql://fake/db' });
  assert.equal(res1.allowed, false);
  assert.equal(res1.reasonCode, 'REFUSE_05_INHERITED_DATABASE_URL');

  const res2 = policy.validateNoInheritedDatabaseUrl({ databaseUrl: 'postgresql://fake/db' });
  assert.equal(res2.allowed, false);

  const res3 = policy.validateNoInheritedDatabaseUrl({});
  assert.equal(res3.allowed, true);
});

test('REFUSE-06: noCleanup = false is rejected', () => {
  const resFalse = policy.validateNoCleanupPolicy(false);
  assert.equal(resFalse.allowed, false);
  assert.equal(resFalse.reasonCode, 'REFUSE_06_NO_CLEANUP_REQUIRED');

  const resUndef = policy.validateNoCleanupPolicy(undefined);
  assert.equal(resUndef.allowed, false);

  const resTrue = policy.validateNoCleanupPolicy(true);
  assert.equal(resTrue.allowed, true);
  assert.equal(resTrue.reasonCode, 'OK_NO_CLEANUP_ENFORCED');
});

test('Cluster ID: Empty or non-string identifier is rejected', () => {
  assert.equal(policy.validateProtectedClusterExclusion('').allowed, false);
  assert.equal(policy.validateProtectedClusterExclusion(null).allowed, false);
  assert.equal(policy.validateProtectedClusterExclusion('   ').allowed, false);
});

test('Cluster ID: Valid non-protected identifier is approved', () => {
  const res = policy.validateProtectedClusterExclusion('8849102948291048291');
  assert.equal(res.allowed, true);
  assert.equal(res.reasonCode, 'OK_CLUSTER_EXCLUDED');
});

test('Host and Port: Unapproved host or port is rejected', () => {
  const resPort = policy.validateHostAndPort('127.0.0.1', 5434);
  assert.equal(resPort.allowed, false);
  assert.equal(resPort.reasonCode, 'ERR_PORT_NOT_APPROVED');

  const resHost = policy.validateHostAndPort('192.168.1.10', 5433);
  assert.equal(resHost.allowed, false);
  assert.equal(resHost.reasonCode, 'ERR_HOST_NOT_APPROVED');

  const resOk = policy.validateHostAndPort('127.0.0.1', 5433);
  assert.equal(resOk.allowed, true);
});

test('PostgreSQL Version: Must be exactly major version 16', () => {
  assert.equal(policy.validatePostgreSqlVersion(15).allowed, false);
  assert.equal(policy.validatePostgreSqlVersion(17).allowed, false);
  assert.equal(policy.validatePostgreSqlVersion('abc').allowed, false);
  assert.equal(policy.validatePostgreSqlVersion(16).allowed, true);
  assert.equal(policy.validatePostgreSqlVersion('16').allowed, true);
});

test('Database Name: Must conform to dedicated test pattern', () => {
  const resOk = policy.validateDatabaseName('jaazex_erp_test_a1_run9928374');
  assert.equal(resOk.allowed, true);

  const resBad = policy.validateDatabaseName('some_random_db');
  assert.equal(resBad.allowed, false);
  assert.equal(resBad.reasonCode, 'ERR_DB_NAME_FORMAT');
});

test('Data Directory: Must match dedicated path exactly', () => {
  const approved = 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\TestCluster\\data\\';
  assert.equal(policy.validateDataDirectory(approved).allowed, true);
  assert.equal(policy.validateDataDirectory('C:\\Program Files\\PostgreSQL\\16\\data').allowed, false);
  assert.equal(policy.validateDataDirectory('').allowed, false);
});

test('Evidence Directory: Must start with approved prefix', () => {
  const valid = 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\Security Backups\\Refresh-Family-4E2B-A1-testRun01\\';
  assert.equal(policy.validateEvidenceDirectory(valid).allowed, true);
  assert.equal(policy.validateEvidenceDirectory('D:\\Temp\\Evidence').allowed, false);
});

test('Process Owner SID: Must match expected SID exactly', () => {
  const expected = 'S-1-5-21-1234567890-123456789-123456789-1001';
  assert.equal(policy.validateProcessOwner(expected, expected).allowed, true);
  assert.equal(policy.validateProcessOwner('S-1-5-18', expected).allowed, false);
});

test('Exact Cluster Identity: Equality and mismatch checks', () => {
  const exp = '9910294829104829102';
  assert.equal(policy.validateExactClusterIdentity(exp, exp).allowed, true);
  assert.equal(policy.validateExactClusterIdentity('1111111111111111111', exp).allowed, false);
  assert.equal(policy.validateExactClusterIdentity(null, exp).allowed, false);
  assert.equal(policy.validateExactClusterIdentity(exp, null).allowed, false);
});

test('Operation Scope: Stage gating rules', () => {
  // P0 checks
  assert.equal(policy.validateOperationScope('P0', 'cluster_init').allowed, true);
  assert.equal(policy.validateOperationScope('P0', 'apply_migrations').allowed, false);
  assert.equal(policy.validateOperationScope('P0', 'run_concurrency_test').allowed, false);
  assert.equal(policy.validateOperationScope('P0', 'start_postmaster').allowed, false);

  // P1 checks
  assert.equal(policy.validateOperationScope('P1', 'create_test_db').allowed, true);
  assert.equal(policy.validateOperationScope('P1', 'apply_migrations').allowed, false);
  assert.equal(policy.validateOperationScope('P1', 'run_concurrency_test').allowed, false);

  // T checks
  assert.equal(policy.validateOperationScope('T', 'apply_migrations').allowed, true);
  assert.equal(policy.validateOperationScope('T', 'run_concurrency_test').allowed, true);
});

// ── Adversarial Tests A01–A06: inherited DB URL detection ─────────────────────

test('A01: Mixed-case DATABASE_URL key is rejected (case-insensitive blocklist)', () => {
  // Key is 'Database_URL' — lower-cased it becomes 'database_url' which is on the blocklist.
  const res = policy.validateNoInheritedDatabaseUrl({ Database_URL: 'postgresql://host/db' });
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'REFUSE_05_INHERITED_DATABASE_URL');
});

test('A02: PGHOST and PGPORT keys are independently rejected', () => {
  const resHost = policy.validateNoInheritedDatabaseUrl({ PGHOST: 'localhost' });
  assert.equal(resHost.allowed, false);
  assert.equal(resHost.reasonCode, 'REFUSE_05_INHERITED_DATABASE_URL');

  const resPort = policy.validateNoInheritedDatabaseUrl({ PGPORT: '5432' });
  assert.equal(resPort.allowed, false);
  assert.equal(resPort.reasonCode, 'REFUSE_05_INHERITED_DATABASE_URL');
});

test('A03: Secret-value redaction — PGPASSWORD value is never echoed in result', () => {
  // The value 's3cr3t' must not appear anywhere in the returned details.
  const res = policy.validateNoInheritedDatabaseUrl({ PGPASSWORD: 's3cr3t' });
  assert.equal(res.allowed, false);
  // Inspect details: the raw secret must NOT be exposed.
  const detailStr = JSON.stringify(res.details);
  assert.equal(detailStr.includes('s3cr3t'), false,
    'Secret password value must not appear in returned details');
});

test('A04: Prototype-inherited DATABASE_URL is rejected', () => {
  // Reject a custom prototype instead of accepting an inherited connection.
  const proto = { DATABASE_URL: 'postgresql://evil/db' };
  const obj = Object.create(proto);
  const res = policy.validateNoInheritedDatabaseUrl(obj);
  assert.equal(res.allowed, false);
});

test('A05: Object with enumerable getter for PGHOST is handled without crash', () => {
  // Descriptor inspection must reject the getter without invoking it.
  const obj = {};
  let calls = 0;
  Object.defineProperty(obj, 'PGHOST', {
    get() { calls++; throw new Error('evil getter invoked'); },
    enumerable: true
  });
  // Must not throw; result must be an object with an 'allowed' boolean.
  let res;
  assert.doesNotThrow(() => {
    res = policy.validateNoInheritedDatabaseUrl(obj);
  });
  assert.equal(res.allowed, false);
  assert.equal(calls, 0);
});

test('A06b: Throwing and revoked proxies are refused without invoking traps', () => {
  let traps = 0;
  const hostile = new Proxy({}, { ownKeys() { traps++; throw Error('SYNTHETIC_SECRET'); } });
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const value of [hostile, revoked.proxy, null, [], 'text', 42]) {
    const result = policy.validateNoInheritedDatabaseUrl(value);
    assert.equal(result.allowed, false);
    assert.equal(JSON.stringify(result).includes('SYNTHETIC_SECRET'), false);
  }
  assert.equal(traps, 0);
});

test('A23b: Evidence prefix confusion, descendants and alternate streams are rejected', () => {
  for (const suffix of ['', 'run\\child', 'run:stream', 'run.\\', '..\\escape', 'run\\\\']) {
    assert.equal(policy.validateEvidenceDirectory(policy.APPROVED_EVIDENCE_DIR_PREFIX + suffix).allowed, false);
  }
});

test('Diagnostics do not inspect nested, cyclic, accessor or proxy values and are bounded', () => {
  let calls = 0;
  const accessor = Object.defineProperty({}, 'value', { get() { calls++; throw Error('SYNTHETIC_SECRET'); } });
  const cyclic = {}; cyclic.self = cyclic;
  for (const value of [accessor, cyclic, { nested: { password: 'SYNTHETIC_SECRET' } },
    new Proxy({}, { ownKeys() { calls++; throw Error('SYNTHETIC_SECRET'); } })]) {
    const text = JSON.stringify(policy.sanitizeDetails(value));
    assert.equal(text.includes('SYNTHETIC_SECRET'), false);
    assert.ok(text.length < 100);
  }
  assert.equal(calls, 0);
});

test('A06: Non-object config arguments are handled safely', () => {
  // null, string, number — all must return a structured result without crash.
  let res;
  assert.doesNotThrow(() => { res = policy.validateNoInheritedDatabaseUrl(null); });
  assert.equal(res.allowed, false);

  assert.doesNotThrow(() => { res = policy.validateNoInheritedDatabaseUrl('postgresql://x'); });
  assert.equal(res.allowed, false);

  assert.doesNotThrow(() => { res = policy.validateNoInheritedDatabaseUrl(42); });
  assert.equal(res.allowed, false);
});

// ── Adversarial Tests A16–A27: cluster ID, path, and scope hardening ──────────

test('A16: Protected cluster ID "7693253845535830348" is rejected (explicit)', () => {
  // Explicit re-test with REFUSE_02 reason code assertion.
  const res = policy.validateProtectedClusterExclusion('7693253845535830348');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'REFUSE_02_PROTECTED_CLUSTER_ID');
});

test('A17: Cluster ID exceeding U64_MAX is rejected with overflow error', () => {
  // 2^64 = 18446744073709551616 — one more than the maximum.
  const res = policy.validateProtectedClusterExclusion('18446744073709551616');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_CLUSTER_ID_OVERFLOW');
});

test('A18: Scientific notation cluster ID is rejected as malformed format', () => {
  // '1.5e10' contains non-digit characters.
  const res = policy.validateProtectedClusterExclusion('1.5e10');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_CLUSTER_ID_FORMAT');
});

test('A19: Unicode full-width digit string is rejected as malformed format', () => {
  // '\uFF11\uFF12\uFF13' = '１２３' — full-width Unicode digit lookalikes.
  const res = policy.validateProtectedClusterExclusion('\uFF11\uFF12\uFF13');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_CLUSTER_ID_FORMAT');
});

test('A20: Data directory with dot-dot segment is rejected (path traversal)', () => {
  const res = policy.validateDataDirectory('D:\\..\\malicious\\path');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_PATH_DOT_SEGMENT');
});

test('A21: UNC data directory path is rejected', () => {
  const res = policy.validateDataDirectory('\\\\server\\share\\path');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_PATH_UNC');
});

test('A22: Data directory path containing NUL character is rejected', () => {
  // NUL character (\x00) embedded in the path string.
  const res = policy.validateDataDirectory('D:\\test\x00path');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_PATH_NUL_CHAR');
});

test('A23: Evidence directory with dot-dot escape sequence is rejected', () => {
  const dangerous = 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\Security Backups\\Refresh-Family-4E2B-A1-run01\\..\\..\\escape';
  const res = policy.validateEvidenceDirectory(dangerous);
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_PATH_DOT_SEGMENT');
});

test('A24: Nested object with password key in result details is redacted', () => {
  const res = policy.validateHostAndPort('127.0.0.1', 5432);
  const nested = { nested: { password: 'SYNTHETIC_SECRET' } };
  const diagnostic = policy.sanitizeDetails(nested);
  assert.deepEqual(diagnostic, { redacted: true });
  assert.equal(JSON.stringify(diagnostic), '{"redacted":true}');
  assert.equal(Object.isFrozen(diagnostic), true);
  assert.equal(res.allowed, false);
  assert.deepEqual(res.details, { redacted: true });
});

test('F01: Only an empty ordinary plain configuration is accepted', () => {
  assert.equal(policy.validateNoInheritedDatabaseUrl({}).allowed, true);
  const symbol = { [Symbol('synthetic')]: 'SYNTHETIC_SECRET' };
  const hidden = Object.defineProperty({}, 'hidden', { value: 'SYNTHETIC_SECRET' });
  let calls = 0;
  const accessor = Object.defineProperty({}, 'harmless', { get() { calls++; throw Error('SYNTHETIC_SECRET'); } });
  const proxy = new Proxy({}, { ownKeys() { calls++; throw Error('SYNTHETIC_SECRET'); } });
  for (const config of [{ connection_string: 'SYNTHETIC_SECRET' }, { harmless: true },
    { Database_URL: 'SYNTHETIC_SECRET' }, { database_URI: 'SYNTHETIC_SECRET' },
    { PGHOST: 'synthetic' }, { PgPoRt: 5433 }, { connectionString: 'SYNTHETIC_SECRET' },
    { nested: {} }, { optional: null }, { callback() {} },
    Object.create({ inherited: 'synthetic' }), Object.create(null), symbol, hidden, accessor, proxy]) {
    const result = policy.validateNoInheritedDatabaseUrl(config);
    assert.equal(result.allowed, false);
    assert.equal(result.reasonCode, 'REFUSE_05_INHERITED_DATABASE_URL');
    assert.deepEqual(result.details, { redacted: true });
    assert.equal(JSON.stringify(result).includes('SYNTHETIC_SECRET'), false);
  }
  assert.equal(calls, 0);
});

test('F02: Malformed or noncanonical owner SIDs are rejected on either side', () => {
  const valid = 'S-1-5-21-999-888-777-1001';
  for (const bad of [null, undefined, '', ' ', '\t\n', 42, {}, new String(valid),
    'not-a-sid', 'S-1-5', 'S-2-5-18', 's-1-5-18', 'S-1-05-18',
    'S-1-5-018', 'S-1-5--1', 'S-1-281474976710656-1', 'S-1-5-4294967296',
    'S-1-5-' + Array(16).fill('1').join('-'), ' ' + valid, valid + ' ', valid + '\n']) {
    assert.equal(policy.validateProcessOwner(bad, valid).allowed, false);
    assert.equal(policy.validateProcessOwner(valid, bad).allowed, false);
    assert.equal(policy.validateProcessOwner(bad, bad).allowed, false);
  }
  assert.equal(policy.validateProcessOwner(valid, valid).allowed, true);
  assert.equal(policy.validateProcessOwner(valid, 'S-1-5-18').allowed, false);
});

test('F02: Supported SID numeric boundaries remain lexical checks only', () => {
  for (const sid of ['S-1-0-0', 'S-1-5-18', 'S-1-281474976710655-4294967295',
    'S-1-5-' + Array(15).fill('4294967295').join('-')]) {
    assert.equal(policy.validateProcessOwner(sid, sid).allowed, true);
  }
});

test('A25: Cyclic object passed to validateNoInheritedDatabaseUrl does not crash', () => {
  // Cyclic: obj.self = obj. Object.assign({}, cyclicObj) will throw for certain
  // cycle structures; safeOwnKeys must catch that and return [].
  const obj = {};
  obj.self = obj;
  let res;
  assert.doesNotThrow(() => {
    res = policy.validateNoInheritedDatabaseUrl(obj);
  });
  assert.equal(res.allowed, false);
  assert.deepEqual(policy.sanitizeDetails(obj), { redacted: true });
});

test('A26: Unknown operation in a valid stage is rejected', () => {
  const res = policy.validateOperationScope('P0', 'unknown_op');
  assert.equal(res.allowed, false);
  assert.equal(res.reasonCode, 'ERR_OPERATION_PROHIBITED_IN_STAGE');
});

test('A27: Non-boolean and non-true noCleanup values are all rejected', () => {
  // 0 (falsy number) must be rejected.
  const resZero = policy.validateNoCleanupPolicy(0);
  assert.equal(resZero.allowed, false);
  assert.equal(resZero.reasonCode, 'REFUSE_06_NO_CLEANUP_REQUIRED');

  // String 'true' (not strict boolean true) must be rejected.
  const resStrTrue = policy.validateNoCleanupPolicy('true');
  assert.equal(resStrTrue.allowed, false);
  assert.equal(resStrTrue.reasonCode, 'REFUSE_06_NO_CLEANUP_REQUIRED');

  // null must be rejected.
  const resNull = policy.validateNoCleanupPolicy(null);
  assert.equal(resNull.allowed, false);
  assert.equal(resNull.reasonCode, 'REFUSE_06_NO_CLEANUP_REQUIRED');
});
