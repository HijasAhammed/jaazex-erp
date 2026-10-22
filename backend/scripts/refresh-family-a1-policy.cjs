/**
 * Phase 4E-2B Approach A1 — Pure Policy Validator (v2 — Hardened)
 *
 * STRICT SAFETY BOUNDARY:
 * - Pure, deterministic, side-effect-free validation functions only.
 * - No filesystem access.
 * - No network access.
 * - No environment variable reads (process.env is never read here).
 * - No child process execution.
 * - Redacts all sensitive details from return values.
 *
 * SECURITY DESIGN NOTES:
 * - Descriptor snapshots reject accessors, proxies and nonplain prototypes.
 * - String comparisons use explicit normalisation before equality checks.
 * - Path validation is purely lexical; real filesystem identity (junctions,
 *   reparse points, 8.3 short names) MUST be independently verified by the
 *   future operational component before any PostgreSQL action is taken.
 * - BigInt is used for unsigned 64-bit cluster-ID range checking to avoid
 *   IEEE-754 precision loss on large integers.
 */

'use strict';

const { types: { isProxy } } = require('node:util');

const PROTECTED_CLUSTER_SYS_ID = '7693253845535830348';
const PROTECTED_PORT = 5432;
const APPROVED_PORT = 5433;
const APPROVED_HOST = '127.0.0.1';
const APPROVED_PG_MAJOR = 16;
const APPROVED_DATA_DIR = 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\TestCluster\\data\\';
const APPROVED_EVIDENCE_DIR_PREFIX = 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\Security Backups\\Refresh-Family-4E2B-A1-';

const PROTECTED_DATABASES = Object.freeze([
  'jaazex_erp',
  'jaazex_erp_dev_20261012_5862a873',
  'jaazex_erp_test_1792049170361_fc362c72',
  'jaazex_erp_test_1792159200000_4e2a7c91',
  'jaazex_erp_dev_recovery_20261013_161326'
]);

const PROTECTED_OIDS = Object.freeze([100631, 104108]);

// PostgreSQL environment variable names that indicate an inherited connection.
// Checked case-insensitively against own enumerable string keys only.
const DB_ENV_BLOCKLIST = Object.freeze([
  'database_url',
  'database_uri',
  'pghost',
  'pghostaddr',
  'pgport',
  'pgdatabase',
  'pguser',
  'pgpassword',
  'pgservice',
  'pgservicefile',
  'pgpassfile',
  'pgoptions',
  'pgsslmode',
  'databaseurl',
  'connectionstring'
]);

// Maximum unsigned 64-bit value (2^64 - 1).
const U64_MAX = BigInt('18446744073709551615');

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Snapshot bounded own data properties without invoking accessors. Inspection
 * failure is distinct from a valid empty object. Not a hostile-code sandbox.
 */
function snapshotRecord(obj) {
  try {
    if (!obj || typeof obj !== 'object' || isProxy(obj) || Array.isArray(obj)) return null;
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) return null;
    const keys = Reflect.ownKeys(obj);
    if (keys.length > 64) return null;
    const copy = Object.create(null);
    for (const key of keys) {
      if (typeof key !== 'string' || key.length > 128) return null;
      const descriptor = Object.getOwnPropertyDescriptor(obj, key);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return null;
      copy[key] = descriptor.value;
    }
    return Object.freeze(copy);
  } catch (_) {
    return null;
  }
}

/**
 * Suppress all detail values and names rather than attempting selective secret
 * discovery. Stable reason codes carry diagnostics; output is constant size.
 */
function sanitizeDetails(details) {
  // Public diagnostic boundary: never traverse or echo caller data, including
  // property names. A fixed result bounds output and handles cycles/proxies.
  return Object.freeze({ redacted: true });
}

function result(allowed, reasonCode, details) {
  return Object.freeze({
    allowed: Boolean(allowed),
    reasonCode: String(reasonCode),
    details: sanitizeDetails(details || {})
  });
}

// ── Public Validators ─────────────────────────────────────────────────────────

/**
 * Validates that a cluster system identifier is:
 * - A non-empty string.
 * - Consists solely of ASCII decimal digits (no leading whitespace, no hex,
 *   no scientific notation, no Unicode numeric lookalikes).
 * - Is a positive non-zero unsigned 64-bit integer.
 * - Does NOT equal the protected cluster identifier.
 *
 * NOTE: Does not trim the input — whitespace is rejected as malformed.
 */
function validateProtectedClusterExclusion(clusterSysId) {
  if (typeof clusterSysId !== 'string') {
    return result(false, 'ERR_CLUSTER_ID_MISSING',
      { message: 'Cluster system identifier is required and must be a plain string' });
  }
  if (clusterSysId.length === 0) {
    return result(false, 'ERR_CLUSTER_ID_EMPTY',
      { message: 'Cluster system identifier cannot be empty' });
  }
  // Reject anything that is not strictly ASCII decimal digits (no whitespace,
  // no sign, no dot, no exponent, no Unicode replacements).
  if (!/^[0-9]+$/.test(clusterSysId)) {
    return result(false, 'ERR_CLUSTER_ID_FORMAT',
      { message: 'Cluster system identifier must consist of ASCII decimal digits only' });
  }
  if (clusterSysId.length > 20) return result(false, 'ERR_CLUSTER_ID_OVERFLOW');
  // Reject leading zeros (would indicate non-canonical form).
  if (clusterSysId.length > 1 && clusterSysId[0] === '0') {
    return result(false, 'ERR_CLUSTER_ID_FORMAT',
      { message: 'Cluster system identifier must not have leading zeros' });
  }
  // Reject zero.
  if (clusterSysId === '0') {
    return result(false, 'ERR_CLUSTER_ID_ZERO',
      { message: 'Cluster system identifier cannot be zero' });
  }
  // Range check: must fit in unsigned 64-bit integer.
  let numVal;
  try {
    numVal = BigInt(clusterSysId);
  } catch (_) {
    return result(false, 'ERR_CLUSTER_ID_FORMAT',
      { message: 'Cluster system identifier is not a valid integer' });
  }
  if (numVal > U64_MAX) {
    return result(false, 'ERR_CLUSTER_ID_OVERFLOW',
      { message: 'Cluster system identifier exceeds maximum unsigned 64-bit value' });
  }
  // Reject protected identifier.
  if (clusterSysId === PROTECTED_CLUSTER_SYS_ID) {
    return result(false, 'REFUSE_02_PROTECTED_CLUSTER_ID', {
      message: 'Access to protected PostgreSQL cluster is strictly forbidden'
    });
  }
  return result(true, 'OK_CLUSTER_EXCLUDED', { clusterSysId });
}

function validateHostAndPort(host, port) {
  if (port === PROTECTED_PORT) {
    return result(false, 'REFUSE_01_PROTECTED_PORT', {
      attemptedPort: port,
      protectedPort: PROTECTED_PORT,
      message: 'Connections to protected port 5432 are strictly forbidden'
    });
  }
  if (port !== APPROVED_PORT) {
    return result(false, 'ERR_PORT_NOT_APPROVED', {
      attemptedPort: port,
      approvedPort: APPROVED_PORT,
      message: `Only dedicated test port ${APPROVED_PORT} is permitted`
    });
  }
  if (host !== APPROVED_HOST) {
    return result(false, 'ERR_HOST_NOT_APPROVED', {
      approvedHost: APPROVED_HOST,
      message: `Only loopback host ${APPROVED_HOST} is permitted`
    });
  }
  return result(true, 'OK_HOST_PORT_APPROVED', { host, port });
}

function validatePostgreSqlVersion(majorVersion) {
  const major = majorVersion === '16' ? 16 : majorVersion;
  if (!Number.isInteger(major) || major !== APPROVED_PG_MAJOR) {
    return result(false, 'ERR_PG_VERSION_NOT_APPROVED', {
      approvedMajor: APPROVED_PG_MAJOR,
      message: `Only PostgreSQL major version ${APPROVED_PG_MAJOR} is supported`
    });
  }
  return result(true, 'OK_PG_VERSION_APPROVED', { majorVersion: major });
}

function validateDatabaseName(databaseName) {
  if (!databaseName || typeof databaseName !== 'string') {
    return result(false, 'ERR_DB_NAME_INVALID',
      { message: 'Database name must be a non-empty string' });
  }
  const trimmed = databaseName;
  if (trimmed !== trimmed.trim() || trimmed.length > 63) return result(false, 'ERR_DB_NAME_FORMAT');
  for (const protectedDb of PROTECTED_DATABASES) {
    if (trimmed.toLowerCase() === protectedDb.toLowerCase()) {
      return result(false, 'REFUSE_03_PROTECTED_DB_NAME', {
        message: 'Attempted database is protected and cannot be accessed'
      });
    }
  }
  if (/^jaazex_erp_dev_/i.test(trimmed) || /^jaazex_erp$/i.test(trimmed)) {
    return result(false, 'REFUSE_03_PROTECTED_DB_PATTERN', {
      message: 'Attempted database matches protected naming patterns'
    });
  }
  if (!/^jaazex_erp_test_a1_[a-zA-Z0-9_-]+$/i.test(trimmed)) {
    return result(false, 'ERR_DB_NAME_FORMAT', {
      expectedPrefix: 'jaazex_erp_test_a1_<runId>'
    });
  }
  return result(true, 'OK_DB_NAME_APPROVED', { databaseName: trimmed });
}

/**
 * Validate a Windows file path for use as the dedicated test-cluster data directory.
 *
 * Lexical checks performed (pure string — no filesystem access):
 * - Must be a string.
 * - Must not contain NUL characters (\x00).
 * - Must not contain dot segments (. or ..) as path components.
 * - Must not start with \\ (UNC path rejection).
 * - Must not start with \\?\ or \\.\ (extended-length / device path rejection).
 * - Must not have trailing spaces or trailing dots on any path segment.
 * - Must use only the approved drive letter (D:).
 * - Must not contain path traversal sequences.
 * - Must match the exactly approved path (case-insensitive, / normalized to \).
 *
 * LIMITATION: String normalization does not substitute for OS-level resolution
 * of NTFS junctions, reparse points, or 8.3 short names. Operational code MUST
 * independently verify filesystem identity before any PostgreSQL action.
 */
function validateDataDirectory(dataDir) {
  if (!dataDir || typeof dataDir !== 'string') {
    return result(false, 'ERR_DATA_DIR_INVALID',
      { message: 'Data directory must be a valid path string' });
  }
  const r = _validateWindowsPath(dataDir);
  if (!r.ok) return result(false, r.code, { message: r.message });

  const normalized = dataDir.replace(/\//g, '\\');
  const expected = APPROVED_DATA_DIR.replace(/\//g, '\\');
  if (normalized.toLowerCase() !== expected.toLowerCase()) {
    return result(false, 'ERR_DATA_DIR_NOT_APPROVED', {
      approvedDir: expected,
      message: 'Data directory must match dedicated approved path exactly'
    });
  }
  return result(true, 'OK_DATA_DIR_APPROVED', { dataDir: normalized });
}

/**
 * Validate a Windows file path for use as the evidence directory.
 * Applies the same lexical guards as validateDataDirectory, then checks prefix.
 */
function validateEvidenceDirectory(evidenceDir) {
  if (!evidenceDir || typeof evidenceDir !== 'string') {
    return result(false, 'ERR_EVIDENCE_DIR_INVALID',
      { message: 'Evidence directory must be a valid path string' });
  }
  const r = _validateWindowsPath(evidenceDir);
  if (!r.ok) return result(false, r.code, { message: r.message });

  const normalized = evidenceDir.replace(/\//g, '\\');
  const prefix = APPROVED_EVIDENCE_DIR_PREFIX.replace(/\//g, '\\');
  const suffix = normalized.slice(prefix.length);
  if (!normalized.toLowerCase().startsWith(prefix.toLowerCase()) ||
      !/^[a-zA-Z0-9_-]{1,80}\\?$/.test(suffix)) {
    return result(false, 'ERR_EVIDENCE_DIR_NOT_APPROVED', {
      requiredPrefix: prefix
    });
  }
  return result(true, 'OK_EVIDENCE_DIR_APPROVED', { evidenceDir: normalized });
}

/** Internal: shared Windows path lexical validation. */
function _validateWindowsPath(p) {
  if (p.length > 512 || /[\x01-\x1f<>"|?*]/.test(p) || p.slice(2).includes(':')) {
    return { ok: false, code: 'ERR_PATH_FORMAT', message: 'Invalid path' };
  }
  if (p.includes('\x00')) {
    return { ok: false, code: 'ERR_PATH_NUL_CHAR', message: 'Path must not contain NUL characters' };
  }
  // Reject extended-length and device paths.
  if (/^\\\\[?.]\\/.test(p) || /^\/\/[?.]\//.test(p)) {
    return { ok: false, code: 'ERR_PATH_EXTENDED_LENGTH', message: 'Extended-length and device paths are not permitted' };
  }
  // Reject UNC paths.
  if (/^\\\\/.test(p) || /^\/\//.test(p)) {
    return { ok: false, code: 'ERR_PATH_UNC', message: 'UNC paths are not permitted' };
  }
  // Normalize separators for segment checking.
  const normalSeps = p.replace(/\//g, '\\');
  // Reject unapproved drive letters (must start with D:).
  if (!/^[Dd]:\\/.test(normalSeps)) {
    return { ok: false, code: 'ERR_PATH_DRIVE_NOT_APPROVED', message: 'Only drive D: is approved for test cluster paths' };
  }
  // Split into segments and check each.
  const segments = normalSeps.split('\\').filter(s => s !== '');
  for (const seg of segments) {
    // Reject dot segments.
    if (seg === '.' || seg === '..') {
      return { ok: false, code: 'ERR_PATH_DOT_SEGMENT', message: 'Path must not contain dot segments' };
    }
    // Reject trailing spaces or dots on any segment.
    if (/[ .]$/.test(seg)) {
      return { ok: false, code: 'ERR_PATH_TRAILING_SPACE_OR_DOT', message: 'Path segments must not have trailing spaces or dots' };
    }
  }
  return { ok: true };
}

function validateProcessOwner(processOwnerSid, expectedSid) {
  if (!processOwnerSid || !expectedSid ||
      typeof processOwnerSid !== 'string' || typeof expectedSid !== 'string') {
    return result(false, 'ERR_PROCESS_OWNER_MISSING',
      { message: 'Both processOwnerSid and expectedSid are required' });
  }
  if (!isCanonicalSid(processOwnerSid) || !isCanonicalSid(expectedSid)) {
    return result(false, 'ERR_PROCESS_OWNER_FORMAT');
  }
  if (processOwnerSid !== expectedSid) {
    return result(false, 'ERR_PROCESS_OWNER_MISMATCH', {
      message: 'Windows process owner SID does not match expected test account SID'
    });
  }
  return result(true, 'OK_PROCESS_OWNER_APPROVED',
    { processOwnerSid: expectedSid });
}

// Supported lexical form: S-1-<decimal 48-bit authority>-<1..15 decimal
// unsigned 32-bit subauthorities>. Canonical ASCII, no leading zeros or spaces.
// This intentionally excludes alternate hexadecimal spellings. It checks the
// representation only; it does not authenticate a Windows process or account.
function isCanonicalSid(value) {
  if (value.length > 184 || !/^S-1-(?:0|[1-9][0-9]*)(?:-(?:0|[1-9][0-9]*)){1,15}$/.test(value)) return false;
  const parts = value.split('-');
  if (BigInt(parts[2]) > 281474976710655n) return false;
  return parts.slice(3).every(part => BigInt(part) <= 4294967295n);
}

/**
 * Validates that the observed cluster identifier:
 * - Is a valid cluster system ID (delegated to validateProtectedClusterExclusion).
 * - Matches the expected (pinned) identifier exactly.
 */
function validateExactClusterIdentity(observedSysId, expectedSysId) {
  if (typeof observedSysId !== 'string' || observedSysId.length === 0) {
    return result(false, 'ERR_OBSERVED_CLUSTER_ID_MISSING',
      { message: 'Observed cluster system identifier is missing' });
  }
  if (typeof expectedSysId !== 'string' || expectedSysId.length === 0) {
    return result(false, 'ERR_EXPECTED_CLUSTER_ID_MISSING',
      { message: 'Expected cluster system identifier is missing or unpinned' });
  }
  // Validate observed ID format and protected-cluster exclusion.
  const exclusionCheck = validateProtectedClusterExclusion(observedSysId);
  if (!exclusionCheck.allowed) {
    return result(false, exclusionCheck.reasonCode,
      { message: 'Observed cluster identifier failed policy check' });
  }
  // Exact equality (no trimming — callers must supply canonical identifiers).
  if (observedSysId !== expectedSysId) {
    return result(false, 'ERR_CLUSTER_ID_MISMATCH', {
      message: 'Observed cluster system identifier does not match pinned expected identifier'
    });
  }
  return result(true, 'OK_CLUSTER_IDENTITY_VERIFIED', { systemIdentifier: observedSysId });
}

/**
 * Empty configuration allowlist: no A1 call site requires named fields.
 * Accept only an empty ordinary plain object. Reject every own property,
 * including non-enumerable and symbol properties, and custom prototypes.
 * - process.env is NEVER read.
 * - Raw connection-string values are NEVER echoed in error messages.
 */
function validateNoInheritedDatabaseUrl(config) {
  const copy = snapshotRecord(config);
  if (!copy || Object.getPrototypeOf(config) !== Object.prototype || Reflect.ownKeys(copy).length !== 0) {
    return result(false, 'REFUSE_05_INHERITED_DATABASE_URL');
  }
  return result(true, 'OK_NO_INHERITED_URL', {});
}

function validateNoCleanupPolicy(noCleanupFlag) {
  if (noCleanupFlag !== true) {
    return result(false, 'REFUSE_06_NO_CLEANUP_REQUIRED', {
      message: 'Policy requires noCleanup = true. Automatic deletion or cleanup is forbidden.'
    });
  }
  return result(true, 'OK_NO_CLEANUP_ENFORCED', { noCleanup: true });
}

function validateOperationScope(stage, operation) {
  if (typeof stage !== 'string' || typeof operation !== 'string' ||
      stage.length > 2 || operation.length > 64) return result(false, 'ERR_OPERATION_PROHIBITED_IN_STAGE');
  const op = operation;
  const st = stage;

  const allowedOps = {
    P0: ['cluster_init', 'extract_id', 'shutdown_init'],
    P1: ['verify_identity', 'start_postmaster', 'create_test_db', 'create_roles', 'shutdown_provision'],
    T: ['verify_identity', 'start_postmaster', 'apply_migrations', 'run_concurrency_test', 'collect_evidence', 'shutdown_test']
  };

  const allowedForStage = allowedOps[st] || [];
  if (!allowedForStage.includes(op)) {
    return result(false, 'ERR_OPERATION_PROHIBITED_IN_STAGE', {
      stage: st,
      attemptedOperation: op,
      allowedOperations: allowedForStage,
      message: 'Operation is prohibited in this stage'
    });
  }

  // Explicit safety double-checks (defence-in-depth beyond the allowlist).
  if ((st === 'P0' || st === 'P1') && (op === 'apply_migrations' || op === 'run_concurrency_test')) {
    return result(false, 'ERR_TESTS_OR_MIGRATIONS_IN_PROVISIONING', {
      stage: st,
      attemptedOperation: op,
      message: 'Migrations and concurrency verification are blocked during provisioning'
    });
  }
  if (st === 'P0' && op === 'start_postmaster') {
    return result(false, 'ERR_POSTMASTER_START_IN_P0', {
      stage: st,
      attemptedOperation: op,
      message: 'PostgreSQL instance must not be started during Stage P0'
    });
  }

  return result(true, 'OK_OPERATION_PERMITTED', { stage: st, operation: op });
}

module.exports = Object.freeze({
  snapshotRecord,
  sanitizeDetails,
  PROTECTED_CLUSTER_SYS_ID,
  PROTECTED_PORT,
  APPROVED_PORT,
  APPROVED_HOST,
  APPROVED_PG_MAJOR,
  APPROVED_DATA_DIR,
  APPROVED_EVIDENCE_DIR_PREFIX,
  PROTECTED_DATABASES,
  PROTECTED_OIDS,
  DB_ENV_BLOCKLIST,
  validateProtectedClusterExclusion,
  validateHostAndPort,
  validatePostgreSqlVersion,
  validateDatabaseName,
  validateDataDirectory,
  validateEvidenceDirectory,
  validateProcessOwner,
  validateExactClusterIdentity,
  validateNoInheritedDatabaseUrl,
  validateNoCleanupPolicy,
  validateOperationScope
});
