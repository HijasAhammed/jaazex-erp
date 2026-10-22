/**
 * Phase 4E-2B Approach A1 — Offline Verification Orchestrator (v2 — Hardened)
 *
 * STRICT SAFETY BOUNDARY:
 * - Pure orchestrator accepting in-memory synthetic fixtures only.
 * - Delegates validation strictly to refresh-family-a1-policy and refresh-family-a1-state-machine.
 * - Never executes shell commands, never starts PostgreSQL, never accesses DB or network.
 * - Fails closed on any policy violation, missing evidence, or state mismatch.
 *
 * IDENTITY SCOPE CLARIFICATION:
 * ============================================================
 * verifyTwoStageIdentity() performs OFFLINE_CONSISTENCY_CHECK only.
 *
 * It verifies that:
 *   (a) the caller-supplied Stage P0 identifier passes policy validation,
 *   (b) the caller-supplied Stage P1 identifier matches Stage P0 exactly, and
 *   (c) the reported port equals the approved test port.
 *
 * It does NOT perform AUTHENTICATED_CLUSTER_IDENTITY verification because:
 *   - It accepts caller-supplied evidence objects without independent sourcing.
 *   - It cannot read pg_controldata output, open sockets, or call pg_control_system().
 *   - No real PostgreSQL cluster is inspected by this module.
 *
 * A successful result means: "the supplied evidence is internally consistent
 * and passes offline safety policy rules". It does NOT mean the caller is
 * connected to the intended physical cluster.
 * ============================================================
 */

'use strict';

const policy = require('./refresh-family-a1-policy.cjs');

/**
 * Safely read a named own property from an evidence object without invoking
 * accessor getters. Returns undefined if the key is an accessor or the
 * property descriptor cannot be read.
 */
function safeEvidenceGet(obj, key) {
  try {
    if (obj === null || obj === undefined || typeof obj !== 'object') return undefined;
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc) return undefined;
    if (typeof desc.get === 'function' || typeof desc.set === 'function') {
      return undefined; // accessor — do not invoke
    }
    return desc.value;
  } catch (_) {
    return undefined;
  }
}

function evaluatePreflightPlan(planFixture) {
  planFixture = policy.snapshotRecord(planFixture);
  if (!planFixture || typeof planFixture !== 'object' || Array.isArray(planFixture)) {
    return Object.freeze({
      verdict: 'REJECTED',
      reasonCode: 'ERR_FIXTURE_INVALID',
      details: { message: 'Plan fixture must be a non-null plain object' },
      checks: Object.freeze([])
    });
  }

  const checks = [];

  // 1. Inherited DATABASE_URL / connection config refusal
  let configObj;
  try {
    const raw = safeEvidenceGet(planFixture, 'config');
    configObj = raw;
  } catch (_) { configObj = null; }
  checks.push(policy.validateNoInheritedDatabaseUrl(configObj));

  // 2. Host and port
  const host = safeEvidenceGet(planFixture, 'host');
  const port = safeEvidenceGet(planFixture, 'port');
  checks.push(policy.validateHostAndPort(host, port));

  // 3. PostgreSQL version
  checks.push(policy.validatePostgreSqlVersion(safeEvidenceGet(planFixture, 'pgMajorVersion')));

  // 4. Data directory
  checks.push(policy.validateDataDirectory(safeEvidenceGet(planFixture, 'dataDir')));

  // 5. Evidence directory
  checks.push(policy.validateEvidenceDirectory(safeEvidenceGet(planFixture, 'evidenceDir')));

  // 6. Process owner
  checks.push(policy.validateProcessOwner(
    safeEvidenceGet(planFixture, 'processOwnerSid'),
    safeEvidenceGet(planFixture, 'expectedOwnerSid')
  ));

  // 7. Protected cluster exclusion (if a cluster ID is supplied).
  const clusterSysId = safeEvidenceGet(planFixture, 'clusterSysId');
  if (clusterSysId !== undefined && clusterSysId !== null) {
    checks.push(policy.validateProtectedClusterExclusion(clusterSysId));
  }

  // 8. Database name (if specified).
  const databaseName = safeEvidenceGet(planFixture, 'databaseName');
  if (databaseName !== undefined && databaseName !== null) {
    checks.push(policy.validateDatabaseName(databaseName));
  }

  // 9. noCleanup policy.
  checks.push(policy.validateNoCleanupPolicy(safeEvidenceGet(planFixture, 'noCleanup')));

  // 10. Operation scope (if both stage and operation are specified).
  const stage     = safeEvidenceGet(planFixture, 'stage');
  const operation = safeEvidenceGet(planFixture, 'operation');
  checks.push(policy.validateOperationScope(stage, operation));
  if (stage !== 'P0' && (clusterSysId === undefined || clusterSysId === null)) {
    checks.push(policy.validateProtectedClusterExclusion(clusterSysId));
  }
  if (stage !== 'P0' && (databaseName === undefined || databaseName === null)) {
    checks.push(policy.validateDatabaseName(databaseName));
  }

  const failedCheck = checks.find(c => !c.allowed);
  if (failedCheck) {
    return Object.freeze({
      verdict: 'REJECTED',
      reasonCode: failedCheck.reasonCode,
      details: failedCheck.details,
      checks: Object.freeze(checks)
    });
  }

  return Object.freeze({
    verdict: 'ACCEPTED_FOR_OFFLINE_PLANNING',
    operationalExecutionAllowed: false,
    authenticatedIdentity: false,
    reasonCode: 'OK_PREFLIGHT_PASSED',
    details: Object.freeze({ scope: 'OFFLINE_PLANNING_ONLY' }),
    checks: Object.freeze(checks)
  });
}

/**
 * Performs an OFFLINE_CONSISTENCY_CHECK of two-stage identity evidence.
 *
 * Scope: offline structural validation only.
 * NOT: AUTHENTICATED_CLUSTER_IDENTITY (see module header for distinction).
 *
 * @param {object} stageP0Evidence  - Must contain extractedSysId (string).
 * @param {object} stageP1Evidence  - Must contain observedSysId (string) and observedPort (number).
 */
function verifyTwoStageIdentity(stageP0Evidence, stageP1Evidence) {
  stageP0Evidence = policy.snapshotRecord(stageP0Evidence);
  stageP1Evidence = policy.snapshotRecord(stageP1Evidence);
  if (!stageP0Evidence || typeof stageP0Evidence !== 'object' ||
      !stageP1Evidence || typeof stageP1Evidence !== 'object') {
    return Object.freeze({
      verified: false,
      scope: 'OFFLINE_CONSISTENCY_CHECK',
      reasonCode: 'ERR_EVIDENCE_INCOMPLETE',
      message: 'Both stage P0 and stage P1 evidence objects are required'
    });
  }

  const p0Id = safeEvidenceGet(stageP0Evidence, 'extractedSysId');
  const p1Id = safeEvidenceGet(stageP1Evidence, 'observedSysId');
  const p1Port = safeEvidenceGet(stageP1Evidence, 'observedPort');

  // Validate P0 identifier format and protected-cluster exclusion.
  if (typeof p0Id !== 'string') {
    return Object.freeze({
      verified: false,
      scope: 'OFFLINE_CONSISTENCY_CHECK',
      reasonCode: 'ERR_P0_EVIDENCE_MISSING_ID',
      message: 'Stage P0 evidence must supply a string extractedSysId'
    });
  }
  const p0Check = policy.validateProtectedClusterExclusion(p0Id);
  if (!p0Check.allowed) {
    return Object.freeze({
      verified: false,
      scope: 'OFFLINE_CONSISTENCY_CHECK',
      reasonCode: p0Check.reasonCode,
      message: 'Stage P0 extracted cluster identifier violated safety policy'
    });
  }

  // Validate P1 identifier.
  if (typeof p1Id !== 'string') {
    return Object.freeze({
      verified: false,
      scope: 'OFFLINE_CONSISTENCY_CHECK',
      reasonCode: 'ERR_P1_EVIDENCE_MISSING_ID',
      message: 'Stage P1 evidence must supply a string observedSysId'
    });
  }

  // Exact equality check between P0 and P1 identifiers.
  const identityCheck = policy.validateExactClusterIdentity(p1Id, p0Id);
  if (!identityCheck.allowed) {
    return Object.freeze({
      verified: false,
      scope: 'OFFLINE_CONSISTENCY_CHECK',
      reasonCode: identityCheck.reasonCode,
      message: 'Stage P1 observed identifier does not match Stage P0 pinned identifier'
    });
  }

  // Port check.
  if (p1Port !== policy.APPROVED_PORT) {
    return Object.freeze({
      verified: false,
      scope: 'OFFLINE_CONSISTENCY_CHECK',
      reasonCode: 'ERR_OBSERVED_PORT_NOT_APPROVED',
      message: `Observed in-band port is not approved port ${policy.APPROVED_PORT}`
    });
  }

  return Object.freeze({
    verified: true,
    authenticatedIdentity: false,
    operationalExecutionAllowed: false,
    scope: 'OFFLINE_CONSISTENCY_CHECK',
    reasonCode: 'OK_OFFLINE_CONSISTENCY_VERIFIED',
    pinnedSystemIdentifier: p0Id,
    notice: 'This result reflects offline consistency only. ' +
            'Authenticated cluster identity requires independent pg_controldata ' +
            'inspection and live SQL verification at operational time.'
  });
}

module.exports = Object.freeze({
  evaluatePreflightPlan,
  verifyTwoStageIdentity
});
