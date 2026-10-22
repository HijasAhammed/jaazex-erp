/**
 * Phase 4E-2B Approach A1 — Offline Verification Orchestrator Unit Tests
 * Tests preflight plan evaluation, refusal fixtures, and two-stage identity protocol.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const orchestrator = require('../scripts/refresh-family-a1-verification.cjs');
const policy = require('../scripts/refresh-family-a1-policy.cjs');
const stateMachine = require('../scripts/refresh-family-a1-state-machine.cjs');

function getValidPlanFixture() {
  return {
    host: '127.0.0.1',
    port: 5433,
    pgMajorVersion: 16,
    dataDir: 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\TestCluster\\data\\',
    evidenceDir: 'D:\\JAAZEX TECHNOLOGIES\\Jaazex ERP\\Security Backups\\Refresh-Family-4E2B-A1-testRun001\\',
    processOwnerSid: 'S-1-5-21-999-888-777-1001',
    expectedOwnerSid: 'S-1-5-21-999-888-777-1001',
    clusterSysId: '8849102948291048291',
    databaseName: 'jaazex_erp_test_a1_validRun123',
    noCleanup: true,
    stage: 'P1',
    operation: 'create_test_db',
    config: {}
  };
}

test('Orchestrator: Valid preflight plan is accepted for offline planning', () => {
  const fixture = getValidPlanFixture();
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'ACCEPTED_FOR_OFFLINE_PLANNING');
  assert.equal(res.reasonCode, 'OK_PREFLIGHT_PASSED');
});

test('Orchestrator: Rejects protected port 5432 in plan', () => {
  const fixture = getValidPlanFixture();
  fixture.port = 5432;
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
  assert.equal(res.reasonCode, 'REFUSE_01_PROTECTED_PORT');
});

test('Orchestrator: Rejects protected cluster ID in plan', () => {
  const fixture = getValidPlanFixture();
  fixture.clusterSysId = '7693253845535830348';
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
  assert.equal(res.reasonCode, 'REFUSE_02_PROTECTED_CLUSTER_ID');
});

test('Orchestrator: Rejects protected database in plan', () => {
  const fixture = getValidPlanFixture();
  fixture.databaseName = 'jaazex_erp';
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
  assert.equal(res.reasonCode, 'REFUSE_03_PROTECTED_DB_NAME');
});

test('Orchestrator: Rejects inherited DATABASE_URL in plan', () => {
  const fixture = getValidPlanFixture();
  fixture.config = { DATABASE_URL: 'postgresql://localhost:5432/jaazex_erp' };
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
  assert.equal(res.reasonCode, 'REFUSE_05_INHERITED_DATABASE_URL');
});

test('Orchestrator: Rejects noCleanup = false in plan', () => {
  const fixture = getValidPlanFixture();
  fixture.noCleanup = false;
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
  assert.equal(res.reasonCode, 'REFUSE_06_NO_CLEANUP_REQUIRED');
});

test('Orchestrator: Rejects migration execution during P0', () => {
  const fixture = getValidPlanFixture();
  fixture.stage = 'P0';
  fixture.operation = 'apply_migrations';
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
  assert.match(res.reasonCode, /ERR_OPERATION_PROHIBITED_IN_STAGE|ERR_TESTS_OR_MIGRATIONS_IN_PROVISIONING/);
});

test('Orchestrator: Rejects postmaster start during P0', () => {
  const fixture = getValidPlanFixture();
  fixture.stage = 'P0';
  fixture.operation = 'start_postmaster';
  const res = orchestrator.evaluatePreflightPlan(fixture);
  assert.equal(res.verdict, 'REJECTED');
});

test('Two-Stage Identity: Valid matching identity passes', () => {
  const p0Evidence = { extractedSysId: '8849102948291048291' };
  const p1Evidence = { observedSysId: '8849102948291048291', observedPort: 5433 };
  const res = orchestrator.verifyTwoStageIdentity(p0Evidence, p1Evidence);
  assert.equal(res.verified, true);
  assert.equal(res.reasonCode, 'OK_OFFLINE_CONSISTENCY_VERIFIED');
  assert.equal(res.scope, 'OFFLINE_CONSISTENCY_CHECK');
  assert.equal(res.authenticatedIdentity, false);
  assert.equal(res.operationalExecutionAllowed, false);
  assert.equal(res.pinnedSystemIdentifier, '8849102948291048291');
});

test('A13: Malformed P0 evidence fails closed without coercion or getter calls', () => {
  const good = { observedSysId: '8849102948291048291', observedPort: 5433 };
  let calls = 0;
  const accessor = Object.defineProperty({}, 'extractedSysId', { get() { calls++; throw Error('SYNTHETIC_SECRET'); } });
  for (const bad of [null, [], 42, {}, accessor, { extractedSysId: 8849 },
    Object.create({ extractedSysId: good.observedSysId }),
    new Proxy({}, { ownKeys() { throw Error('SYNTHETIC_SECRET'); } })]) {
    const result = orchestrator.verifyTwoStageIdentity(bad, good);
    assert.equal(result.verified, false);
    assert.equal(JSON.stringify(result).includes('SYNTHETIC_SECRET'), false);
  }
  assert.equal(calls, 0);
});

test('A14: Malformed P1 evidence and nonnumeric port fail closed', () => {
  const p0 = { extractedSysId: '8849102948291048291' };
  for (const bad of [null, [], {}, { observedSysId: p0.extractedSysId, observedPort: '5433' },
    { observedSysId: '18446744073709551616', observedPort: 5433 },
    new Proxy({}, { getOwnPropertyDescriptor() { throw Error('SYNTHETIC_SECRET'); } })]) {
    assert.equal(orchestrator.verifyTwoStageIdentity(p0, bad).verified, false);
  }
});

test('A15: Spoofed matching identifiers prove consistency only', () => {
  const result = orchestrator.verifyTwoStageIdentity(
    { extractedSysId: '8849102948291048291' },
    { observedSysId: '8849102948291048291', observedPort: 5433 });
  assert.equal(result.verified, true);
  assert.equal(result.authenticatedIdentity, false);
  assert.equal(result.operationalExecutionAllowed, false);
  assert.equal(result.scope, 'OFFLINE_CONSISTENCY_CHECK');
});

test('Malformed plans, evidence types and accessors fail closed without exposing exceptions', () => {
  let calls = 0;
  const accessor = Object.defineProperty(getValidPlanFixture(), 'config', {
    get() { calls++; throw Error('SYNTHETIC_SECRET'); }
  });
  const forgedId = { toString() { calls++; throw Error('SYNTHETIC_SECRET'); } };
  for (const plan of [null, [], accessor,
    { ...getValidPlanFixture(), clusterSysId: forgedId },
    { ...getValidPlanFixture(), config: undefined },
    { ...getValidPlanFixture(), config: null },
    { ...getValidPlanFixture(), stage: undefined },
    { ...getValidPlanFixture(), clusterSysId: undefined },
    { ...getValidPlanFixture(), databaseName: undefined },
    new Proxy({}, { getPrototypeOf() { throw Error('SYNTHETIC_SECRET'); } })]) {
    const result = orchestrator.evaluatePreflightPlan(plan);
    assert.equal(result.verdict, 'REJECTED');
    assert.equal(JSON.stringify(result).includes('SYNTHETIC_SECRET'), false);
  }
  assert.equal(calls, 0);
});

test('A30: Reviewed API exposes planning functions and explicit offline-only flags', () => {
  // Export names/flags describe the API contract, not a proof of no I/O.
  // The absence-of-I/O assessment requires separate source inspection.
  assert.deepEqual(Object.keys(orchestrator).sort(), ['evaluatePreflightPlan', 'verifyTwoStageIdentity']);
  const result = orchestrator.evaluatePreflightPlan(getValidPlanFixture());
  assert.equal(result.operationalExecutionAllowed, false);
  assert.equal(result.authenticatedIdentity, false);
  const identity = orchestrator.verifyTwoStageIdentity(
    { extractedSysId: '8849102948291048291' },
    { observedSysId: '8849102948291048291', observedPort: 5433 });
  assert.equal(identity.scope, 'OFFLINE_CONSISTENCY_CHECK');
  assert.equal(identity.authenticatedIdentity, false);
  assert.equal(identity.operationalExecutionAllowed, false);
  const simulation = stateMachine.transition(
    stateMachine.transition(stateMachine.createInitialState(), 'SUBMIT_FOR_P0_REVIEW'),
    'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'SYNTHETIC-DOC' });
  assert.equal(simulation.authenticatedOwnerApproval, false);
  assert.equal(simulation.operationalExecutionAllowed, false);
});

test('Two-Stage Identity: Mismatch between P0 and P1 fails', () => {
  const p0Evidence = { extractedSysId: '8849102948291048291' };
  const p1Evidence = { observedSysId: '1111111111111111111', observedPort: 5433 };
  const res = orchestrator.verifyTwoStageIdentity(p0Evidence, p1Evidence);
  assert.equal(res.verified, false);
  assert.equal(res.reasonCode, 'ERR_CLUSTER_ID_MISMATCH');
});

test('Two-Stage Identity: P0 extracting protected ID fails', () => {
  const p0Evidence = { extractedSysId: '7693253845535830348' };
  const p1Evidence = { observedSysId: '7693253845535830348', observedPort: 5433 };
  const res = orchestrator.verifyTwoStageIdentity(p0Evidence, p1Evidence);
  assert.equal(res.verified, false);
  assert.equal(res.reasonCode, 'REFUSE_02_PROTECTED_CLUSTER_ID');
});

test('Two-Stage Identity: P1 observing wrong port fails', () => {
  const p0Evidence = { extractedSysId: '8849102948291048291' };
  const p1Evidence = { observedSysId: '8849102948291048291', observedPort: 5432 };
  const res = orchestrator.verifyTwoStageIdentity(p0Evidence, p1Evidence);
  assert.equal(res.verified, false);
  assert.equal(res.reasonCode, 'ERR_OBSERVED_PORT_NOT_APPROVED');
});

