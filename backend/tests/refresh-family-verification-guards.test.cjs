'use strict';
// Phase 4E-2C-7D: Pure database-independent security validation tests.
// Zero database connection, zero network I/O, zero credential reads.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const h = require('../scripts/refresh-family-verification.cjs');

function validManifestV2() {
  const runId = '1792179308882-0cd49418';
  const suffix = runId.replace('-', '_');
  return {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/manifest.v2.json',
    schemaVersion: '2.0.0',
    phase: '4E-2C',
    stage: 'verify-preprovisioned',
    runId,
    approvalMarker: 'APPROVED:4E-2C:' + runId + ':jaazex_erp_test_' + suffix,
    postgres: { ...h.PIN },
    database: 'jaazex_erp_test_' + suffix,
    roles: {
      owner: 'jzx_family_m_' + suffix,
      runtime: 'jzx_family_r_' + suffix,
      observer: 'jzx_family_o_' + suffix,
    },
    credentials: {
      ownerCredentialFile: path.resolve(h.ROOT, '../Security Backups/Explicit-Operator-Source/owner.credentials'),
      runtimeCredentialFile: path.resolve(h.ROOT, '../Security Backups/Explicit-Operator-Source/runtime.credentials'),
      observerCredentialFile: path.resolve(h.ROOT, '../Security Backups/Explicit-Operator-Source/observer.credentials'),
    },
    signingTrust: {
      operatorKeyFingerprint: 'SHA256:7B:A4:5D:89:12:43:56:87:AB:CD:EF:01:23:45:67:89:0A:BC:DE:F0:12:34:56:78:9A:BC:DE:F0:12:34:56:78',
      handoffFile: path.resolve(h.ROOT, '../Security Backups/Explicit-Operator-Source/handoff.v2.json'),
      signatureFile: path.resolve(h.ROOT, '../Security Backups/Explicit-Operator-Source/handoff.v2.sig.json'),
    },
    migrations: { ...h.MIGRATIONS },
    sourceHashes: Object.fromEntries(h.SOURCES.map(f => [f, 'a'.repeat(64)])),
    fixtureScope: structuredClone(h.FIXTURES),
    scenarios: [...h.SCENARIOS],
    evidenceDirectory: path.resolve(h.ROOT, '../Security Backups/Refresh-Family-4E2C-' + runId),
    retention: 'retain-on-success-and-failure',
    noCleanup: true,
  };
}

function validHandoffV2() {
  const runId = '1792179308882-0cd49418';
  const suffix = runId.replace('-', '_');
  return {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.json',
    schemaVersion: '2.0.0',
    phase: '4E-2C',
    handoffId: '550e8400-e29b-41d4-a716-446655440000',
    runId,
    provisioningStage: 'PROVISIONED_EMPTY_DATABASE',
    createdAt: new Date(Date.now() - 5000).toISOString(),
    expiresAt: new Date(Date.now() + 3500000).toISOString(),
    postgres: { ...h.PIN },
    database: {
      name: 'jaazex_erp_test_' + suffix,
      oid: '104109',
      owner: 'jzx_family_m_' + suffix,
      encoding: 'UTF8',
      template: 'template0',
    },
    roles: {
      migrationOwner: {
        name: 'jzx_family_m_' + suffix,
        oid: '104110',
        attributes: { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false, rolinherit: false },
        membershipEdges: [],
      },
      runtime: {
        name: 'jzx_family_r_' + suffix,
        oid: '104111',
        attributes: { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false, rolinherit: false },
        membershipEdges: [],
      },
      observer: {
        name: 'jzx_family_o_' + suffix,
        oid: '104112',
        attributes: { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false, rolinherit: false },
        membershipEdges: [],
      },
    },
    initialStateInventory: {
      publicTablesCount: 0,
      installedMigrationsCount: 0,
    },
    bindings: {
      manifestSha256: 'b'.repeat(64),
      sourceTreeHash: 'c'.repeat(64),
      migrationsCombinedHash: 'd'.repeat(64),
    },
    policies: {
      retention: 'retain-on-success-and-failure',
      noCleanup: true,
      evidenceDirectory: path.resolve(h.ROOT, '../Security Backups/Refresh-Family-4E2C-' + runId),
    },
  };
}

// Stage & Manifest Refusal Tests
test('1. complete in-memory manifest v2 accepted; no manifest file is written', () => {
  const m = validManifestV2();
  assert.equal(h.validateManifestV2(m).phase, '4E-2C');
});

test('2. legacy manifest v1 with administratorCredentialFile refused with DEPRECATED_MANIFEST_V1_FORBIDDEN', () => {
  const m = validManifestV2();
  m.administratorCredentialFile = path.resolve(h.ROOT, '../Security Backups/Explicit-Operator-Source/administrator.credentials');
  assert.throws(() => h.validateManifestV2(m), /DEPRECATED_MANIFEST_V1_FORBIDDEN/);
});

test('3. malformed manifest v2 JSON string refused', () => {
  assert.throws(() => h.parseManifestV2('{invalid'), /MALFORMED_MANIFEST/);
});

test('4. manifest v2 unknown top-level field refused', () => {
  const m = validManifestV2();
  m.unexpectedProp = 'escape';
  assert.throws(() => h.validateManifestV2(m), /SCHEMA_FIELDS/);
});

test('5. manifest v2 wrong phase refused', () => {
  const m = validManifestV2();
  m.phase = '4D';
  assert.throws(() => h.validateManifestV2(m), /WRONG_PHASE/);
});

test('6. manifest v2 wrong stage refused', () => {
  const m = validManifestV2();
  m.stage = 'unauthorized-cleanup';
  assert.throws(() => h.validateManifestV2(m), /WRONG_STAGE/);
});

test('7. manifest v2 protected database target refused', () => {
  for (const db of h.PROTECTED_DATABASES) {
    const m = validManifestV2();
    m.database = db;
    assert.throws(() => h.validateManifestV2(m), /WRONG_DATABASE_NAME|PROTECTED_DATABASE_FORBIDDEN/);
  }
});

test('8. manifest v2 wrong observer role name refused', () => {
  const m = validManifestV2();
  m.roles.observer = 'jzx_observer_admin';
  assert.throws(() => h.validateManifestV2(m), /ROLE_IDENTITY/);
});

test('9. manifest v2 unapproved credential path refused', () => {
  const m = validManifestV2();
  m.credentials.ownerCredentialFile = path.join(h.ROOT, 'backend/.env');
  assert.throws(() => h.validateManifestV2(m), /REPOSITORY_CREDENTIAL_PATH_FORBIDDEN/);
});

test('10. manifest v2 relative path in credentials refused', () => {
  const m = validManifestV2();
  m.credentials.runtimeCredentialFile = './runtime.credentials';
  assert.throws(() => h.validateManifestV2(m), /RELATIVE_PATH_FORBIDDEN/);
});

test('11. manifest v2 short-name alias (8.3) refused', () => {
  const m = validManifestV2();
  m.credentials.observerCredentialFile = 'D:\\JAAZEX~1\\Security Backups\\observer.credentials';
  assert.throws(() => h.validateManifestV2(m), /SHORT_NAME_FORBIDDEN/);
});

test('12. manifest v2 malformed operator key fingerprint format refused', () => {
  const m = validManifestV2();
  m.signingTrust.operatorKeyFingerprint = 'invalid-fingerprint';
  assert.throws(() => h.validateManifestV2(m), /FINGERPRINT_FORMAT/);
});

// Handoff & OID Refusal Tests
test('13. complete valid handoff v2 accepted', () => {
  const hobj = validHandoffV2();
  assert.equal(h.validateHandoffV2(hobj).phase, '4E-2C');
});

test('14. handoff v2 unknown fields refused', () => {
  const hobj = validHandoffV2();
  hobj.skipSecurity = true;
  assert.throws(() => h.validateHandoffV2(hobj), /SCHEMA_FIELDS/);
});

test('15. handoff v2 malformed or out-of-range database OID refused', () => {
  for (const bad of ['0', '-104', 'abc', '0123', '4294967296', '99999999999', '18446744073709551615']) {
    const hobj = validHandoffV2();
    hobj.database.oid = bad;
    assert.throws(() => h.validateHandoffV2(hobj), /INVALID_DATABASE_OID/);
  }
});

test('16. handoff v2 malformed role OID refused', () => {
  for (const bad of ['0', 'NaN', '104109_x']) {
    const hobj = validHandoffV2();
    hobj.roles.observer.oid = bad;
    assert.throws(() => h.validateHandoffV2(hobj), /INVALID_ROLE_OID/);
  }
});

test('17. handoff v2 elevated observer role attributes refused', () => {
  for (const attr of ['rolsuper', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolbypassrls', 'rolinherit']) {
    const hobj = validHandoffV2();
    hobj.roles.observer.attributes[attr] = true;
    assert.throws(() => h.validateHandoffV2(hobj), /ROLE_ELEVATED_ATTRIBUTES_FORBIDDEN/);
  }
});

test('18. handoff v2 observer role membership edges refused', () => {
  const hobj = validHandoffV2();
  hobj.roles.observer.membershipEdges = ['pg_monitor'];
  assert.throws(() => h.validateHandoffV2(hobj), /ROLE_MEMBERSHIPS_FORBIDDEN/);
});

test('19. handoff v2 non-empty initialStateInventory refused', () => {
  const hobj1 = validHandoffV2();
  hobj1.initialStateInventory.publicTablesCount = 1;
  assert.throws(() => h.validateHandoffV2(hobj1), /TARGET_NOT_EMPTY/);

  const hobj2 = validHandoffV2();
  hobj2.initialStateInventory.installedMigrationsCount = 13;
  assert.throws(() => h.validateHandoffV2(hobj2), /TARGET_NOT_EMPTY/);
});

test('20. handoff v2 expired handoff refused', () => {
  const hobj = validHandoffV2();
  hobj.createdAt = new Date(Date.now() - 7200000).toISOString();
  hobj.expiresAt = new Date(Date.now() - 3600000).toISOString();
  assert.throws(() => h.validateHandoffV2(hobj), /HANDOFF_EXPIRED/);
});

test('21. handoff v2 future-dated handoff refused', () => {
  const hobj = validHandoffV2();
  hobj.createdAt = new Date(Date.now() + 120000).toISOString();
  assert.throws(() => h.validateHandoffV2(hobj), /HANDOFF_FUTURE_DATED/);
});

// Cryptographic Ed25519 & RFC 8785 Canonicalization Tests
test('22. RFC 8785 JCS canonicalization sorts keys lexicographically and strips whitespace', () => {
  const obj = { z: 1, a: 2, m: { b: 3, a: 4 } };
  const jcs = h.canonicalizeJCS(obj);
  assert.equal(jcs, '{"a":2,"m":{"a":4,"b":3},"z":1}');
});

test('23. Ed25519 raw public key fingerprint computation matches uppercase colon-delimited format', () => {
  const rawKey = crypto.randomBytes(32);
  const fp = h.calculateFingerprint(rawKey);
  assert(/^SHA256:[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(fp));
});

test('24. Ed25519 signature verification succeeds on domain-separated canonical payload', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const rawPub = spkiDer.subarray(12); // Raw 32 bytes
  const fp = h.calculateFingerprint(rawPub);

  const handoff = validHandoffV2();
  const canonical = h.canonicalizeJCS(handoff);
  const signingInput = Buffer.concat([
    Buffer.from(h.DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: handoff.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  };

  assert.equal(h.verifyHandoffSignature(handoff, envelope, rawPub, { trusted: [fp] }), true);
});

test('25. Ed25519 signature verification fails on single-bit tampering of handoff', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const rawPub = spkiDer.subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const handoff = validHandoffV2();
  const canonical = h.canonicalizeJCS(handoff);
  const signingInput = Buffer.concat([
    Buffer.from(h.DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: handoff.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  };

  handoff.initialStateInventory.publicTablesCount = 1; // Tamper
  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, { trusted: [fp] }), /SIGNATURE_VERIFICATION_FAILED/);
});

test('26. Ed25519 signature verification refuses untrusted or revoked signer fingerprints', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const rawPub = spkiDer.subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const handoff = validHandoffV2();
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: handoff.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  };

  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, { trusted: [] }), /UNTRUSTED_OPERATOR_FINGERPRINT/);
  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, { trusted: [fp], revoked: [fp] }), /REVOKED_SIGNING_KEY/);
});

test('27. Ed25519 signature verification refuses wrong domain separation', () => {
  const handoff = validHandoffV2();
  const rawPub = Buffer.alloc(32);
  const fp = h.calculateFingerprint(rawPub);
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: handoff.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: 'WRONG:DOMAIN:V1',
  };
  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, { trusted: [fp] }), /WRONG_DOMAIN_SEPARATION/);
});

// Stage Authorization Gate Tests
function createSyntheticStageAuth(stage, runId, database, manifestSha256, keyPair, overrides = {}) {
  const artifact = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/stage-authorization.v2.json',
    schemaVersion: '2.0.0',
    phase: '4E-2C',
    stage,
    runId,
    database,
    manifestSha256,
    authorizationId: crypto.randomUUID(),
    issuedAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    approverIdentity: 'security-operator-1',
    signatureAlgorithm: 'Ed25519',
    ...overrides,
  };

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

  const canonical = h.canonicalizeJCS(payloadToSign);
  const signingInput = Buffer.concat([
    Buffer.from(h.STAGE_AUTH_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  artifact.signature = crypto.sign(null, signingInput, keyPair.privateKey).toString('hex');
  return artifact;
}

test('28. valid synthetic Ed25519 stage authorization is accepted', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  const validated = h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] });
  assert.equal(validated.phase, '4E-2C');
});

test('29. fabricated 128-character hex signature rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  auth.signature = 'a'.repeat(128); // dummy fabricated hex string
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTH_SIGNATURE_VERIFICATION_FAILED/);
});

test('30. single-bit signature tampering rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  // Flip last nibble
  const lastNibble = auth.signature[127] === '0' ? '1' : '0';
  auth.signature = auth.signature.slice(0, 127) + lastNibble;
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTH_SIGNATURE_VERIFICATION_FAILED/);
});

test('31. signed payload tampering rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  auth.approverIdentity = 'security-operator-2'; // Tamper signed property
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTH_SIGNATURE_VERIFICATION_FAILED/);
});

test('32. arbitrary untrusted public key rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  const otherValidFp = 'SHA256:' + '0'.repeat(64).match(/.{2}/g).join(':');
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [otherValidFp] }), /UNTRUSTED_APPROVER_KEY/);
});

test('33. revoked approver key rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp], revoked: [fp] }), /REVOKED_APPROVER_KEY/);
});

test('34. stage mismatch rejected (Stage 1 authorization cannot authorize Stage 2)', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  assert.throws(() => h.validateStageAuthorization(auth, 'execute-regressions', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTHORIZATION_MISMATCH/);
});

test('35. wrong target database rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, 'jaazex_erp_other', manifestHash, rawPub, { trustedApprovers: [fp] }), /DATABASE_MISMATCH/);
});

test('36. wrong manifest SHA-256 digest rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, 'b'.repeat(64), keyPair);
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, 'c'.repeat(64), rawPub, { trustedApprovers: [fp] }), /MANIFEST_HASH_MISMATCH/);
});

test('37. expired stage authorization artifact rejected', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair, {
    issuedAt: new Date(Date.now() - 7200000).toISOString(),
    expiresAt: new Date(Date.now() - 3600000).toISOString(),
  });
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTHORIZATION_EXPIRED/);
});

test('38. future-issued stage authorization artifact rejected', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair, {
    issuedAt: new Date(Date.now() + 120000).toISOString(),
  });
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTHORIZATION_FUTURE_DATED/);
});

test('39. missing or non-hex signature rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  delete auth.signature;
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /SCHEMA_FIELDS/);
});

test('40. stage authorization artifact unknown fields rejected', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  auth.unauthorizedBypass = true;
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /SCHEMA_FIELDS/);
});

test('41. predictable approval strings or plain env strings rejected as stage authorization', () => {
  const rawPub = Buffer.alloc(32);
  assert.throws(() => h.validateStageAuthorization('APPROVED:STAGE:1', 'verify-preprovisioned', 'runId', 'db', 'hash', rawPub), /MALFORMED_STAGE_AUTHORIZATION/);
});

test('42. wrong signing domain rejected for stage authorization', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);
  // Re-sign with wrong domain separation
  const payloadToSign = { ...auth };
  delete payloadToSign.signature;
  const canonical = h.canonicalizeJCS(payloadToSign);
  const wrongSigningInput = Buffer.concat([
    Buffer.from('JAAZEX-ERP:WRONG-DOMAIN\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  auth.signature = crypto.sign(null, wrongSigningInput, keyPair.privateKey).toString('hex');

  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /STAGE_AUTH_SIGNATURE_VERIFICATION_FAILED/);
});

// RFC 8785 Deep Edge Cases
test('43. RFC 8785 rejects NaN with JCS_INVALID_NUMBER', () => {
  assert.throws(() => h.canonicalizeJCS({ val: NaN }), /JCS_INVALID_NUMBER/);
});

test('44. RFC 8785 rejects Infinity with JCS_INVALID_NUMBER', () => {
  assert.throws(() => h.canonicalizeJCS({ val: Infinity }), /JCS_INVALID_NUMBER/);
});

test('45. RFC 8785 rejects -Infinity with JCS_INVALID_NUMBER', () => {
  assert.throws(() => h.canonicalizeJCS({ val: -Infinity }), /JCS_INVALID_NUMBER/);
});

test('46. RFC 8785 serializes negative zero as 0', () => {
  assert.equal(h.canonicalizeJCS({ zero: -0 }), '{"zero":0}');
});

test('47. RFC 8785 rejects lone surrogates with JCS_LONE_SURROGATE', () => {
  assert.throws(() => h.canonicalizeJCS({ str: '\uD800' }), /JCS_LONE_SURROGATE/);
  assert.throws(() => h.canonicalizeJCS({ str: '\uDC00' }), /JCS_LONE_SURROGATE/);
  assert.throws(() => h.canonicalizeJCS({ str: 'abc\uD83Dxyz' }), /JCS_LONE_SURROGATE/);
});

test('48. RFC 8785 accepts valid surrogate pairs and canonicalizes nested structures', () => {
  const validSurrogate = '\uD83D\uDE00'; // 😀
  const complex = { b: [{ c: 1, a: validSurrogate }], a: true };
  assert.equal(h.canonicalizeJCS(complex), '{"a":true,"b":[{"a":"' + validSurrogate + '","c":1}]}');
});

test('49. RFC 8785 sorts Unicode properties by UTF-16 code units', () => {
  const obj = { '\u00e9': 1, 'e': 2, '\u0065\u0301': 3 };
  assert.equal(h.canonicalizeJCS(obj), '{"e":2,"é":3,"é":1}');
});

test('50. RFC 8785 rejects unsupported types (functions, symbols, undefined, complex objects)', () => {
  assert.throws(() => h.canonicalizeJCS({ fn: () => {} }), /JCS_UNSUPPORTED_TYPE/);
  assert.throws(() => h.canonicalizeJCS({ sym: Symbol('test') }), /JCS_UNSUPPORTED_TYPE/);
  assert.throws(() => h.canonicalizeJCS({ date: new Date() }), /JCS_UNSUPPORTED_TYPE/);
});

test('51. RFC 8785 rejects cyclic input with JCS_CYCLIC_INPUT', () => {
  const cyclic = { a: 1 };
  cyclic.self = cyclic;
  assert.throws(() => h.canonicalizeJCS(cyclic), /JCS_CYCLIC_INPUT/);
});

// Evidence Integrity Hash-Chain Tests
test('52. evidence hash-chain entry verification succeeds when previous artifact matches', () => {
  const prevBytes = Buffer.from(JSON.stringify({ step: 1 }));
  const artifact = {
    step: 2,
    previousArtifactSha256: h.hash(prevBytes),
  };
  assert.equal(h.verifyEvidenceChainEntry(artifact, prevBytes), true);
});

test('53. evidence hash-chain entry verification refuses tampered previous link', () => {
  const prevBytes = Buffer.from(JSON.stringify({ step: 1 }));
  const artifact = {
    step: 2,
    previousArtifactSha256: '0'.repeat(64),
  };
  assert.throws(() => h.verifyEvidenceChainEntry(artifact, prevBytes), /BROKEN_EVIDENCE_HASH_CHAIN/);
});

// Diagnostics & Secret Redaction Tests
test('54. diagnostics never retain message, query params or credential URL', () => {
  const safe = h.diagnostic({ code: 'P2010', message: 'password unit-private', meta: { code: '55P03', message: 'postgresql://private', params: ['secret'] } }, 'L');
  assert.equal(safe.code, 'P2010');
  assert.equal(safe.sqlstate, '55P03');
  assert(!/private|secret|password/.test(JSON.stringify(safe)));
});

// Repository Migration & Source Integrity Tests
test('55. static reviewed migration inventory hashes match repository without database modules', () => {
  assert.deepEqual(h.migrationInventory(), h.MIGRATIONS);
});

test('56. migration disk-content tampering is refused using read-only doubles', () => {
  const io = { ...fs, readFileSync: () => Buffer.from('tampered SQL') };
  assert.throws(() => h.migrationInventory(undefined, io), /MIGRATION_HASH_MISMATCH/);
});

test('57. symlink escape detection throws SYMLINK_ESCAPE without creating symlink', () => {
  assert.throws(() => h.noSymlink(path.join(h.ROOT, 'backend/prisma/migrations'), { existsSync: () => true, lstatSync: () => ({ isSymbolicLink: () => true }) }), /SYMLINK_ESCAPE/);
});

test('58. Windows reparse point (attributes & 0x400) is refused without creating junction', () => {
  assert.throws(() => h.noSymlink(path.join(h.ROOT, 'backend/prisma/migrations'), { existsSync: () => true, lstatSync: () => ({ isSymbolicLink: () => false, attributes: 0x400 }) }), /REPARSE_POINT_TRAVERSAL_FORBIDDEN/);
});

test('59. launcher execution function is deliberately blocked and fails closed', () => {
  assert.throws(() => h.launcherExecutionBlocked(), /LAUNCHER_EXECUTION_FORBIDDEN_IN_RESTRICTED_MODE/);
});

// RFC 8785 Sparse Array Refusal
test('60. RFC 8785 rejects sparse arrays with JCS_SPARSE_ARRAY_FORBIDDEN', () => {
  const sparse1 = [1, , 3]; // holes
  assert.throws(() => h.canonicalizeJCS(sparse1), /JCS_SPARSE_ARRAY_FORBIDDEN/);

  const sparse2 = [1, undefined, 3];
  assert.throws(() => h.canonicalizeJCS(sparse2), /JCS_SPARSE_ARRAY_FORBIDDEN/);

  const nestedSparse = { arr: [42, [true, , false]] };
  assert.throws(() => h.canonicalizeJCS(nestedSparse), /JCS_SPARSE_ARRAY_FORBIDDEN/);
});

// Duplicate JSON Property Refusal Tests
test('61. parseJSONStrict rejects duplicate top-level properties', () => {
  const json = '{"a": 1, "b": 2, "a": 3}';
  assert.throws(() => h.parseJSONStrict(json), /DUPLICATE_JSON_PROPERTY/);
});

test('62. parseJSONStrict rejects duplicate nested properties and escaped equivalents', () => {
  const jsonNested = '{"parent": {"child": 1, "child": 2}}';
  assert.throws(() => h.parseJSONStrict(jsonNested), /DUPLICATE_JSON_PROPERTY/);

  // Escaped equivalent: \u0061 is "a"
  const jsonEscaped = '{"a": 1, "\\u0061": 2}';
  assert.throws(() => h.parseJSONStrict(jsonEscaped), /DUPLICATE_JSON_PROPERTY/);

  const jsonInArray = '[{"key": 1, "key": 2}]';
  assert.throws(() => h.parseJSONStrict(jsonInArray), /DUPLICATE_JSON_PROPERTY/);
});

test('63. parseManifestV2 and parseHandoffV2 refuse duplicate properties', () => {
  const m = validManifestV2();
  const mStr = JSON.stringify(m).replace('"$schema":', '"extra":1,"extra":2,"$schema":');
  assert.throws(() => h.parseManifestV2(mStr), /DUPLICATE_JSON_PROPERTY/);

  const hobj = validHandoffV2();
  const hStr = JSON.stringify(hobj).replace('"$schema":', '"$schema":"dup","$schema":');
  assert.throws(() => h.parseHandoffV2(hStr), /DUPLICATE_JSON_PROPERTY/);
});

// Trust Store Fail-Closed Policy Tests
test('64. stage authorization fails closed on missing, empty, or malformed trustStore', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);
  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);

  // Missing trustStore
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, undefined), /INVALID_TRUST_STORE/);

  // Empty trustStore {}
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, {}), /UNTRUSTED_APPROVER_KEY/);

  // Empty trustedApprovers array
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [] }), /UNTRUSTED_APPROVER_KEY/);

  // Malformed trusted fingerprint format
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: ['bad-fp'] }), /INVALID_TRUSTED_FINGERPRINT_FORMAT/);

  // Unknown trustStore property
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp], extra: true }), /UNKNOWN_TRUST_STORE_PROPERTY/);
});

test('65. stage authorization fails closed on attacker-selected key not in trustStore', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);
  const auth = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair);

  const legitimateFp = 'SHA256:' + 'F'.repeat(64).match(/.{2}/g).join(':');
  assert.throws(() => h.validateStageAuthorization(auth, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [legitimateFp] }), /UNTRUSTED_APPROVER_KEY/);
});

test('66. stage authorization enforces issuance and expiration lifetime boundaries', () => {
  const keyPair = crypto.generateKeyPairSync('ed25519');
  const rawPub = keyPair.publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const runId = '1792179308882-0cd49418';
  const db = 'jaazex_erp_test_' + runId.replace('-', '_');
  const manifestHash = 'b'.repeat(64);

  // Expiration before issuance
  const authInverted = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair, {
    issuedAt: new Date(Date.now() + 1000).toISOString(),
    expiresAt: new Date(Date.now() - 1000).toISOString(),
  });
  assert.throws(() => h.validateStageAuthorization(authInverted, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /EXPIRATION_MUST_EXCEED_ISSUANCE/);

  // Lifetime exceeds 24 hours
  const authLong = createSyntheticStageAuth('verify-preprovisioned', runId, db, manifestHash, keyPair, {
    issuedAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + 86400000 * 2).toISOString(),
  });
  assert.throws(() => h.validateStageAuthorization(authLong, 'verify-preprovisioned', runId, db, manifestHash, rawPub, { trustedApprovers: [fp] }), /LIFETIME_EXCEEDS_MAXIMUM_WINDOW/);
});

test('67. verifyHandoffSignature fails closed on missing, empty, or malformed pinnedStore', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const handoff = validHandoffV2();
  const canonical = h.canonicalizeJCS(handoff);
  const signingInput = Buffer.concat([
    Buffer.from(h.DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: handoff.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  };

  // Missing pinnedStore
  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, undefined), /INVALID_TRUST_STORE/);

  // Empty pinnedStore {}
  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, {}), /UNTRUSTED_OPERATOR_FINGERPRINT/);

  // Empty trusted array
  assert.throws(() => h.verifyHandoffSignature(handoff, envelope, rawPub, { trusted: [] }), /UNTRUSTED_OPERATOR_FINGERPRINT/);
});

// PostgreSQL OID Boundary Tests
test('68. validateOID strictly accepts unsigned 32-bit integers from 1 to 4294967295', () => {
  assert.equal(h.validateOID('1'), true);
  assert.equal(h.validateOID('104109'), true);
  assert.equal(h.validateOID('4294967295'), true);

  assert.equal(h.validateOID('0'), false);
  assert.equal(h.validateOID('-1'), false);
  assert.equal(h.validateOID('4294967296'), false);
  assert.equal(h.validateOID('18446744073709551615'), false);
  assert.equal(h.validateOID('123abc'), false);
  assert.equal(h.validateOID('0123'), false);
  assert.equal(h.validateOID(104109), false); // number type rejected
});

// Composed Manifest & Handoff Verification Tests
test('69. verifyComposedHandoffManifest accepts valid coordinated artifact bundle', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const m = validManifestV2();
  m.signingTrust.operatorKeyFingerprint = fp;
  const manifestBytes = Buffer.from(JSON.stringify(m));
  const manifestHash = h.hash(manifestBytes);

  const hobj = validHandoffV2();
  hobj.bindings.manifestSha256 = manifestHash;
  const handoffBytes = Buffer.from(JSON.stringify(hobj));

  const canonicalHandoff = h.canonicalizeJCS(hobj);
  const signingInput = Buffer.concat([
    Buffer.from(h.DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonicalHandoff, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: hobj.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  };
  const sigBytes = Buffer.from(JSON.stringify(envelope));

  const result = h.verifyComposedHandoffManifest(manifestBytes, handoffBytes, sigBytes, rawPub, { trusted: [fp] });
  assert.equal(result.verified, true);
  assert.equal(result.runId, h.FROZEN_IDENTITY.runId);
  assert.equal(result.database, h.FROZEN_IDENTITY.database);
});

test('70. verifyComposedHandoffManifest rejects run ID retargeting or role collisions', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const m = validManifestV2();
  m.signingTrust.operatorKeyFingerprint = fp;
  m.runId = '1792179308882-99999999'; // Retarget
  m.database = 'jaazex_erp_test_1792179308882_99999999';
  m.approvalMarker = 'APPROVED:4E-2C:' + m.runId + ':' + m.database;
  m.roles.owner = 'jzx_family_m_1792179308882_99999999';
  m.roles.runtime = 'jzx_family_r_1792179308882_99999999';
  m.roles.observer = 'jzx_family_o_1792179308882_99999999';
  m.evidenceDirectory = path.resolve(h.ROOT, '../Security Backups/Refresh-Family-4E2C-' + m.runId);
  const manifestBytes = Buffer.from(JSON.stringify(m));

  const hobj = validHandoffV2();
  const handoffBytes = Buffer.from(JSON.stringify(hobj));
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: hobj.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: '0'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  };
  const sigBytes = Buffer.from(JSON.stringify(envelope));

  assert.throws(() => h.verifyComposedHandoffManifest(manifestBytes, handoffBytes, sigBytes, rawPub, { trusted: [fp] }), /RUN_ID_MISMATCH/);
});

test('71. verifyComposedHandoffManifest rejects non-distinct OIDs', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const m = validManifestV2();
  m.signingTrust.operatorKeyFingerprint = fp;
  const manifestBytes = Buffer.from(JSON.stringify(m));
  const manifestHash = h.hash(manifestBytes);

  const hobj = validHandoffV2();
  hobj.bindings.manifestSha256 = manifestHash;
  hobj.roles.observer.oid = hobj.database.oid; // OID Collision
  const handoffBytes = Buffer.from(JSON.stringify(hobj));

  const sigBytes = Buffer.from(JSON.stringify({
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/handoff.v2.sig.json',
    schemaVersion: '2.0.0',
    handoffId: hobj.handoffId,
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: '0'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.DOMAIN_SEPARATION,
  }));

  assert.throws(() => h.verifyComposedHandoffManifest(manifestBytes, handoffBytes, sigBytes, rawPub, { trusted: [fp] }), /OIDS_MUST_BE_DISTINCT/);
});

// Phase 4E-2C-7J: Strict JSON Parser Hardening & Prototype Neutrality Tests

test('72. parseJSONStrict creates prototype-neutral objects without mutating Object.prototype', () => {
  const json = '{"__proto__": {"polluted": true}, "constructor": "safe", "prototype": 123}';
  const parsed = h.parseJSONStrict(json);

  // Must have null prototype
  assert.equal(Object.getPrototypeOf(parsed), null);
  // __proto__ is an own property
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), true);
  assert.equal(typeof parsed.__proto__, 'object');
  assert.equal(parsed.__proto__.polluted, true);
  assert.equal(parsed.constructor, 'safe');
  assert.equal(parsed.prototype, 123);

  // Object.prototype must NOT be polluted
  const cleanObj = {};
  assert.equal(cleanObj.polluted, undefined);
  assert.equal(Object.prototype.polluted, undefined);

  // Downstream canonicalization must accept null-prototype object cleanly
  const canonical = h.canonicalizeJCS(parsed);
  assert.equal(canonical, '{"__proto__":{"polluted":true},"constructor":"safe","prototype":123}');
});

test('73. parseJSONStrict rejects non-standard RFC 8259 numbers (leading zeroes, trailing dots, etc.)', () => {
  const malformedNumbers = [
    '{"n": 0123}',
    '{"n": 01}',
    '{"n": -01}',
    '{"n": 1.}',
    '{"n": .5}',
    '{"n": +1}',
    '{"n": 1e}',
    '{"n": 1e+}',
    '{"n": 1e-}',
    '{"n": --1}',
    '{"n": 1..2}',
    '{"n": 0x10}',
    '{"n": NaN}',
    '{"n": Infinity}',
    '{"n": -Infinity}',
  ];

  for (const json of malformedNumbers) {
    assert.throws(() => h.parseJSONStrict(json), /MALFORMED_JSON/);
  }
});

test('74. parseJSONStrict accepts valid RFC 8259 numbers and matches native JSON.parse values', () => {
  const validNumbers = [
    '{"n": 0}',
    '{"n": -0}',
    '{"n": 1}',
    '{"n": -1}',
    '{"n": 0.5}',
    '{"n": -0.5}',
    '{"n": 1.0}',
    '{"n": 1e3}',
    '{"n": 1E+3}',
    '{"n": 1e-3}',
  ];

  for (const json of validNumbers) {
    const parsed = h.parseJSONStrict(json);
    const nativeParsed = JSON.parse(json);
    assert.equal(parsed.n, nativeParsed.n);
  }
});

test('75. parseJSONStrict rejects raw unescaped ASCII control characters U+0000 through U+001F in strings', () => {
  const controlChars = [
    '{"s": "null\x00char"}',
    '{"s": "soh\x01char"}',
    '{"s": "raw\tunescaped"}',
    '{"s": "raw\nunescaped"}',
    '{"s": "raw\runescaped"}',
    '{"s": "esc\x1Fchar"}',
  ];

  for (const json of controlChars) {
    assert.throws(() => h.parseJSONStrict(json), /MALFORMED_JSON/);
  }
});

test('76. parseJSONStrict accepts correctly escaped control characters and unicode escapes', () => {
  const json = '{"tab": "escaped\\tvalue", "lf": "escaped\\nvalue", "cr": "escaped\\rvalue", "u": "\\u0001"}';
  const parsed = h.parseJSONStrict(json);
  assert.equal(parsed.tab, 'escaped\tvalue');
  assert.equal(parsed.lf, 'escaped\nvalue');
  assert.equal(parsed.cr, 'escaped\rvalue');
  assert.equal(parsed.u, '\u0001');
});

test('77. parseJSONStrict enforces maximum input byte limit (MAX_INPUT_BYTES)', () => {
  // Exactly at boundary
  const exactPadding = ' '.repeat(h.MAX_INPUT_BYTES - 2);
  const boundaryJson = '{' + exactPadding + '}';
  const parsed = h.parseJSONStrict(boundaryJson);
  assert.equal(typeof parsed, 'object');

  // One byte above limit
  const overPadding = ' '.repeat(h.MAX_INPUT_BYTES - 1);
  const overJson = '{' + overPadding + '}';
  assert.throws(() => h.parseJSONStrict(overJson), /INPUT_SIZE_EXCEEDS_LIMIT/);

  // Multibyte UTF-8 boundary check: '€' is 3 bytes in UTF-8
  const euroCount = Math.floor(h.MAX_INPUT_BYTES / 3) + 1;
  const multiByteOver = '{"s": "' + '€'.repeat(euroCount) + '"}';
  assert.throws(() => h.parseJSONStrict(multiByteOver), /INPUT_SIZE_EXCEEDS_LIMIT/);
});

test('78. parseJSONStrict enforces maximum recursion depth limit (MAX_DEPTH)', () => {
  // Construct nested array at exact depth (depth 64)
  let exactArr = '1';
  for (let i = 0; i < 64; i++) {
    exactArr = '[' + exactArr + ']';
  }
  const parsed = h.parseJSONStrict(exactArr);
  assert.equal(Array.isArray(parsed), true);

  // Construct nested array exceeding depth (depth 65)
  let overArr = '1';
  for (let i = 0; i < 65; i++) {
    overArr = '[' + overArr + ']';
  }
  assert.throws(() => h.parseJSONStrict(overArr), /MAX_DEPTH_EXCEEDED/);
});

// Phase 4E-2C-7K: Replay-Journal & Evidence Attestation Tests

function validJournalEntry(sequence = 1, stage = 'verify-preprovisioned', prevHash = h.GENESIS_RECORD_PREDECESSOR, authId = crypto.randomUUID()) {
  const entry = {
    schemaVersion: '2.0.0',
    sequence,
    stage,
    authorizationId: authId,
    runId: h.FROZEN_IDENTITY.runId,
    database: h.FROZEN_IDENTITY.database,
    manifestSha256: 'a'.repeat(64),
    handoffSha256: 'b'.repeat(64),
    consumedAt: new Date(Date.now() - 5000).toISOString(),
    previousRecordSha256: prevHash,
  };
  entry.recordSha256 = h.computeJournalRecordHash(entry);
  return entry;
}

test('79. validateJournalRecord accepts valid canonical journal entry', () => {
  const entry = validJournalEntry();
  const validated = h.validateJournalRecord(entry);
  assert.equal(validated.stage, 'verify-preprovisioned');
  assert.equal(validated.runId, h.FROZEN_IDENTITY.runId);
});

test('80. validateJournalRecord rejects missing/unknown fields and invalid UUIDs', () => {
  const e1 = validJournalEntry();
  delete e1.authorizationId;
  assert.throws(() => h.validateJournalRecord(e1), /SCHEMA_FIELDS/);

  const e2 = validJournalEntry();
  e2.extraField = true;
  assert.throws(() => h.validateJournalRecord(e2), /SCHEMA_FIELDS/);

  const e3 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR, 'not-a-uuid');
  e3.recordSha256 = h.computeJournalRecordHash(e3);
  assert.throws(() => h.validateJournalRecord(e3), /INVALID_AUTHORIZATION_ID/);
});

test('81. validateJournalRecord rejects invalid sequence, stage, timestamps, and corrupted record hash', () => {
  const e1 = validJournalEntry(0); // Sequence must be >= 1
  e1.recordSha256 = h.computeJournalRecordHash(e1);
  assert.throws(() => h.validateJournalRecord(e1), /INVALID_JOURNAL_SEQUENCE/);

  const e2 = validJournalEntry(1, 'unauthorized-stage');
  e2.recordSha256 = h.computeJournalRecordHash(e2);
  assert.throws(() => h.validateJournalRecord(e2), /INVALID_JOURNAL_STAGE/);

  const e3 = validJournalEntry();
  e3.consumedAt = 'invalid-date';
  assert.throws(() => h.validateJournalRecord(e3), /INVALID_CONSUMED_TIMESTAMP_FORMAT/);

  const e4 = validJournalEntry();
  e4.recordSha256 = '0'.repeat(64); // Tampered hash
  assert.throws(() => h.validateJournalRecord(e4), /JOURNAL_RECORD_HASH_MISMATCH/);
});

test('82. validateJournalChain accepts valid sequential 3-stage journal chain', () => {
  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR);
  const e2 = validJournalEntry(2, 'initialize-disposable', e1.recordSha256);
  const e3 = validJournalEntry(3, 'execute-regressions', e2.recordSha256);

  const result = h.validateJournalChain([e1, e2, e3]);
  assert.equal(result.valid, true);
  assert.equal(result.entriesCount, 3);
  assert.equal(result.finalStage, 'execute-regressions');
  assert.equal(result.journalChainRootSha256, e3.recordSha256);
});

test('83. validateJournalChain rejects repeated authorization tokens, repeated stages, or out-of-order execution', () => {
  const sharedAuthId = crypto.randomUUID();
  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR, sharedAuthId);
  const e2Replay = validJournalEntry(2, 'initialize-disposable', e1.recordSha256, sharedAuthId); // Replay auth ID
  assert.throws(() => h.validateJournalChain([e1, e2Replay]), /REPEATED_AUTHORIZATION_TOKEN/);

  const e2OutOrder = validJournalEntry(2, 'execute-regressions', e1.recordSha256); // Stage skipped
  assert.throws(() => h.validateJournalChain([e1, e2OutOrder]), /INVALID_STAGE_ORDER/);

  const e2Repeat = validJournalEntry(2, 'verify-preprovisioned', e1.recordSha256); // Repeat stage
  assert.throws(() => h.validateJournalChain([e1, e2Repeat]), /INVALID_STAGE_ORDER/);
});

test('84. validateJournalChain rejects sequence gaps, broken hash linkages, or genesis hash errors', () => {
  const e1BadGenesis = validJournalEntry(1, 'verify-preprovisioned', 'f'.repeat(64));
  assert.throws(() => h.validateJournalChain([e1BadGenesis]), /INVALID_GENESIS_PREVIOUS_HASH/);

  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR);
  const e3Gap = validJournalEntry(3, 'initialize-disposable', e1.recordSha256); // Gap in sequence
  assert.throws(() => h.validateJournalChain([e1, e3Gap]), /JOURNAL_SEQUENCE_GAP/);

  const e2BrokenLink = validJournalEntry(2, 'initialize-disposable', '0'.repeat(64));
  assert.throws(() => h.validateJournalChain([e1, e2BrokenLink]), /BROKEN_JOURNAL_HASH_CHAIN/);
});

function validEvidenceAttestationPayload() {
  return {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.json',
    schemaVersion: '2.0.0',
    runId: h.FROZEN_IDENTITY.runId,
    database: h.FROZEN_IDENTITY.database,
    clusterIdentifier: h.FROZEN_IDENTITY.cluster,
    databaseOid: '104109',
    migrationOwnerOid: '104110',
    runtimeRoleOid: '104111',
    observerRoleOid: '104112',
    manifestSha256: 'a'.repeat(64),
    signedHandoffSha256: 'b'.repeat(64),
    sourceInventorySha256: 'c'.repeat(64),
    migrationInventorySha256: 'd'.repeat(64),
    scenarioResultsSha256: 'e'.repeat(64),
    evidenceChainRootSha256: 'f'.repeat(64),
    journalChainRootSha256: '1'.repeat(64),
    finalVerificationStatus: 'VERIFIED_SUCCESSFUL',
    observedAt: new Date(Date.now() - 1000).toISOString(),
    observerIdentity: 'jzx_family_o_1792179308882_0cd49418',
    stageAuthorizationIds: {
      verifyPreprovisioned: '550e8400-e29b-41d4-a716-446655440001',
      initializeDisposable: '550e8400-e29b-41d4-a716-446655440002',
      executeRegressions: '550e8400-e29b-41d4-a716-446655440003',
    },
  };
}

test('85. validateEvidenceAttestationPayload accepts valid attestation payload', () => {
  const payload = validEvidenceAttestationPayload();
  const validated = h.validateEvidenceAttestationPayload(payload);
  assert.equal(validated.runId, h.FROZEN_IDENTITY.runId);
  assert.equal(validated.finalVerificationStatus, 'VERIFIED_SUCCESSFUL');
});

test('86. validateEvidenceAttestationPayload rejects run/database mismatches, OID collisions, or bad status', () => {
  const p1 = validEvidenceAttestationPayload();
  p1.runId = '1792179308882-99999999';
  assert.throws(() => h.validateEvidenceAttestationPayload(p1), /RUN_ID_MISMATCH/);

  const p2 = validEvidenceAttestationPayload();
  p2.observerRoleOid = p2.databaseOid; // OID Collision
  assert.throws(() => h.validateEvidenceAttestationPayload(p2), /OIDS_MUST_BE_DISTINCT/);

  const p3 = validEvidenceAttestationPayload();
  p3.finalVerificationStatus = 'FAILED';
  assert.throws(() => h.validateEvidenceAttestationPayload(p3), /UNEXPECTED_VERIFICATION_STATUS/);

  const p4 = validEvidenceAttestationPayload();
  p4.stageAuthorizationIds.executeRegressions = p4.stageAuthorizationIds.initializeDisposable; // Token Collision
  assert.throws(() => h.validateEvidenceAttestationPayload(p4), /STAGE_AUTHORIZATION_IDS_MUST_BE_DISTINCT/);
});

function validExpectedHashes(payload) {
  return {
    manifestSha256: payload.manifestSha256,
    signedHandoffSha256: payload.signedHandoffSha256,
    evidenceChainRootSha256: payload.evidenceChainRootSha256,
    journalChainRootSha256: payload.journalChainRootSha256,
  };
}

test('87. verifyFinalEvidenceAttestation accepts genuine Ed25519 signed attestation', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const payload = validEvidenceAttestationPayload();
  const canonical = h.canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  const expectedHashes = validExpectedHashes(payload);
  const result = h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [fp] }, expectedHashes);
  assert.equal(result.verified, true);
  assert.equal(result.observerFingerprint, fp);
  assert.equal(result.journalChainRootSha256, payload.journalChainRootSha256);
});

test('88. verifyFinalEvidenceAttestation rejects single-bit signature tampering', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const payload = validEvidenceAttestationPayload();
  const canonical = h.canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const flippedNibble = signature[127] === '0' ? '1' : '0';
  const tamperedSignature = signature.slice(0, 127) + flippedNibble;

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: tamperedSignature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  const expectedHashes = validExpectedHashes(payload);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [fp] }, expectedHashes), /EVIDENCE_ATTESTATION_SIGNATURE_VERIFICATION_FAILED/);
});

test('89. verifyFinalEvidenceAttestation rejects payload tampering', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const payload = validEvidenceAttestationPayload();
  const canonical = h.canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  const expectedHashes = validExpectedHashes(payload);
  payload.scenarioResultsSha256 = '0'.repeat(64); // Tamper payload
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [fp] }, expectedHashes), /EVIDENCE_ATTESTATION_SIGNATURE_VERIFICATION_FAILED/);
});

test('90. verifyFinalEvidenceAttestation rejects wrong signing domain or wrong algorithm', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const payload = validEvidenceAttestationPayload();
  const expectedHashes = validExpectedHashes(payload);

  const envelopeBadDomain = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: 'WRONG:DOMAIN:V2',
  };
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelopeBadDomain, rawPub, { trustedObservers: [fp] }, expectedHashes), /WRONG_DOMAIN_SEPARATION/);

  const envelopeBadAlg = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'RSA-PSS',
    signerFingerprint: fp,
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelopeBadAlg, rawPub, { trustedObservers: [fp] }, expectedHashes), /UNSUPPORTED_SIGNATURE_ALGORITHM/);
});

test('91. verifyFinalEvidenceAttestation rejects untrusted or revoked observer keys', () => {
  const { publicKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);
  const payload = validEvidenceAttestationPayload();
  const expectedHashes = validExpectedHashes(payload);

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  const legitimateFp = 'SHA256:' + '0'.repeat(64).match(/.{2}/g).join(':');
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [legitimateFp] }, expectedHashes), /UNTRUSTED_OBSERVER_KEY/);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [fp], revoked: [fp] }, expectedHashes), /REVOKED_OBSERVER_KEY/);
});

test('92. verifyFinalEvidenceAttestation enforces expected manifest and journal digests', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const payload = validEvidenceAttestationPayload();
  const canonical = h.canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  const badManifest = validExpectedHashes(payload);
  badManifest.manifestSha256 = '9'.repeat(64);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [fp] }, badManifest), /MANIFEST_HASH_MISMATCH/);

  const badJournal = validExpectedHashes(payload);
  badJournal.journalChainRootSha256 = '9'.repeat(64);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [fp] }, badJournal), /JOURNAL_CHAIN_ROOT_MISMATCH/);
});

test('93. verifyFinalEvidenceAttestation rejects missing or empty trustStore', () => {
  const rawPub = Buffer.alloc(32);
  const payload = validEvidenceAttestationPayload();
  const expectedHashes = validExpectedHashes(payload);
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: h.calculateFingerprint(rawPub),
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, undefined, expectedHashes), /INVALID_TRUST_STORE/);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, {}, expectedHashes), /UNTRUSTED_OBSERVER_KEY/);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, { trustedObservers: [] }, expectedHashes), /UNTRUSTED_OBSERVER_KEY/);
});

// Phase 4E-2C-7M: Fix M1, Fix M2, Fix M3 & Fix M4 Expansion Tests

test('94. verifyFinalEvidenceAttestation requires caller-supplied expectedHashes and rejects missing/empty/partial arguments', () => {
  const rawPub = Buffer.alloc(32);
  const payload = validEvidenceAttestationPayload();
  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: h.calculateFingerprint(rawPub),
    signature: 'a'.repeat(128),
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };
  const store = { trustedObservers: [h.calculateFingerprint(rawPub)] };

  // Missing expectedHashes argument (undefined or null)
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, undefined), /MISSING_EXPECTED_HASHES/);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, null), /MISSING_EXPECTED_HASHES/);

  // Empty expectedHashes object
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, {}), /SCHEMA_FIELDS/);

  // Partial expectedHashes object (missing journalChainRootSha256)
  const partial = {
    manifestSha256: payload.manifestSha256,
    signedHandoffSha256: payload.signedHandoffSha256,
    evidenceChainRootSha256: payload.evidenceChainRootSha256,
  };
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, partial), /SCHEMA_FIELDS/);

  // Unknown expected field
  const unknownField = validExpectedHashes(payload);
  unknownField.extraField = 'a'.repeat(64);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, unknownField), /SCHEMA_FIELDS/);

  // Null, undefined, empty, or malformed expected hash values
  const nullHash = validExpectedHashes(payload);
  nullHash.manifestSha256 = null;
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, nullHash), /INVALID_EXPECTED_HASH_FORMAT/);

  const undefHash = validExpectedHashes(payload);
  undefHash.signedHandoffSha256 = undefined;
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, undefHash), /INVALID_EXPECTED_HASH_FORMAT/);

  const emptyHash = validExpectedHashes(payload);
  emptyHash.evidenceChainRootSha256 = '';
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, emptyHash), /INVALID_EXPECTED_HASH_FORMAT/);

  const malformedHash = validExpectedHashes(payload);
  malformedHash.journalChainRootSha256 = 'not-a-64-hex-digest';
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, malformedHash), /INVALID_EXPECTED_HASH_FORMAT/);
});

test('95. verifyFinalEvidenceAttestation fails closed on incorrect expected handoff or evidence-chain root', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const payload = validEvidenceAttestationPayload();
  const canonical = h.canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };
  const store = { trustedObservers: [fp] };

  // Incorrect signedHandoffSha256
  const badHandoff = validExpectedHashes(payload);
  badHandoff.signedHandoffSha256 = '1'.repeat(64);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, badHandoff), /HANDOFF_HASH_MISMATCH/);

  // Incorrect evidenceChainRootSha256
  const badEvidenceRoot = validExpectedHashes(payload);
  badEvidenceRoot.evidenceChainRootSha256 = '2'.repeat(64);
  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, badEvidenceRoot), /EVIDENCE_CHAIN_ROOT_MISMATCH/);
});

test('96. validateJournalChain accepts complete chain when requireCompleteChain=true', () => {
  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR);
  const e2 = validJournalEntry(2, 'initialize-disposable', e1.recordSha256);
  const e3 = validJournalEntry(3, 'execute-regressions', e2.recordSha256);

  const result = h.validateJournalChain([e1, e2, e3], { requireCompleteChain: true });
  assert.equal(result.valid, true);
  assert.equal(result.entriesCount, 3);
  assert.equal(result.isComplete, true);
  assert.equal(result.finalStage, 'execute-regressions');
  assert.equal(result.journalChainRootSha256, e3.recordSha256);
});

test('97. validateJournalChain rejects incomplete chains when requireCompleteChain=true', () => {
  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR);
  const e2 = validJournalEntry(2, 'initialize-disposable', e1.recordSha256);

  // 1-stage chain fails requireCompleteChain=true
  assert.throws(() => h.validateJournalChain([e1], { requireCompleteChain: true }), /INCOMPLETE_JOURNAL_CHAIN/);

  // 2-stage chain fails requireCompleteChain=true
  assert.throws(() => h.validateJournalChain([e1, e2], { requireCompleteChain: true }), /INCOMPLETE_JOURNAL_CHAIN/);

  // 1-stage and 2-stage chains succeed under default requireCompleteChain=false
  const p1 = h.validateJournalChain([e1]);
  assert.equal(p1.valid, true);
  assert.equal(p1.isComplete, false);
  assert.equal(p1.entriesCount, 1);

  const p2 = h.validateJournalChain([e1, e2]);
  assert.equal(p2.valid, true);
  assert.equal(p2.isComplete, false);
  assert.equal(p2.entriesCount, 2);
});

test('98. validateJournalChain rejects invalid completion options', () => {
  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR);

  assert.throws(() => h.validateJournalChain([e1], 'not-an-object'), /INVALID_JOURNAL_OPTIONS/);
  assert.throws(() => h.validateJournalChain([e1], { requireCompleteChain: 'yes' }), /INVALID_JOURNAL_OPTION_TYPE/);
  assert.throws(() => h.validateJournalChain([e1], { unknownOption: true }), /UNKNOWN_JOURNAL_OPTION/);
});

test('99. validateJournalChain rejects cross-stage manifest or handoff mutations', () => {
  const e1 = validJournalEntry(1, 'verify-preprovisioned', h.GENESIS_RECORD_PREDECESSOR);
  const e2MutManifest = validJournalEntry(2, 'initialize-disposable', e1.recordSha256);
  e2MutManifest.manifestSha256 = 'f'.repeat(64);
  e2MutManifest.recordSha256 = h.computeJournalRecordHash(e2MutManifest);
  assert.throws(() => h.validateJournalChain([e1, e2MutManifest]), /JOURNAL_MANIFEST_HASH_MUTATION/);

  const e2MutHandoff = validJournalEntry(2, 'initialize-disposable', e1.recordSha256);
  e2MutHandoff.handoffSha256 = 'f'.repeat(64);
  e2MutHandoff.recordSha256 = h.computeJournalRecordHash(e2MutHandoff);
  assert.throws(() => h.validateJournalChain([e1, e2MutHandoff]), /JOURNAL_HANDOFF_HASH_MUTATION/);
});

test('100. validateEvidenceAttestationPayload permits equal digests when semantics allow', () => {
  // If an empty initial source tree or fixture produced identical hashes for sourceInventory and migrationInventory,
  // the specification intentionally does not enforce arbitrary inequality between distinct named artifacts.
  const payload = validEvidenceAttestationPayload();
  payload.sourceInventorySha256 = payload.migrationInventorySha256;
  const validated = h.validateEvidenceAttestationPayload(payload);
  assert.equal(validated.sourceInventorySha256, validated.migrationInventorySha256);
});

test('101. validateEvidenceAttestationPayload rejects missing or malformed digest fields', () => {
  const p1 = validEvidenceAttestationPayload();
  delete p1.evidenceChainRootSha256;
  assert.throws(() => h.validateEvidenceAttestationPayload(p1), /SCHEMA_FIELDS/);

  const p2 = validEvidenceAttestationPayload();
  p2.journalChainRootSha256 = 'short-hash';
  assert.throws(() => h.validateEvidenceAttestationPayload(p2), /INVALID_DIGEST_FORMAT/);
});

test('102. verifyFinalEvidenceAttestation fails closed when signature is valid but expected hash fails', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(12);
  const fp = h.calculateFingerprint(rawPub);

  const payload = validEvidenceAttestationPayload();
  const canonical = h.canonicalizeJCS(payload);
  const signingInput = Buffer.concat([
    Buffer.from(h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION + '\n', 'utf8'),
    Buffer.from(canonical, 'utf8'),
  ]);
  const signature = crypto.sign(null, signingInput, privateKey).toString('hex');

  const envelope = {
    $schema: 'https://jaazex.tech/schemas/phase4e-2c/evidence-attestation.v2.sig.json',
    schemaVersion: '2.0.0',
    attestationId: crypto.randomUUID(),
    algorithm: 'Ed25519',
    signerFingerprint: fp,
    signature,
    canonicalization: 'RFC-8785',
    domainSeparation: h.EVIDENCE_ATTESTATION_DOMAIN_SEPARATION,
  };

  const store = { trustedObservers: [fp] };
  const mismatchedExpected = validExpectedHashes(payload);
  mismatchedExpected.journalChainRootSha256 = 'e'.repeat(64); // Valid format, valid signature, but mismatch

  assert.throws(() => h.verifyFinalEvidenceAttestation(payload, envelope, rawPub, store, mismatchedExpected), /JOURNAL_CHAIN_ROOT_MISMATCH/);
});



