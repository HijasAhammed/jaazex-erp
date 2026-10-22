/**
 * Phase 4E-2B Approach A1 — Offline State Machine Unit Tests (v2 — Hardened)
 * Tests REFUSE-04 (missing authorization), sequential gating, and failure recovery.
 * Adversarial tests A07–A12 and A28–A29 added in correction pass.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  STATES,
  TERMINAL_STATES,
  createInitialState,
  validateStateObject,
  transition
} = require('../scripts/refresh-family-a1-state-machine.cjs');

// ── Original tests ─────────────────────────────────────────────────────────────

test('REFUSE-04: Missing authorization blocks state transition', () => {
  const s0 = createInitialState();
  const s1 = transition(s0, 'SUBMIT_FOR_P0_REVIEW');
  assert.equal(s1.currentState, STATES.P0_REVIEW_REQUIRED);

  // Attempting to grant authorization without ownerApproved = true
  const sBlocked = transition(s1, 'GRANT_P0_AUTHORIZATION', { ownerApproved: false });
  assert.equal(sBlocked.currentState, STATES.BLOCKED);

  // Attempting to grant authorization without doc ref
  const sBlockedNoDoc = transition(s1, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true });
  assert.equal(sBlockedNoDoc.currentState, STATES.BLOCKED);
});

test('State Machine: Initial state is UNINITIALIZED', () => {
  const s = createInitialState();
  assert.equal(s.currentState, STATES.UNINITIALIZED);
  assert.equal(s.p0Approved, false);
  assert.equal(s.p1Approved, false);
  assert.equal(s.tApproved, false);
  assert.equal(s.pinnedSystemIdentifier, null);
});

test('Sequential Gating: P0 completion does NOT automatically authorize P1', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');
  s = transition(s, 'FINISH_P0_INIT', { initSuccess: true });
  s = transition(s, 'PIN_CLUSTER_IDENTITY', { systemIdentifier: '8849102948291048291' });

  assert.equal(s.currentState, STATES.P0_IDENTITY_PINNED);
  assert.equal(s.p0Approved, true);
  assert.equal(s.p1Approved, false); // P1 is NOT approved

  // Attempting to directly start P1 without review & grant must block
  const sIllegalP1 = transition(s, 'START_P1_PROVISIONING');
  assert.equal(sIllegalP1.currentState, STATES.BLOCKED);
});

test('Sequential Gating: P1 completion does NOT automatically authorize T', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');
  s = transition(s, 'FINISH_P0_INIT', { initSuccess: true });
  s = transition(s, 'PIN_CLUSTER_IDENTITY', { systemIdentifier: '8849102948291048291' });

  s = transition(s, 'SUBMIT_FOR_P1_REVIEW');
  s = transition(s, 'GRANT_P1_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P1-001' });
  s = transition(s, 'START_P1_PROVISIONING');
  s = transition(s, 'FINISH_P1_PROVISIONING', { provisioningSuccess: true });
  s = transition(s, 'VERIFY_P1_DATABASE_AND_ROLES', { dbEmptyVerified: true, rolesVerified: true });

  assert.equal(s.currentState, STATES.P1_VERIFIED);
  assert.equal(s.tApproved, false); // T is NOT approved

  // Attempting to start T verification without review & grant must block
  const sIllegalT = transition(s, 'START_T_VERIFICATION');
  assert.equal(sIllegalT.currentState, STATES.BLOCKED);
});

test('Cluster Identity Pinning: Rejects protected cluster ID', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');
  s = transition(s, 'FINISH_P0_INIT', { initSuccess: true });

  // Attempting to pin protected cluster ID
  const sBlocked = transition(s, 'PIN_CLUSTER_IDENTITY', { systemIdentifier: '7693253845535830348' });
  assert.equal(sBlocked.currentState, STATES.BLOCKED);
  assert.equal(sBlocked.pinnedSystemIdentifier, null);
});

test('Failure Recovery: Failed init transitions to UNKNOWN_OUTCOME', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');

  const sFailed = transition(s, 'FINISH_P0_INIT', { initSuccess: false });
  assert.equal(sFailed.currentState, STATES.UNKNOWN_OUTCOME);
});

test('Failure Recovery: Triggering unknown transitions to UNKNOWN_OUTCOME', () => {
  let s = createInitialState();
  s = transition(s, 'TRIGGER_UNKNOWN');
  assert.equal(s.currentState, STATES.UNKNOWN_OUTCOME);
});

test('Full Nominal Happy Path: P0 -> P1 -> T completes sequentially', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');
  s = transition(s, 'FINISH_P0_INIT', { initSuccess: true });
  s = transition(s, 'PIN_CLUSTER_IDENTITY', { systemIdentifier: '8849102948291048291' });

  s = transition(s, 'SUBMIT_FOR_P1_REVIEW');
  s = transition(s, 'GRANT_P1_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P1-001' });
  s = transition(s, 'START_P1_PROVISIONING');
  s = transition(s, 'FINISH_P1_PROVISIONING', { provisioningSuccess: true });
  s = transition(s, 'VERIFY_P1_DATABASE_AND_ROLES', { dbEmptyVerified: true, rolesVerified: true });

  s = transition(s, 'SUBMIT_FOR_T_REVIEW');
  s = transition(s, 'GRANT_T_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-T-001' });
  s = transition(s, 'START_T_VERIFICATION');
  s = transition(s, 'FINISH_T_VERIFICATION', { testSuccess: true });

  assert.equal(s.currentState, STATES.T_COMPLETED);
  assert.equal(s.p0Approved, true);
  assert.equal(s.p1Approved, true);
  assert.equal(s.tApproved, true);
  assert.equal(s.pinnedSystemIdentifier, '8849102948291048291');
});

// ── Adversarial Tests A07–A12: malformed state and forged-state injection ──────

test('A07: Null state is rejected — transition returns BLOCKED immediately', () => {
  // null is not an object — validateStateObject must reject it.
  const res = transition(null, 'SUBMIT_FOR_P0_REVIEW');
  assert.equal(res.currentState, STATES.BLOCKED,
    'Null state must produce BLOCKED — not crash or propagate');
});

test('A07b: State with unknown currentState value is rejected — BLOCKED', () => {
  const forged = {
    currentState: 'INVALID_STATE',
    p0Approved: false,
    p1Approved: false,
    tApproved: false,
    pinnedSystemIdentifier: null,
    history: []
  };
  const res = transition(forged, 'SUBMIT_FOR_P0_REVIEW');
  assert.equal(res.currentState, STATES.BLOCKED,
    'Unknown state value must produce BLOCKED');
});

test('A08: Structurally consistent forged state cannot advance or authenticate approval', () => {
  // Consistent flags alone must not confer model provenance or real approval.
  const forged = {
    currentState: STATES.P1_AUTHORIZED,
    p0Approved: true,
    p1Approved: true,
    tApproved: false,
    pinnedSystemIdentifier: '8849102948291048291',
    history: []
  };
  const validation = validateStateObject(forged);
  assert.equal(validation.valid, false);

  // Copying an authorized-looking state must not allow progression.
  const res = transition(forged, 'START_P1_PROVISIONING');
  assert.equal(res.currentState, STATES.BLOCKED);
  assert.equal(res.authenticatedOwnerApproval, false);
  assert.equal(res.operationalExecutionAllowed, false);
});

test('A09: Missing ownerApproved field in payload blocks P0 authorization', () => {
  // Payload has no 'ownerApproved' key at all — safeGet returns undefined (not true).
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  const sBlocked = transition(s, 'GRANT_P0_AUTHORIZATION', { authorizationDocRef: 'DOC-ONLY' });
  assert.equal(sBlocked.currentState, STATES.BLOCKED);
});

test('A10: Calling GRANT_P0_AUTHORIZATION twice (duplicate approval attempt) is blocked', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  // First grant succeeds.
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  assert.equal(s.currentState, STATES.P0_AUTHORIZED);
  // Second GRANT_P0_AUTHORIZATION on an already-authorized state must block.
  const sDuplicate = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-002' });
  assert.equal(sDuplicate.currentState, STATES.BLOCKED,
    'Duplicate authorization grant must be blocked');
});

test('A11: UNKNOWN_OUTCOME is a terminal state — START_P0_INIT from it is blocked', () => {
  const sUnknown = {
    currentState: STATES.UNKNOWN_OUTCOME,
    p0Approved: false,
    p1Approved: false,
    tApproved: false,
    pinnedSystemIdentifier: null,
    history: []
  };
  const res = transition(sUnknown, 'START_P0_INIT');
  assert.equal(res.currentState, STATES.BLOCKED,
    'UNKNOWN_OUTCOME is terminal — START_P0_INIT must be blocked');
  const issuedUnknown = transition(createInitialState(), 'TRIGGER_UNKNOWN');
  for (const action of ['SUBMIT_FOR_P0_REVIEW', 'START_P0_INIT', 'TRIGGER_FAULT']) {
    assert.equal(transition(issuedUnknown, action), issuedUnknown);
  }
});

test('A12: BLOCKED cannot escape through SUBMIT_FOR_P0_REVIEW', () => {
  const sBlocked = {
    currentState: STATES.BLOCKED,
    p0Approved: false,
    p1Approved: false,
    tApproved: false,
    pinnedSystemIdentifier: null,
    history: []
  };
  // START_P0_INIT from BLOCKED must remain BLOCKED.
  const resInit = transition(sBlocked, 'START_P0_INIT');
  assert.equal(resInit.currentState, STATES.BLOCKED);

  // There is no authorized recovery path in this model.
  const resReview = transition(sBlocked, 'SUBMIT_FOR_P0_REVIEW');
  assert.equal(resReview.currentState, STATES.BLOCKED);
  const issuedBlocked = transition(createInitialState(), 'TRIGGER_FAULT');
  assert.equal(transition(issuedBlocked, 'SUBMIT_FOR_P0_REVIEW'), issuedBlocked);
});

test('Malformed state/history, copied states and hostile payloads fail closed without disclosure', () => {
  const initial = createInitialState();
  let calls = 0;
  const accessor = Object.defineProperty({}, 'ownerApproved', { get() { calls++; throw Error('SYNTHETIC_SECRET'); } });
  for (const value of [null, [], { ...initial },
    { ...initial, history: { [Symbol.iterator]() { calls++; throw Error('SYNTHETIC_SECRET'); } } },
    new Proxy({}, { getOwnPropertyDescriptor() { calls++; throw Error('SYNTHETIC_SECRET'); } })]) {
    const result = transition(value, 'START_P0_INIT');
    assert.equal(result.currentState, STATES.BLOCKED);
    assert.equal(JSON.stringify(result).includes('SYNTHETIC_SECRET'), false);
  }
  const review = transition(initial, 'SUBMIT_FOR_P0_REVIEW');
  assert.equal(transition(review, 'GRANT_P0_AUTHORIZATION', accessor).currentState, STATES.BLOCKED);
  const simulated = transition(review, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'SYNTHETIC-DOC' });
  assert.equal(simulated.currentState, STATES.P0_AUTHORIZED);
  assert.equal(simulated.authenticatedOwnerApproval, false);
  assert.equal(simulated.operationalExecutionAllowed, false);
  assert.equal(calls, 0);
});

// ── Adversarial Tests A28–A29: cross-stage unauthorized jump attempts ──────────

test('A28: P0 completed — attempting START_P1_PROVISIONING without GRANT_P1_AUTHORIZATION is blocked', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');
  s = transition(s, 'FINISH_P0_INIT', { initSuccess: true });
  s = transition(s, 'PIN_CLUSTER_IDENTITY', { systemIdentifier: '8849102948291048291' });
  // P0 is complete and identity is pinned. Attempt to start P1 without review or grant.
  const sIllegal = transition(s, 'START_P1_PROVISIONING');
  assert.equal(sIllegal.currentState, STATES.BLOCKED,
    'START_P1_PROVISIONING without P1 authorization must be blocked');
  assert.equal(sIllegal.p1Approved, false);
});

test('A29: P1 completed — attempting START_T_VERIFICATION without GRANT_T_AUTHORIZATION is blocked', () => {
  let s = createInitialState();
  s = transition(s, 'SUBMIT_FOR_P0_REVIEW');
  s = transition(s, 'GRANT_P0_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P0-001' });
  s = transition(s, 'START_P0_INIT');
  s = transition(s, 'FINISH_P0_INIT', { initSuccess: true });
  s = transition(s, 'PIN_CLUSTER_IDENTITY', { systemIdentifier: '8849102948291048291' });
  s = transition(s, 'SUBMIT_FOR_P1_REVIEW');
  s = transition(s, 'GRANT_P1_AUTHORIZATION', { ownerApproved: true, authorizationDocRef: 'DOC-P1-001' });
  s = transition(s, 'START_P1_PROVISIONING');
  s = transition(s, 'FINISH_P1_PROVISIONING', { provisioningSuccess: true });
  s = transition(s, 'VERIFY_P1_DATABASE_AND_ROLES', { dbEmptyVerified: true, rolesVerified: true });
  // P1 is verified. Attempt to start T without T review or grant.
  const sIllegal = transition(s, 'START_T_VERIFICATION');
  assert.equal(sIllegal.currentState, STATES.BLOCKED,
    'START_T_VERIFICATION without T authorization must be blocked');
  assert.equal(sIllegal.tApproved, false);
});

// ── TERMINAL_STATES and validateStateObject export sanity ─────────────────────

test('TERMINAL_STATES export contains exactly T_COMPLETED, UNKNOWN_OUTCOME, BLOCKED', () => {
  assert.equal(TERMINAL_STATES.has(STATES.T_COMPLETED), true);
  assert.equal(TERMINAL_STATES.has(STATES.UNKNOWN_OUTCOME), true);
  assert.equal(TERMINAL_STATES.has(STATES.BLOCKED), true);
  // Non-terminal states must NOT be in TERMINAL_STATES.
  assert.equal(TERMINAL_STATES.has(STATES.UNINITIALIZED), false);
  assert.equal(TERMINAL_STATES.has(STATES.P0_AUTHORIZED), false);
  assert.equal(TERMINAL_STATES.has(STATES.P1_VERIFIED), false);
});

test('validateStateObject: inconsistent flags are rejected', () => {
  // p1Approved without p0Approved
  const badP1 = {
    currentState: STATES.P1_AUTHORIZED,
    p0Approved: false,
    p1Approved: true,
    tApproved: false,
    pinnedSystemIdentifier: null,
    history: []
  };
  const r1 = validateStateObject(badP1);
  assert.equal(r1.valid, false);
  assert.match(r1.reason, /p1Approved without p0Approved/i);

  // tApproved without p0+p1
  const badT = {
    currentState: STATES.T_AUTHORIZED,
    p0Approved: true,
    p1Approved: false,
    tApproved: true,
    pinnedSystemIdentifier: '1234567890',
    history: []
  };
  const r2 = validateStateObject(badT);
  assert.equal(r2.valid, false);
  assert.match(r2.reason, /tApproved without p0Approved and p1Approved/i);
});
