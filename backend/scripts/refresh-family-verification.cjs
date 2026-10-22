'use strict';
// Phase 4E-2C-7D: Pure database-independent security validation & contracts.
// Live execution, database connectivity, and credential access are disabled.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const PIN = Object.freeze({ host: '127.0.0.1', port: 5432, catalog: 'postgres', major: 16, cluster: '7693253845535830348' });
const SCENARIOS = Object.freeze(Array.from({ length: 20 }, (_, i) => String.fromCharCode(65 + i)));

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

const FIXTURES = Object.freeze({
  companies: 2, users: 2, role: 'COMPANY_ADMIN', permissions: ['users.read'], normalLogin: true,
  variants: ['null-family', 'forked-family', 'ownership-inconsistency', 'claim-mismatch', 'claimless-legacy', 'revoked-null-family'],
  faultInjection: true,
});

const SOURCES = Object.freeze([
  'backend/src/services/auth.service.ts',
  'backend/src/services/refresh-family-lock.service.ts',
  'backend/src/services/token.service.ts',
  'backend/src/services/audit.service.ts',
  'backend/prisma/schema.prisma',
  'backend/scripts/refresh-family-verification.cjs',
  'backend/tests/refresh-family-postgres-verification.cjs',
]);

const AUDIT_COLUMNS = Object.freeze(['id', 'companyId', 'userId', 'event', 'details', 'ipAddress', 'userAgent', 'createdAt']);

const DOMAIN_SEPARATION = 'JAAZEX-ERP:PHASE-4E-2C:PROVISIONING-HANDOFF:V2';
const STAGE_AUTH_DOMAIN_SEPARATION = 'JAAZEX-ERP:PHASE-4E-2C:STAGE-AUTHORIZATION:V2';
const EVIDENCE_ATTESTATION_DOMAIN_SEPARATION = 'JAAZEX-ERP:PHASE-4E-2C:EVIDENCE-ATTESTATION:V2';
const GENESIS_RECORD_PREDECESSOR = '0000000000000000000000000000000000000000000000000000000000000000';

const PROTECTED_DATABASES = Object.freeze([
  'jaazex_erp',
  'jaazex_erp_dev_20261012_5862a873',
  'jaazex_erp_test_1792049170361_fc362c72',
  'jaazex_erp_test_1792159200000_4e2a7c91',
  'jaazex_erp_dev_recovery_20261013_161326',
]);

const FROZEN_IDENTITY = Object.freeze({
  runId: '1792179308882-0cd49418',
  database: 'jaazex_erp_test_1792179308882_0cd49418',
  ownerRole: 'jzx_family_m_1792179308882_0cd49418',
  runtimeRole: 'jzx_family_r_1792179308882_0cd49418',
  observerRole: 'jzx_family_o_1792179308882_0cd49418',
  host: '127.0.0.1',
  port: 5432,
  major: 16,
  cluster: '7693253845535830348',
});

class Refusal extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const guard = (ok, code) => {
  if (!ok) throw new Refusal(code);
};

const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function exact(object, keys) {
  guard(object && typeof object === 'object' && !Array.isArray(object) && equal(Object.keys(object).sort(), [...keys].sort()), 'SCHEMA_FIELDS');
}

const MAX_INPUT_BYTES = 1048576; // 1 MB
const MAX_DEPTH = 64;

/**
 * Strict JSON parser that rejects duplicate property names (including escaped equivalents),
 * uses prototype-neutral object construction (Object.create(null)), enforces strict RFC 8259
 * number grammar, rejects unescaped control characters, and enforces strict resource bounds.
 */
function parseJSONStrict(text) {
  let byteLen;
  if (Buffer.isBuffer(text)) {
    byteLen = text.length;
    text = text.toString('utf8');
  } else if (typeof text === 'string') {
    byteLen = Buffer.byteLength(text, 'utf8');
  } else {
    throw new Refusal('MALFORMED_JSON');
  }

  if (byteLen > MAX_INPUT_BYTES) {
    throw new Refusal('INPUT_SIZE_EXCEEDS_LIMIT');
  }

  let idx = 0;

  function skipWhitespace() {
    while (idx < text.length) {
      const c = text.charCodeAt(idx);
      if (c === 0x20 || c === 0x09 || c === 0x0A || c === 0x0D) {
        idx++;
      } else {
        break;
      }
    }
  }

  function parseString() {
    if (text.charCodeAt(idx) !== 0x22) throw new Refusal('MALFORMED_JSON');
    idx++; // skip opening quote
    let str = '';
    while (idx < text.length) {
      const ch = text[idx++];
      // Reject raw, unescaped ASCII control characters U+0000 through U+001F (RFC 8259 §7)
      const code = ch.charCodeAt(0);
      if (code < 0x20) {
        throw new Refusal('MALFORMED_JSON');
      }
      if (ch === '"') {
        return str;
      }
      if (ch === '\\') {
        if (idx >= text.length) throw new Refusal('MALFORMED_JSON');
        const esc = text[idx++];
        if (esc === '"' || esc === '\\' || esc === '/') {
          str += esc;
        } else if (esc === 'b') {
          str += '\b';
        } else if (esc === 'f') {
          str += '\f';
        } else if (esc === 'n') {
          str += '\n';
        } else if (esc === 'r') {
          str += '\r';
        } else if (esc === 't') {
          str += '\t';
        } else if (esc === 'u') {
          const hex = text.slice(idx, idx + 4);
          if (hex.length < 4 || !/^[0-9a-fA-F]{4}$/.test(hex)) throw new Refusal('MALFORMED_JSON');
          idx += 4;
          str += String.fromCharCode(parseInt(hex, 16));
        } else {
          throw new Refusal('MALFORMED_JSON');
        }
      } else {
        str += ch;
      }
    }
    throw new Refusal('MALFORMED_JSON');
  }

  function parseValue(depth) {
    if (depth > MAX_DEPTH) {
      throw new Refusal('MAX_DEPTH_EXCEEDED');
    }
    skipWhitespace();
    if (idx >= text.length) throw new Refusal('MALFORMED_JSON');
    const ch = text[idx];
    if (ch === '{') return parseObject(depth + 1);
    if (ch === '[') return parseArray(depth + 1);
    if (ch === '"') return parseString();
    if (ch === 't' && text.slice(idx, idx + 4) === 'true') { idx += 4; return true; }
    if (ch === 'f' && text.slice(idx, idx + 5) === 'false') { idx += 5; return false; }
    if (ch === 'n' && text.slice(idx, idx + 4) === 'null') { idx += 4; return null; }
    
    // Strict RFC 8259 Number Grammar Parsing
    const start = idx;
    if (text[idx] === '-') idx++;
    
    // Integer part: 0 or [1-9][0-9]*
    if (idx >= text.length) throw new Refusal('MALFORMED_JSON');
    if (text[idx] === '0') {
      idx++;
      // RFC 8259: leading zeroes not allowed, next char cannot be digit
      if (idx < text.length && text[idx] >= '0' && text[idx] <= '9') {
        throw new Refusal('MALFORMED_JSON');
      }
    } else if (text[idx] >= '1' && text[idx] <= '9') {
      while (idx < text.length && text[idx] >= '0' && text[idx] <= '9') {
        idx++;
      }
    } else {
      throw new Refusal('MALFORMED_JSON');
    }

    // Optional fractional part: '.' 1*DIGIT
    if (idx < text.length && text[idx] === '.') {
      idx++;
      if (idx >= text.length || text[idx] < '0' || text[idx] > '9') {
        throw new Refusal('MALFORMED_JSON');
      }
      while (idx < text.length && text[idx] >= '0' && text[idx] <= '9') {
        idx++;
      }
    }

    // Optional exponent part: ('e' / 'E') ['+' / '-'] 1*DIGIT
    if (idx < text.length && (text[idx] === 'e' || text[idx] === 'E')) {
      idx++;
      if (idx < text.length && (text[idx] === '+' || text[idx] === '-')) {
        idx++;
      }
      if (idx >= text.length || text[idx] < '0' || text[idx] > '9') {
        throw new Refusal('MALFORMED_JSON');
      }
      while (idx < text.length && text[idx] >= '0' && text[idx] <= '9') {
        idx++;
      }
    }

    const numStr = text.slice(start, idx);
    const num = Number(numStr);
    if (!Number.isFinite(num)) throw new Refusal('MALFORMED_JSON');
    return num;
  }

  function parseObject(depth) {
    if (depth > MAX_DEPTH) {
      throw new Refusal('MAX_DEPTH_EXCEEDED');
    }
    idx++; // skip {
    // Prototype-neutral construction: __proto__ and constructor are regular own properties
    const obj = Object.create(null);
    const seenKeys = new Set();
    skipWhitespace();
    if (idx < text.length && text[idx] === '}') {
      idx++;
      return obj;
    }
    while (idx < text.length) {
      skipWhitespace();
      if (idx >= text.length || text[idx] !== '"') throw new Refusal('MALFORMED_JSON');
      const key = parseString();
      if (seenKeys.has(key)) {
        throw new Refusal('DUPLICATE_JSON_PROPERTY');
      }
      seenKeys.add(key);
      skipWhitespace();
      if (idx >= text.length || text[idx] !== ':') throw new Refusal('MALFORMED_JSON');
      idx++; // skip :
      const val = parseValue(depth);
      obj[key] = val;
      skipWhitespace();
      if (idx < text.length && text[idx] === '}') {
        idx++;
        return obj;
      }
      if (idx < text.length && text[idx] === ',') {
        idx++;
        continue;
      }
      throw new Refusal('MALFORMED_JSON');
    }
    throw new Refusal('MALFORMED_JSON');
  }

  function parseArray(depth) {
    if (depth > MAX_DEPTH) {
      throw new Refusal('MAX_DEPTH_EXCEEDED');
    }
    idx++; // skip [
    const arr = [];
    skipWhitespace();
    if (idx < text.length && text[idx] === ']') {
      idx++;
      return arr;
    }
    while (idx < text.length) {
      const val = parseValue(depth);
      arr.push(val);
      skipWhitespace();
      if (idx < text.length && text[idx] === ']') {
        idx++;
        return arr;
      }
      if (idx < text.length && text[idx] === ',') {
        idx++;
        continue;
      }
      throw new Refusal('MALFORMED_JSON');
    }
    throw new Refusal('MALFORMED_JSON');
  }

  const result = parseValue(0);
  skipWhitespace();
  if (idx < text.length) throw new Refusal('MALFORMED_JSON');
  return result;
}

/**
 * Strict RFC 8785 JSON Canonicalization Scheme (JCS).
 * Deterministically serializes objects and arrays without outside dependencies.
 * Conforms to RFC 8785: rejects non-finite numbers, cyclic references, lone surrogates, and unsupported types.
 */
function canonicalizeJCS(value, seen = new WeakSet()) {
  if (value === null) {
    return 'null';
  }
  const type = typeof value;
  if (type === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (type === 'number') {
    if (!Number.isFinite(value)) {
      throw new Refusal('JCS_INVALID_NUMBER');
    }
    // RFC 8785 §3.2.2.3: -0 must be serialized as "0"
    if (Object.is(value, -0)) {
      return '0';
    }
    return JSON.stringify(value);
  }
  if (type === 'string') {
    // Check for lone surrogates (RFC 8785 §3.2.2.2 requires valid UTF-8, no unpaired surrogates)
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        // High surrogate; must be followed by low surrogate
        if (i + 1 >= value.length) {
          throw new Refusal('JCS_LONE_SURROGATE');
        }
        const next = value.charCodeAt(i + 1);
        if (next < 0xdc00 || next > 0xdfff) {
          throw new Refusal('JCS_LONE_SURROGATE');
        }
        i++; // skip valid surrogate pair
      } else if (code >= 0xdc00 && code <= 0xdfff) {
        // Unpaired low surrogate
        throw new Refusal('JCS_LONE_SURROGATE');
      }
    }
    return JSON.stringify(value);
  }
  if (type === 'object') {
    if (seen.has(value)) {
      throw new Refusal('JCS_CYCLIC_INPUT');
    }
    seen.add(value);
    if (Array.isArray(value)) {
      // Reject sparse arrays and undefined array elements
      const len = value.length;
      const elements = [];
      for (let i = 0; i < len; i++) {
        if (!(i in value) || value[i] === undefined) {
          throw new Refusal('JCS_SPARSE_ARRAY_FORBIDDEN');
        }
        elements.push(canonicalizeJCS(value[i], seen));
      }
      const res = '[' + elements.join(',') + ']';
      seen.delete(value);
      return res;
    }
    // Reject objects that aren't plain objects (e.g. Map, Set, Date directly without stringify)
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) {
      throw new Refusal('JCS_UNSUPPORTED_TYPE');
    }
    const keys = Object.keys(value).sort();
    const res = '{' + keys.map(k => {
      // Validate key strings for lone surrogates too
      canonicalizeJCS(k, seen);
      return JSON.stringify(k) + ':' + canonicalizeJCS(value[k], seen);
    }).join(',') + '}';
    seen.delete(value);
    return res;
  }
  throw new Refusal('JCS_UNSUPPORTED_TYPE');
}

function parseManifestV2(bytes) {
  let m;
  try {
    m = parseJSONStrict(bytes);
  } catch (err) {
    if (err instanceof Refusal && err.code === 'DUPLICATE_JSON_PROPERTY') throw err;
    throw new Refusal('MALFORMED_MANIFEST');
  }
  return validateManifestV2(m);
}

function validateManifestV2(m) {
  guard(m && typeof m === 'object' && !Array.isArray(m), 'MALFORMED_MANIFEST');
  // Explicitly reject deprecated Manifest v1 with administratorCredentialFile
  if ('administratorCredentialFile' in m) {
    throw new Refusal('DEPRECATED_MANIFEST_V1_FORBIDDEN');
  }

  exact(m, [
    '$schema', 'schemaVersion', 'phase', 'stage', 'runId', 'approvalMarker',
    'postgres', 'database', 'roles', 'credentials', 'signingTrust',
    'migrations', 'sourceHashes', 'fixtureScope', 'scenarios',
    'evidenceDirectory', 'retention', 'noCleanup',
  ]);

  guard(m.$schema === 'https://jaazex.tech/schemas/phase4e-2c/manifest.v2.json', 'SCHEMA_VERSION');
  guard(m.schemaVersion === '2.0.0', 'SCHEMA_VERSION');
  guard(m.phase === '4E-2C', 'WRONG_PHASE');
  guard(['verify-preprovisioned', 'initialize-disposable', 'execute-regressions'].includes(m.stage), 'WRONG_STAGE');
  guard(/^[0-9]{13}-[a-f0-9]{8}$/.test(m.runId), 'RUN_ID');

  const suffix = m.runId.replace('-', '_');
  guard(m.database === 'jaazex_erp_test_' + suffix, 'WRONG_DATABASE_NAME');
  guard(!PROTECTED_DATABASES.includes(m.database), 'PROTECTED_DATABASE_FORBIDDEN');
  guard(m.approvalMarker === 'APPROVED:4E-2C:' + m.runId + ':' + m.database, 'APPROVAL_MARKER');

  exact(m.roles, ['owner', 'runtime', 'observer']);
  guard(m.roles.owner === 'jzx_family_m_' + suffix, 'ROLE_IDENTITY');
  guard(m.roles.runtime === 'jzx_family_r_' + suffix, 'ROLE_IDENTITY');
  guard(m.roles.observer === 'jzx_family_o_' + suffix, 'ROLE_IDENTITY');

  exact(m.postgres, Object.keys(PIN));
  guard(equal(m.postgres, PIN), 'POSTGRES_PIN');

  exact(m.credentials, ['ownerCredentialFile', 'runtimeCredentialFile', 'observerCredentialFile']);
  for (const p of Object.values(m.credentials)) {
    validatePathPolicy(p);
  }

  exact(m.signingTrust, ['operatorKeyFingerprint', 'handoffFile', 'signatureFile']);
  guard(/^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(m.signingTrust.operatorKeyFingerprint), 'FINGERPRINT_FORMAT');
  validatePathPolicy(m.signingTrust.handoffFile);
  validatePathPolicy(m.signingTrust.signatureFile);

  exact(m.migrations, Object.keys(MIGRATIONS));
  guard(equal(Object.entries(m.migrations), Object.entries(MIGRATIONS)), 'MIGRATION_PINS');

  exact(m.sourceHashes, SOURCES);
  guard(Object.values(m.sourceHashes).every(v => /^[a-f0-9]{64}$/.test(v)), 'SOURCE_PINS');

  guard(equal(m.fixtureScope, FIXTURES) && equal(m.scenarios, SCENARIOS), 'FIXTURE_OR_SCENARIO_SCOPE');
  guard(m.retention === 'retain-on-success-and-failure' && m.noCleanup === true, 'CLEANUP_FORBIDDEN');

  const expectedEvidence = path.resolve(ROOT, '../Security Backups', 'Refresh-Family-4E2C-' + m.runId);
  guard(m.evidenceDirectory === expectedEvidence, 'EVIDENCE_DESTINATION');
  return m;
}

function parseHandoffV2(bytes) {
  let h;
  try {
    h = JSON.parse(bytes);
  } catch {
    throw new Refusal('MALFORMED_HANDOFF');
  }
  return validateHandoffV2(h);
}

function validateHandoffV2(h) {
  guard(h && typeof h === 'object' && !Array.isArray(h), 'MALFORMED_HANDOFF');
  exact(h, [
    '$schema', 'schemaVersion', 'phase', 'handoffId', 'runId', 'provisioningStage',
    'createdAt', 'expiresAt', 'postgres', 'database', 'roles',
    'initialStateInventory', 'bindings', 'policies',
  ]);

  guard(h.$schema === 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.json', 'SCHEMA_VERSION');
  guard(h.schemaVersion === '2.0.0', 'SCHEMA_VERSION');
  guard(h.phase === '4E-2C', 'WRONG_PHASE');
  guard(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(h.handoffId), 'HANDOFF_ID');
  guard(/^[0-9]{13}-[a-f0-9]{8}$/.test(h.runId), 'RUN_ID');
  guard(h.provisioningStage === 'PROVISIONED_EMPTY_DATABASE', 'PROVISIONING_STAGE');

  const now = Date.now();
  const created = Date.parse(h.createdAt);
  const expires = Date.parse(h.expiresAt);
  guard(!isNaN(created) && !isNaN(expires), 'TIMESTAMP_FORMAT');
  guard(created <= now + 30000, 'HANDOFF_FUTURE_DATED');
  guard(now <= expires, 'HANDOFF_EXPIRED');

  exact(h.postgres, Object.keys(PIN));
  guard(equal(h.postgres, PIN), 'POSTGRES_PIN');

  const suffix = h.runId.replace('-', '_');
  exact(h.database, ['name', 'oid', 'owner', 'encoding', 'template']);
  guard(h.database.name === 'jaazex_erp_test_' + suffix, 'WRONG_DATABASE_NAME');
  guard(!PROTECTED_DATABASES.includes(h.database.name), 'PROTECTED_DATABASE_FORBIDDEN');
  guard(validateOID(h.database.oid), 'INVALID_DATABASE_OID');
  guard(h.database.owner === 'jzx_family_m_' + suffix, 'DATABASE_OWNER');
  guard(h.database.encoding === 'UTF8', 'DATABASE_ENCODING');
  guard(h.database.template === 'template0', 'DATABASE_TEMPLATE');

  exact(h.roles, ['migrationOwner', 'runtime', 'observer']);
  for (const roleKey of ['migrationOwner', 'runtime', 'observer']) {
    const r = h.roles[roleKey];
    exact(r, ['name', 'oid', 'attributes', 'membershipEdges']);
    guard(validateOID(r.oid), 'INVALID_ROLE_OID');
    exact(r.attributes, ['rolsuper', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolbypassrls', 'rolinherit']);
    guard(Object.values(r.attributes).every(v => v === false), 'ROLE_ELEVATED_ATTRIBUTES_FORBIDDEN');
    guard(Array.isArray(r.membershipEdges) && r.membershipEdges.length === 0, 'ROLE_MEMBERSHIPS_FORBIDDEN');
  }

  guard(h.roles.migrationOwner.name === 'jzx_family_m_' + suffix, 'ROLE_IDENTITY');
  guard(h.roles.runtime.name === 'jzx_family_r_' + suffix, 'ROLE_IDENTITY');
  guard(h.roles.observer.name === 'jzx_family_o_' + suffix, 'ROLE_IDENTITY');

  exact(h.initialStateInventory, ['publicTablesCount', 'installedMigrationsCount']);
  guard(h.initialStateInventory.publicTablesCount === 0, 'TARGET_NOT_EMPTY');
  guard(h.initialStateInventory.installedMigrationsCount === 0, 'TARGET_NOT_EMPTY');

  exact(h.bindings, ['manifestSha256', 'sourceTreeHash', 'migrationsCombinedHash']);
  guard(/^[a-f0-9]{64}$/.test(h.bindings.manifestSha256), 'MANIFEST_HASH_BINDING');
  guard(/^[a-f0-9]{64}$/.test(h.bindings.sourceTreeHash), 'SOURCE_HASH_BINDING');
  guard(/^[a-f0-9]{64}$/.test(h.bindings.migrationsCombinedHash), 'MIGRATION_HASH_BINDING');

  exact(h.policies, ['retention', 'noCleanup', 'evidenceDirectory']);
  guard(h.policies.retention === 'retain-on-success-and-failure' && h.policies.noCleanup === true, 'CLEANUP_FORBIDDEN');
  guard(h.policies.evidenceDirectory === path.resolve(ROOT, '../Security Backups', 'Refresh-Family-4E2C-' + h.runId), 'EVIDENCE_DESTINATION');

  return h;
}

function parseHandoffV2(bytes) {
  let h;
  try {
    h = parseJSONStrict(bytes);
  } catch (err) {
    if (err instanceof Refusal && err.code === 'DUPLICATE_JSON_PROPERTY') throw err;
    throw new Refusal('MALFORMED_HANDOFF');
  }
  return validateHandoffV2(h);
}

function parseSignatureEnvelope(bytes) {
  let s;
  try {
    s = parseJSONStrict(bytes);
  } catch (err) {
    if (err instanceof Refusal) throw err;
    throw new Refusal('MALFORMED_SIGNATURE_ENVELOPE');
  }
  guard(s && typeof s === 'object' && !Array.isArray(s), 'MALFORMED_SIGNATURE_ENVELOPE');
  exact(s, ['$schema', 'schemaVersion', 'handoffId', 'algorithm', 'signerFingerprint', 'signature', 'canonicalization', 'domainSeparation']);
  guard(s.$schema === 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json', 'SCHEMA_VERSION');
  guard(s.schemaVersion === '2.0.0', 'SCHEMA_VERSION');
  guard(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s.handoffId), 'HANDOFF_ID');
  guard(s.algorithm === 'Ed25519', 'UNSUPPORTED_SIGNATURE_ALGORITHM');
  guard(/^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(s.signerFingerprint), 'FINGERPRINT_FORMAT');
  guard(/^[a-f0-9]{128}$/.test(s.signature), 'SIGNATURE_ENCODING');
  guard(s.canonicalization === 'RFC-8785', 'UNSUPPORTED_CANONICALIZATION');
  guard(s.domainSeparation === DOMAIN_SEPARATION, 'WRONG_DOMAIN_SEPARATION');
  return s;
}

/**
 * Validates PostgreSQL unsigned 32-bit Object Identifier (OID).
 * Range: 1 to 4294967295 (2^32 - 1).
 */
function validateOID(val) {
  if (typeof val !== 'string' || !/^[1-9][0-9]*$/.test(val)) {
    return false;
  }
  if (val.length > 10) {
    return false;
  }
  const num = Number(val);
  return Number.isSafeInteger(num) && num >= 1 && num <= 4294967295;
}

function calculateFingerprint(rawPublicKeyBuffer) {
  guard(Buffer.isBuffer(rawPublicKeyBuffer) && rawPublicKeyBuffer.length === 32, 'MALFORMED_PUBLIC_KEY');
  const digest = crypto.createHash('sha256').update(rawPublicKeyBuffer).digest('hex').toUpperCase();
  const pairs = [];
  for (let i = 0; i < digest.length; i += 2) {
    pairs.push(digest.slice(i, i + 2));
  }
  return 'SHA256:' + pairs.join(':');
}

/**
 * Pure Ed25519 signature verification against domain-separated canonical payload.
 * Fail-closed: Requires explicit, non-empty trusted operator list in pinnedStore.
 */
function verifyHandoffSignature(handoffObject, sigEnvelope, rawPublicKeyBuffer, pinnedStore) {
  guard(pinnedStore && typeof pinnedStore === 'object' && !Array.isArray(pinnedStore), 'INVALID_TRUST_STORE');
  exact(pinnedStore, Object.keys(pinnedStore).every(k => ['trusted', 'revoked'].includes(k)) ? Object.keys(pinnedStore) : ['trusted']);
  guard(Array.isArray(pinnedStore.trusted) && pinnedStore.trusted.length > 0, 'UNTRUSTED_OPERATOR_FINGERPRINT');
  for (const fp of pinnedStore.trusted) {
    guard(typeof fp === 'string' && /^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(fp), 'INVALID_TRUSTED_FINGERPRINT_FORMAT');
  }

  guard(sigEnvelope.algorithm === 'Ed25519', 'UNSUPPORTED_SIGNATURE_ALGORITHM');
  guard(sigEnvelope.domainSeparation === DOMAIN_SEPARATION, 'WRONG_DOMAIN_SEPARATION');
  guard(handoffObject.handoffId === sigEnvelope.handoffId, 'HANDOFF_ID_MISMATCH');

  const computedFingerprint = calculateFingerprint(rawPublicKeyBuffer);
  guard(computedFingerprint === sigEnvelope.signerFingerprint, 'FINGERPRINT_MISMATCH');

  if (pinnedStore.revoked) {
    guard(Array.isArray(pinnedStore.revoked), 'INVALID_REVOKED_LIST');
    for (const rfp of pinnedStore.revoked) {
      guard(typeof rfp === 'string' && /^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(rfp), 'INVALID_REVOKED_FINGERPRINT_FORMAT');
    }
    if (pinnedStore.revoked.includes(computedFingerprint)) {
      throw new Refusal('REVOKED_SIGNING_KEY');
    }
  }

  guard(pinnedStore.trusted.includes(computedFingerprint), 'UNTRUSTED_OPERATOR_FINGERPRINT');

  const canonicalPayload = canonicalizeJCS(handoffObject);
  const signingInput = Buffer.concat([
    Buffer.from(DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonicalPayload, 'utf8'),
  ]);

  // Ed25519 SPKI DER prefix: 302a300506032b6570032100 (12 bytes)
  const spkiHeader = Buffer.from('302a300506032b6570032100', 'hex');
  const spkiBuffer = Buffer.concat([spkiHeader, rawPublicKeyBuffer]);
  const spkiKey = crypto.createPublicKey({ key: spkiBuffer, format: 'der', type: 'spki' });

  const signatureBuffer = Buffer.from(sigEnvelope.signature, 'hex');
  const valid = crypto.verify(null, signingInput, spkiKey, signatureBuffer);
  guard(valid, 'SIGNATURE_VERIFICATION_FAILED');
  return true;
}

/**
 * Hard Security Gate: Validates independently authenticated Stage Authorization Artifact.
 * Plain environment strings or embedded markers are strictly refused.
 * Performs genuine Ed25519 signature verification against domain-separated canonical payload.
 * Fail-closed: Requires explicit, non-empty trustedApprovers list in trustStore.
 */
function validateStageAuthorization(artifact, expectedStage, expectedRunId, expectedDatabase, expectedManifestHash, approverKeyBuffer, trustStore) {
  guard(artifact && typeof artifact === 'object' && !Array.isArray(artifact), 'MALFORMED_STAGE_AUTHORIZATION');
  exact(artifact, [
    '$schema', 'schemaVersion', 'phase', 'stage', 'runId', 'database',
    'manifestSha256', 'authorizationId', 'issuedAt', 'expiresAt',
    'approverIdentity', 'signatureAlgorithm', 'signature',
  ]);

  guard(artifact.$schema === 'https://jaazex.tech/schemas/phase4e-2c/stage-authorization.v2.json', 'SCHEMA_VERSION');
  guard(artifact.schemaVersion === '2.0.0', 'SCHEMA_VERSION');
  guard(artifact.phase === '4E-2C', 'WRONG_PHASE');
  guard(artifact.stage === expectedStage, 'STAGE_AUTHORIZATION_MISMATCH');
  guard(artifact.runId === expectedRunId, 'RUN_ID_MISMATCH');
  guard(artifact.database === expectedDatabase, 'DATABASE_MISMATCH');
  guard(artifact.manifestSha256 === expectedManifestHash, 'MANIFEST_HASH_MISMATCH');
  guard(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(artifact.authorizationId), 'INVALID_AUTHORIZATION_ID');

  const now = Date.now();
  const issued = Date.parse(artifact.issuedAt);
  const expires = Date.parse(artifact.expiresAt);
  guard(!isNaN(issued) && !isNaN(expires), 'TIMESTAMP_FORMAT');
  guard(expires > issued, 'EXPIRATION_MUST_EXCEED_ISSUANCE');
  guard(expires - issued <= 86400000, 'LIFETIME_EXCEEDS_MAXIMUM_WINDOW'); // 24 hours max
  guard(issued <= now + 30000, 'STAGE_AUTHORIZATION_FUTURE_DATED');
  guard(now <= expires, 'STAGE_AUTHORIZATION_EXPIRED');

  guard(artifact.signatureAlgorithm === 'Ed25519', 'UNSUPPORTED_SIGNATURE_ALGORITHM');
  guard(typeof artifact.signature === 'string' && /^[a-f0-9]{128}$/.test(artifact.signature), 'SIGNATURE_ENCODING');

  // Hard trust boundary: require independently trusted approver public key
  guard(Buffer.isBuffer(approverKeyBuffer) && approverKeyBuffer.length === 32, 'MALFORMED_APPROVER_PUBLIC_KEY');

  // Hard trust boundary: require valid trustStore policy
  guard(trustStore && typeof trustStore === 'object' && !Array.isArray(trustStore), 'INVALID_TRUST_STORE');
  for (const k of Object.keys(trustStore)) {
    guard(k === 'trustedApprovers' || k === 'revoked', 'UNKNOWN_TRUST_STORE_PROPERTY');
  }
  guard(Array.isArray(trustStore.trustedApprovers) && trustStore.trustedApprovers.length > 0, 'UNTRUSTED_APPROVER_KEY');
  for (const afp of trustStore.trustedApprovers) {
    guard(typeof afp === 'string' && /^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(afp), 'INVALID_TRUSTED_FINGERPRINT_FORMAT');
  }

  const approverFingerprint = calculateFingerprint(approverKeyBuffer);

  if (trustStore.revoked) {
    guard(Array.isArray(trustStore.revoked), 'INVALID_REVOKED_LIST');
    for (const rfp of trustStore.revoked) {
      guard(typeof rfp === 'string' && /^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(rfp), 'INVALID_REVOKED_FINGERPRINT_FORMAT');
    }
    if (trustStore.revoked.includes(approverFingerprint)) {
      throw new Refusal('REVOKED_APPROVER_KEY');
    }
  }

  guard(trustStore.trustedApprovers.includes(approverFingerprint), 'UNTRUSTED_APPROVER_KEY');

  // Construct payload without signature field
  const payloadToSign = {
    $schema: artifact.$schema,
    schemaVersion: artifact.schemaVersion,
    phase: artifact.phase,
    stage: artifact.stage,
    runId: artifact.runId,
    database: artifact.database,
    manifestSha256: artifact.manifestSha256,
    authorizationId: artifact.authorizationId,
    issuedAt: artifact.issuedAt,
    expiresAt: artifact.expiresAt,
    approverIdentity: artifact.approverIdentity,
    signatureAlgorithm: artifact.signatureAlgorithm,
  };

  const canonicalPayload = canonicalizeJCS(payloadToSign);
  const signingInput = Buffer.concat([
    Buffer.from(STAGE_AUTH_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonicalPayload, 'utf8'),
  ]);

  // Ed25519 SPKI DER prefix: 302a300506032b6570032100 (12 bytes)
  const spkiHeader = Buffer.from('302a300506032b6570032100', 'hex');
  const spkiBuffer = Buffer.concat([spkiHeader, approverKeyBuffer]);
  const spkiKey = crypto.createPublicKey({ key: spkiBuffer, format: 'der', type: 'spki' });

  const signatureBuffer = Buffer.from(artifact.signature, 'hex');
  const valid = crypto.verify(null, signingInput, spkiKey, signatureBuffer);
  guard(valid, 'STAGE_AUTH_SIGNATURE_VERIFICATION_FAILED');

  return artifact;
}

/**
 * Pure path policy: rejects relative paths, path traversal, repository credential files,
 * short names, and non-approved roots.
 */
function validatePathPolicy(targetPath) {
  guard(typeof targetPath === 'string' && targetPath.trim().length > 0, 'INVALID_PATH');
  guard(path.isAbsolute(targetPath), 'RELATIVE_PATH_FORBIDDEN');
  guard(!/[\r\n\0]/.test(targetPath), 'CONTROL_CHAR_IN_PATH');
  guard(!targetPath.includes('..'), 'PATH_TRAVERSAL_FORBIDDEN');
  guard(!targetPath.includes('~1') && !targetPath.includes('~2'), 'SHORT_NAME_FORBIDDEN');

  // Prevent loading credentials from inside repository root
  guard(!inside(ROOT, targetPath), 'REPOSITORY_CREDENTIAL_PATH_FORBIDDEN');

  // Must reside inside approved Security Backups directory
  const approvedRoot = path.resolve(ROOT, '../Security Backups');
  guard(inside(approvedRoot, targetPath), 'UNAPPROVED_PATH_ROOT');
  return true;
}

function inside(base, target) {
  const relative = path.relative(path.resolve(base), path.resolve(target));
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function noSymlink(file, io = fs) {
  let current = path.resolve(file);
  for (;;) {
    if (io.existsSync(current)) {
      const stat = io.lstatSync(current);
      guard(!stat.isSymbolicLink(), 'SYMLINK_ESCAPE');
      guard((stat.attributes & 0x400) === 0, 'REPARSE_POINT_TRAVERSAL_FORBIDDEN');
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

function cleanEnvironment(env) {
  guard(!Object.keys(env).some(k => /^(DATABASE_URL|TEST_DATABASE_URL|DIRECT_URL|NODE_OPTIONS|JAAZEX_ISOLATED_DEV)$/.test(k) && env[k]), 'INHERITED_DATABASE_CONFIGURATION');
  guard(env.NODE_ENV !== 'production' && !Object.keys(env).some(k => /^PRISMA_/.test(k) && env[k]), 'INHERITED_PRISMA_CONFIGURATION');
}

function safeIdentifier(value, m) {
  guard([m.database, m.roles.owner, m.roles.runtime, m.roles.observer].includes(value) && /^[a-z0-9_]{1,63}$/.test(value), 'UNSAFE_IDENTIFIER');
  return '"' + value + '"';
}

function migrationInventory(directory = path.join(ROOT, 'backend/prisma/migrations'), io = fs) {
  guard(path.resolve(directory) === path.join(ROOT, 'backend/prisma/migrations'), 'MIGRATION_PATH');
  noSymlink(directory, io);
  const names = io.readdirSync(directory).filter(n => n !== 'migration_lock.toml').sort();
  guard(equal(names, Object.keys(MIGRATIONS)), 'MIGRATION_INVENTORY');
  const result = {};
  for (const name of names) {
    guard(/^[0-9]{14}_[a-z0-9_]+$/.test(name), 'MIGRATION_TRAVERSAL');
    const file = path.join(directory, name, 'migration.sql');
    noSymlink(file, io);
    guard(io.lstatSync(file).isFile() && inside(directory, io.realpathSync(file)), 'MIGRATION_ESCAPE');
    result[name] = hash(io.readFileSync(file));
    guard(result[name] === MIGRATIONS[name], 'MIGRATION_HASH_MISMATCH');
  }
  return result;
}

function staticPreflight(m, io = fs) {
  validateManifestV2(m);
  noSymlink(m.evidenceDirectory, io);
  guard(!io.existsSync(m.evidenceDirectory), 'EVIDENCE_COLLISION');
  const inventory = migrationInventory(undefined, io);
  for (const file of SOURCES) {
    const full = path.join(ROOT, file);
    noSymlink(full, io);
    guard(hash(io.readFileSync(full)) === m.sourceHashes[file], 'SOURCE_HASH_MISMATCH');
  }
  return { phase: m.phase, stage: m.stage, migrations: Object.keys(inventory).length, inventoryHash: hash(JSON.stringify(inventory)), networkAccess: false, credentialsLoaded: false };
}

function diagnostic(error, stage) {
  return {
    stage,
    category: error instanceof Refusal ? 'SAFETY_REFUSAL' : error?.code === 'ERR_ASSERTION' ? 'ASSERTION_FAILURE' : 'DATABASE_OR_INFRASTRUCTURE_ERROR',
    code: error instanceof Refusal ? error.code : /^P[0-9]{4}$/.test(error?.code || '') ? error.code : 'PRIVATE_DIAGNOSTICS_SUPPRESSED',
    sqlstate: /^[0-9A-Z]{5}$/.test(error?.meta?.code || '') ? error.meta.code : 'NOT AVAILABLE',
  };
}

/**
 * Pure verification of an evidence hash-chain entry.
 */
function verifyEvidenceChainEntry(artifact, previousArtifactBytes) {
  guard(artifact && typeof artifact === 'object' && !Array.isArray(artifact), 'MALFORMED_EVIDENCE_ARTIFACT');
  guard(typeof artifact.previousArtifactSha256 === 'string', 'MISSING_CHAIN_LINK');
  const expectedPrevious = hash(previousArtifactBytes);
  guard(artifact.previousArtifactSha256 === expectedPrevious, 'BROKEN_EVIDENCE_HASH_CHAIN');
  return true;
}

/**
 * Computes canonical recordSha256 for a journal entry using RFC 8785 canonicalization.
 * Excludes recordSha256 from the hashed payload.
 */
function computeJournalRecordHash(entry) {
  guard(entry && typeof entry === 'object' && !Array.isArray(entry), 'MALFORMED_JOURNAL_ENTRY');
  const payloadToHash = {
    schemaVersion: entry.schemaVersion,
    sequence: entry.sequence,
    stage: entry.stage,
    authorizationId: entry.authorizationId,
    runId: entry.runId,
    database: entry.database,
    manifestSha256: entry.manifestSha256,
    handoffSha256: entry.handoffSha256,
    consumedAt: entry.consumedAt,
    previousRecordSha256: entry.previousRecordSha256,
  };
  const canonical = canonicalizeJCS(payloadToHash);
  return hash(Buffer.from(canonical, 'utf8'));
}

/**
 * K1: Strict Replay-Journal Record Schema Validator.
 * Enforces exact schema, frozen identity, UUID format, hash formats, and stage boundaries.
 */
function validateJournalRecord(entry) {
  guard(entry && typeof entry === 'object' && !Array.isArray(entry), 'MALFORMED_JOURNAL_ENTRY');
  exact(entry, [
    'schemaVersion', 'sequence', 'stage', 'authorizationId', 'runId',
    'database', 'manifestSha256', 'handoffSha256', 'consumedAt',
    'previousRecordSha256', 'recordSha256',
  ]);

  guard(entry.schemaVersion === '2.0.0', 'INVALID_JOURNAL_SCHEMA_VERSION');
  guard(typeof entry.sequence === 'number' && Number.isSafeInteger(entry.sequence) && entry.sequence >= 1, 'INVALID_JOURNAL_SEQUENCE');
  guard(['verify-preprovisioned', 'initialize-disposable', 'execute-regressions'].includes(entry.stage), 'INVALID_JOURNAL_STAGE');
  guard(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(entry.authorizationId), 'INVALID_AUTHORIZATION_ID');
  guard(entry.runId === FROZEN_IDENTITY.runId, 'RUN_ID_MISMATCH');
  guard(entry.database === FROZEN_IDENTITY.database, 'DATABASE_MISMATCH');
  guard(!PROTECTED_DATABASES.includes(entry.database), 'PROTECTED_DATABASE_FORBIDDEN');
  guard(/^[a-f0-9]{64}$/.test(entry.manifestSha256), 'INVALID_MANIFEST_HASH_FORMAT');
  guard(/^[a-f0-9]{64}$/.test(entry.handoffSha256), 'INVALID_HANDOFF_HASH_FORMAT');
  guard(/^[a-f0-9]{64}$/.test(entry.previousRecordSha256), 'INVALID_PREVIOUS_RECORD_HASH_FORMAT');
  guard(/^[a-f0-9]{64}$/.test(entry.recordSha256), 'INVALID_RECORD_HASH_FORMAT');

  const consumed = Date.parse(entry.consumedAt);
  guard(!isNaN(consumed), 'INVALID_CONSUMED_TIMESTAMP_FORMAT');

  const expectedRecordHash = computeJournalRecordHash(entry);
  guard(entry.recordSha256 === expectedRecordHash, 'JOURNAL_RECORD_HASH_MISMATCH');

  return entry;
}

/**
 * K2: Replay-Journal Chain Validator.
 * Evaluates an in-memory sequence of journal entries.
 * Enforces contiguous sequence, stage ordering, non-replay, hash linkages, and returns root hash.
 * If options.requireCompleteChain is true, enforces that exactly 3 entries exist reaching 'execute-regressions'.
 * Default behavior: validates legitimate partial chains (length 1 to 3).
 */
function validateJournalChain(entries, options = {}) {
  guard(Array.isArray(entries), 'INVALID_JOURNAL_CHAIN');
  guard(entries.length >= 1 && entries.length <= 3, 'INVALID_JOURNAL_CHAIN_LENGTH');

  guard(options && typeof options === 'object' && !Array.isArray(options), 'INVALID_JOURNAL_OPTIONS');
  for (const optKey of Object.keys(options)) {
    guard(optKey === 'requireCompleteChain', 'UNKNOWN_JOURNAL_OPTION');
  }
  const requireComplete = options.requireCompleteChain === true;
  if ('requireCompleteChain' in options) {
    guard(typeof options.requireCompleteChain === 'boolean', 'INVALID_JOURNAL_OPTION_TYPE');
  }

  const STAGE_ORDER = ['verify-preprovisioned', 'initialize-disposable', 'execute-regressions'];
  const seenAuthIds = new Set();
  const seenStages = new Set();
  let expectedPrevHash = GENESIS_RECORD_PREDECESSOR;
  let firstManifestSha256 = null;
  let firstHandoffSha256 = null;

  for (let i = 0; i < entries.length; i++) {
    const entry = validateJournalRecord(entries[i]);
    const expectedSeq = i + 1;
    guard(entry.sequence === expectedSeq, 'JOURNAL_SEQUENCE_GAP');

    const expectedStage = STAGE_ORDER[i];
    guard(entry.stage === expectedStage, 'INVALID_STAGE_ORDER');

    guard(!seenStages.has(entry.stage), 'REPEATED_STAGE_CONSUMPTION');
    seenStages.add(entry.stage);

    guard(!seenAuthIds.has(entry.authorizationId), 'REPEATED_AUTHORIZATION_TOKEN');
    seenAuthIds.add(entry.authorizationId);

    if (i === 0) {
      guard(entry.previousRecordSha256 === GENESIS_RECORD_PREDECESSOR, 'INVALID_GENESIS_PREVIOUS_HASH');
      firstManifestSha256 = entry.manifestSha256;
      firstHandoffSha256 = entry.handoffSha256;
    } else {
      guard(entry.previousRecordSha256 === expectedPrevHash, 'BROKEN_JOURNAL_HASH_CHAIN');
      guard(entry.manifestSha256 === firstManifestSha256, 'JOURNAL_MANIFEST_HASH_MUTATION');
      guard(entry.handoffSha256 === firstHandoffSha256, 'JOURNAL_HANDOFF_HASH_MUTATION');
    }

    expectedPrevHash = entry.recordSha256;
  }

  const isComplete = entries.length === 3 && entries[2].stage === 'execute-regressions';
  if (requireComplete) {
    guard(isComplete, 'INCOMPLETE_JOURNAL_CHAIN');
  }

  return {
    valid: true,
    entriesCount: entries.length,
    finalStage: entries[entries.length - 1].stage,
    isComplete,
    journalChainRootSha256: expectedPrevHash,
  };
}

/**
 * K3: Strict Final Evidence Attestation Payload Schema Validator.
 * Binds frozen identities, OIDs, digests, timestamps, and stage authorization IDs.
 */
function validateEvidenceAttestationPayload(payload) {
  guard(payload && typeof payload === 'object' && !Array.isArray(payload), 'MALFORMED_ATTESTATION_PAYLOAD');
  exact(payload, [
    '$schema', 'schemaVersion', 'runId', 'database', 'clusterIdentifier',
    'databaseOid', 'migrationOwnerOid', 'runtimeRoleOid', 'observerRoleOid',
    'manifestSha256', 'signedHandoffSha256', 'sourceInventorySha256',
    'migrationInventorySha256', 'scenarioResultsSha256', 'evidenceChainRootSha256',
    'journalChainRootSha256', 'finalVerificationStatus', 'observedAt',
    'observerIdentity', 'stageAuthorizationIds',
  ]);

  guard(payload.$schema === 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.json', 'SCHEMA_VERSION');
  guard(payload.schemaVersion === '2.0.0', 'SCHEMA_VERSION');
  guard(payload.runId === FROZEN_IDENTITY.runId, 'RUN_ID_MISMATCH');
  guard(payload.database === FROZEN_IDENTITY.database, 'DATABASE_MISMATCH');
  guard(!PROTECTED_DATABASES.includes(payload.database), 'PROTECTED_DATABASE_FORBIDDEN');
  guard(payload.clusterIdentifier === FROZEN_IDENTITY.cluster, 'CLUSTER_IDENTIFIER_MISMATCH');

  guard(validateOID(payload.databaseOid), 'INVALID_DATABASE_OID');
  guard(validateOID(payload.migrationOwnerOid), 'INVALID_ROLE_OID');
  guard(validateOID(payload.runtimeRoleOid), 'INVALID_ROLE_OID');
  guard(validateOID(payload.observerRoleOid), 'INVALID_ROLE_OID');

  const oids = [payload.databaseOid, payload.migrationOwnerOid, payload.runtimeRoleOid, payload.observerRoleOid];
  guard(new Set(oids).size === 4, 'OIDS_MUST_BE_DISTINCT');

  for (const hKey of [
    'manifestSha256', 'signedHandoffSha256', 'sourceInventorySha256',
    'migrationInventorySha256', 'scenarioResultsSha256',
    'evidenceChainRootSha256', 'journalChainRootSha256',
  ]) {
    guard(/^[a-f0-9]{64}$/.test(payload[hKey]), 'INVALID_DIGEST_FORMAT');
  }

  guard(payload.finalVerificationStatus === 'VERIFIED_SUCCESSFUL', 'UNEXPECTED_VERIFICATION_STATUS');
  guard(typeof payload.observerIdentity === 'string' && payload.observerIdentity.trim().length > 0, 'INVALID_OBSERVER_IDENTITY');

  const observed = Date.parse(payload.observedAt);
  guard(!isNaN(observed), 'INVALID_OBSERVED_TIMESTAMP_FORMAT');

  exact(payload.stageAuthorizationIds, ['verifyPreprovisioned', 'initializeDisposable', 'executeRegressions']);
  for (const authId of Object.values(payload.stageAuthorizationIds)) {
    guard(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(authId), 'INVALID_AUTHORIZATION_ID');
  }
  const stageAuthSet = new Set(Object.values(payload.stageAuthorizationIds));
  guard(stageAuthSet.size === 3, 'STAGE_AUTHORIZATION_IDS_MUST_BE_DISTINCT');

  return payload;
}

/**
 * K4: Pure Ed25519 Evidence-Attestation Verifier.
 * Verifies genuine 64-byte Ed25519 signature over canonical payload under domain separation.
 * Validates against trusted-observer policy and caller-supplied expected frozen digests.
 * Fail-closed: expectedHashes MUST be explicitly supplied by caller with exact 4 fields.
 */
function verifyFinalEvidenceAttestation(payload, sigEnvelope, rawObserverPubKey, trustStore, expectedHashes) {
  // 1. Strict schema validation of payload
  validateEvidenceAttestationPayload(payload);

  // 2. Strict envelope validation
  guard(sigEnvelope && typeof sigEnvelope === 'object' && !Array.isArray(sigEnvelope), 'MALFORMED_SIGNATURE_ENVELOPE');
  exact(sigEnvelope, [
    '$schema', 'schemaVersion', 'attestationId', 'algorithm', 'signerFingerprint',
    'signature', 'canonicalization', 'domainSeparation',
  ]);

  guard(sigEnvelope.$schema === 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json', 'SCHEMA_VERSION');
  guard(sigEnvelope.schemaVersion === '2.0.0', 'SCHEMA_VERSION');
  guard(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sigEnvelope.attestationId), 'INVALID_ATTESTATION_ID');
  guard(sigEnvelope.algorithm === 'Ed25519', 'UNSUPPORTED_SIGNATURE_ALGORITHM');
  guard(sigEnvelope.canonicalization === 'RFC-8785', 'UNSUPPORTED_CANONICALIZATION');
  guard(sigEnvelope.domainSeparation === EVIDENCE_ATTESTATION_DOMAIN_SEPARATION, 'WRONG_DOMAIN_SEPARATION');
  guard(typeof sigEnvelope.signature === 'string' && /^[a-f0-9]{128}$/.test(sigEnvelope.signature), 'SIGNATURE_ENCODING');

  // 3. Observer public key & trustStore validation
  guard(Buffer.isBuffer(rawObserverPubKey) && rawObserverPubKey.length === 32, 'MALFORMED_OBSERVER_PUBLIC_KEY');
  const computedFingerprint = calculateFingerprint(rawObserverPubKey);
  guard(sigEnvelope.signerFingerprint === computedFingerprint, 'FINGERPRINT_MISMATCH');

  guard(trustStore && typeof trustStore === 'object' && !Array.isArray(trustStore), 'INVALID_TRUST_STORE');
  for (const k of Object.keys(trustStore)) {
    guard(k === 'trustedObservers' || k === 'revoked', 'UNKNOWN_TRUST_STORE_PROPERTY');
  }
  guard(Array.isArray(trustStore.trustedObservers) && trustStore.trustedObservers.length > 0, 'UNTRUSTED_OBSERVER_KEY');
  for (const ofp of trustStore.trustedObservers) {
    guard(typeof ofp === 'string' && /^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(ofp), 'INVALID_TRUSTED_FINGERPRINT_FORMAT');
  }

  if (trustStore.revoked) {
    guard(Array.isArray(trustStore.revoked), 'INVALID_REVOKED_LIST');
    for (const rfp of trustStore.revoked) {
      guard(typeof rfp === 'string' && /^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(rfp), 'INVALID_REVOKED_FINGERPRINT_FORMAT');
    }
    if (trustStore.revoked.includes(computedFingerprint)) {
      throw new Refusal('REVOKED_OBSERVER_KEY');
    }
  }

  guard(trustStore.trustedObservers.includes(computedFingerprint), 'UNTRUSTED_OBSERVER_KEY');

  // 4. Validate caller-supplied expected hashes (MANDATORY & FAIL-CLOSED)
  guard(expectedHashes && typeof expectedHashes === 'object' && !Array.isArray(expectedHashes), 'MISSING_EXPECTED_HASHES');
  exact(expectedHashes, [
    'manifestSha256',
    'signedHandoffSha256',
    'evidenceChainRootSha256',
    'journalChainRootSha256',
  ]);

  for (const expKey of [
    'manifestSha256',
    'signedHandoffSha256',
    'evidenceChainRootSha256',
    'journalChainRootSha256',
  ]) {
    guard(typeof expectedHashes[expKey] === 'string' && /^[a-f0-9]{64}$/.test(expectedHashes[expKey]), 'INVALID_EXPECTED_HASH_FORMAT');
  }

  guard(payload.manifestSha256 === expectedHashes.manifestSha256, 'MANIFEST_HASH_MISMATCH');
  guard(payload.signedHandoffSha256 === expectedHashes.signedHandoffSha256, 'HANDOFF_HASH_MISMATCH');
  guard(payload.evidenceChainRootSha256 === expectedHashes.evidenceChainRootSha256, 'EVIDENCE_CHAIN_ROOT_MISMATCH');
  guard(payload.journalChainRootSha256 === expectedHashes.journalChainRootSha256, 'JOURNAL_CHAIN_ROOT_MISMATCH');

  // 5. Construct domain-separated signing input & verify Ed25519 signature
  const canonicalPayload = canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonicalPayload, 'utf8'),
  ]);

  // Ed25519 SPKI DER prefix: 302a300506032b6570032100 (12 bytes)
  const spkiHeader = Buffer.from('302a300506032b6570032100', 'hex');
  const spkiBuffer = Buffer.concat([spkiHeader, rawObserverPubKey]);
  const spkiKey = crypto.createPublicKey({ key: spkiBuffer, format: 'der', type: 'spki' });

  const signatureBuffer = Buffer.from(sigEnvelope.signature, 'hex');
  const valid = crypto.verify(null, signingInput, spkiKey, signatureBuffer);
  guard(valid, 'EVIDENCE_ATTESTATION_SIGNATURE_VERIFICATION_FAILED');

  return {
    verified: true,
    runId: payload.runId,
    database: payload.database,
    observerFingerprint: computedFingerprint,
    journalChainRootSha256: payload.journalChainRootSha256,
    evidenceChainRootSha256: payload.evidenceChainRootSha256,
  };
}

/**
 * Composed Pure Verification: Enforces full composition between Manifest v2,
 * Handoff v2, Signature Envelope, and Frozen Verification Identity.
 * Requires an explicit, non-empty pinnedStore for the operator key.
 * Does NOT connect to PostgreSQL or read credentials.
 */
function verifyComposedHandoffManifest(manifestBytes, handoffBytes, sigBytes, rawOperatorPubKey, pinnedStore) {
  // 1. Strict parsing with duplicate property rejection
  const m = parseManifestV2(manifestBytes);
  const h = parseHandoffV2(handoffBytes);
  const s = parseSignatureEnvelope(sigBytes);

  // 2. Verify frozen run identity & database targeting
  guard(m.runId === FROZEN_IDENTITY.runId, 'RUN_ID_MISMATCH');
  guard(h.runId === FROZEN_IDENTITY.runId, 'RUN_ID_MISMATCH');
  guard(m.database === FROZEN_IDENTITY.database, 'DATABASE_MISMATCH');
  guard(h.database.name === FROZEN_IDENTITY.database, 'DATABASE_MISMATCH');
  guard(!PROTECTED_DATABASES.includes(m.database), 'PROTECTED_DATABASE_FORBIDDEN');
  guard(!PROTECTED_DATABASES.includes(h.database.name), 'PROTECTED_DATABASE_FORBIDDEN');

  // 3. Verify roles match frozen identity
  guard(m.roles.owner === FROZEN_IDENTITY.ownerRole, 'ROLE_IDENTITY_MISMATCH');
  guard(m.roles.runtime === FROZEN_IDENTITY.runtimeRole, 'ROLE_IDENTITY_MISMATCH');
  guard(m.roles.observer === FROZEN_IDENTITY.observerRole, 'ROLE_IDENTITY_MISMATCH');
  guard(h.roles.migrationOwner.name === FROZEN_IDENTITY.ownerRole, 'ROLE_IDENTITY_MISMATCH');
  guard(h.roles.runtime.name === FROZEN_IDENTITY.runtimeRole, 'ROLE_IDENTITY_MISMATCH');
  guard(h.roles.observer.name === FROZEN_IDENTITY.observerRole, 'ROLE_IDENTITY_MISMATCH');

  // 4. Role identities must be distinct
  const roleSet = new Set([m.roles.owner, m.roles.runtime, m.roles.observer]);
  guard(roleSet.size === 3, 'ROLE_IDENTITIES_MUST_BE_DISTINCT');

  // 5. Database OID and role OIDs must be distinct
  const oidSet = new Set([h.database.oid, h.roles.migrationOwner.oid, h.roles.runtime.oid, h.roles.observer.oid]);
  guard(oidSet.size === 4, 'OIDS_MUST_BE_DISTINCT');

  // 6. Verify postgres connection pin
  guard(equal(m.postgres, PIN), 'POSTGRES_PIN_MISMATCH');
  guard(equal(h.postgres, PIN), 'POSTGRES_PIN_MISMATCH');

  // 7. Verify bindings between handoff and manifest
  const manifestSha256 = hash(manifestBytes);
  guard(h.bindings.manifestSha256 === manifestSha256, 'MANIFEST_HASH_BINDING_MISMATCH');

  // 8. Verify operator key fingerprint matches manifest
  const computedFingerprint = calculateFingerprint(rawOperatorPubKey);
  guard(m.signingTrust.operatorKeyFingerprint === computedFingerprint, 'OPERATOR_FINGERPRINT_MISMATCH');
  guard(s.signerFingerprint === computedFingerprint, 'SIGNER_FINGERPRINT_MISMATCH');

  // 9. Verify cryptographic handoff signature
  verifyHandoffSignature(h, s, rawOperatorPubKey, pinnedStore);

  return {
    verified: true,
    runId: m.runId,
    database: m.database,
    manifestSha256,
    operatorFingerprint: computedFingerprint,
  };
}

// Deliberately blocked functions: live launcher and database queries fail closed
function launcherExecutionBlocked() {
  throw new Refusal('LAUNCHER_EXECUTION_FORBIDDEN_IN_RESTRICTED_MODE');
}

module.exports = {
  ROOT, PIN, FROZEN_IDENTITY, MIGRATIONS, FIXTURES, SCENARIOS, SOURCES, AUDIT_COLUMNS,
  DOMAIN_SEPARATION, STAGE_AUTH_DOMAIN_SEPARATION, EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  GENESIS_RECORD_PREDECESSOR, PROTECTED_DATABASES, MAX_INPUT_BYTES, MAX_DEPTH,
  Refusal, guard, hash, equal, exact, parseJSONStrict, canonicalizeJCS,
  parseManifestV2, validateManifestV2, parseHandoffV2, validateHandoffV2, parseSignatureEnvelope,
  validateOID, calculateFingerprint, verifyHandoffSignature, validateStageAuthorization,
  verifyComposedHandoffManifest, computeJournalRecordHash, validateJournalRecord, validateJournalChain,
  validateEvidenceAttestationPayload, verifyFinalEvidenceAttestation,
  validatePathPolicy, inside, noSymlink, cleanEnvironment, safeIdentifier, migrationInventory,
  staticPreflight, diagnostic, verifyEvidenceChainEntry, launcherExecutionBlocked,
};
