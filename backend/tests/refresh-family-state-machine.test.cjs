'use strict';
// Offline tests only: node built-ins and the pure in-memory model. No launcher,
// filesystem, database, network, subprocess, signing-key or persistence imports.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const sm = require('../scripts/refresh-family-state-machine.cjs');
const policy = Object.freeze({ expectedManifestSha256: 'a'.repeat(64), expectedSignedHandoffSha256: 'b'.repeat(64) });
const ids = ['4e2c0001-7921-4000-8000-000000000001', '4e2c0002-7921-4000-8000-000000000002', '4e2c0003-7921-4000-8000-000000000003'];
function append(events, overrides = {}) {
  const event = { schemaVersion: '2.0.0', sequence: events.length + 1, eventType: 'INTENT',
    stage: 'verify-preprovisioned', authorizationId: ids[0], ...sm.FROZEN_IDENTITY,
    manifestSha256: policy.expectedManifestSha256, signedHandoffSha256: policy.expectedSignedHandoffSha256,
    timestamp: '2026-10-18T00:00:00.000Z', outcome: 'NONE', detailsSha256: 'c'.repeat(64),
    previousEventSha256: events.at(-1)?.eventSha256 ?? sm.GENESIS_EVENT_PREDECESSOR, ...overrides };
  // Frozen identity contains role/endpoint metadata that is not part of an event.
  for (const key of ['ownerRole', 'runtimeRole', 'observerRole', 'host', 'port', 'major', 'cluster']) delete event[key];
  // Malformed fixtures deliberately carry a dummy hash; production helper must
  // refuse them. Their validation errors must occur before hash comparison.
  try { event.eventSha256 = sm.computeEventHash(event); }
  catch (error) { if (!(error instanceof sm.Refusal)) throw error; event.eventSha256 = '0'.repeat(64); }
  return [...events, event];
}
function stage(events, index) {
  for (const eventType of ['INTENT', 'CONSUMED', 'ACTION_STARTED', 'RESULT', 'CHECKPOINT']) {
    events = append(events, { stage: sm.STAGES[index], authorizationId: ids[index], eventType, outcome: eventType === 'RESULT' ? 'SUCCESS' : 'NONE' });
  }
  return events;
}
const full = () => stage(stage(stage([], 0), 1), 2);
function refusal(events, code, context = policy) {
  for (const evaluate of [sm.validateEventChain, sm.evaluateRecovery, sm.evaluateRunCompletion]) {
    assert.throws(() => evaluate(events, context), error => error instanceof sm.Refusal && error.code === code);
  }
}
test('strict reducer derives every stage checkpoint; never claims external proof', () => {
  const states = [sm.STATES.PREPROVISIONED_VERIFIED, sm.STATES.DISPOSABLE_INITIALIZED, sm.STATES.REGRESSIONS_EXECUTED];
  let events = [];
  for (let i = 0; i < 3; i++) {
    events = stage(events, i);
    const result = sm.validateEventChain(events, policy);
    assert.equal(result.currentState, states[i]);
    assert.equal(result.externallyVerified, false);
    assert.equal(result.simulationOnly, true);
    assert.equal(sm.evaluateRunCompletion(events, policy).isComplete, false);
  }
});
test('prefix-based transition wrapper agrees with reducer for every event', () => {
  let prefix = [], state = sm.STATES.UNPROVISIONED;
  for (const event of full()) {
    state = sm.transitionState(state, event, { ...policy, priorEvents: prefix });
    prefix = [...prefix, event];
    assert.equal(state, sm.validateEventChain(prefix, policy).currentState);
  }
});
test('empty prefix is safe simulation, not permission to execute', () => {
  const result = sm.evaluateRecovery([], policy);
  assert.equal(result.classification, 'SAFE_TO_REQUEST_NEW_AUTHORIZATION');
  assert.equal(result.currentState, sm.STATES.UNPROVISIONED);
  assert.equal(sm.evaluateRunCompletion([], policy).isComplete, false);
});
for (const [index, type] of ['CONSUMED', 'ACTION_STARTED', 'RESULT', 'CHECKPOINT'].entries()) {
  test('reject missing INTENT: ' + type, () => refusal(append([], { eventType: type, outcome: type === 'RESULT' ? 'SUCCESS' : 'NONE' }), 'INVALID_EVENT_ORDER'));
  test('reject skipped protocol step ' + type, () => {
    const events = stage([], 0).slice(0, index);
    refusal(append(events, { eventType: type, outcome: type === 'RESULT' ? 'SUCCESS' : 'NONE' }), 'INVALID_EVENT_ORDER');
  });
}
for (const count of [1, 2, 3, 4]) {
  test('reject repeated protocol event at prefix ' + count, () => {
    const events = stage([], 0).slice(0, count), last = events.at(-1);
    refusal(append(events, { eventType: last.eventType, outcome: last.outcome }), 'INVALID_EVENT_ORDER');
  });
  test('reject authorization mismatch at prefix ' + count, () => {
    const next = stage([], 0)[count];
    refusal(append(stage([], 0).slice(0, count), { eventType: next.eventType, outcome: next.outcome, authorizationId: ids[1] }), 'AUTHORIZATION_MISMATCH');
  });
}
for (const index of [1, 2]) test('reject stage skipping to ' + index, () => refusal(append([], { stage: sm.STAGES[index], authorizationId: ids[index] }), 'INVALID_STAGE_ORDER'));
test('reject reuse across stages at INTENT, before a second action', () => refusal(append(stage([], 0), { stage: sm.STAGES[1] }), 'DUPLICATE_AUTHORIZATION_CONSUMPTION'));
test('reject upper-case UUID spelling', () => refusal(append([], { authorizationId: ids[0].toUpperCase() }), 'INVALID_AUTHORIZATION_ID'));
test('reject forged three-consumption completion exploit', () => {
  let events = [];
  for (let i = 0; i < 3; i++) events = append(events, { eventType: 'CONSUMED', stage: sm.STAGES[i], authorizationId: ids[i] });
  refusal(append(events, { eventType: 'CHECKPOINT', stage: 'all-completed' }), 'INVALID_EVENT_ORDER');
});
test('reject synthetic final attestation; signature verification cannot be asserted by events', () => {
  const events = append(full(), { eventType: 'FINAL_ATTESTATION', stage: 'all-completed', authorizationId: ids[2] });
  refusal(events, 'EXTERNAL_ATTESTATION_VERIFIER_REQUIRED');
});
test('reject completion checkpoint without attestation', () => refusal(append(full(), { eventType: 'CHECKPOINT', stage: 'all-completed', authorizationId: ids[2] }), 'FINAL_ATTESTATION_REQUIRED'));
test('final attestation authorization must match final stage', () => refusal(append(full(), { eventType: 'FINAL_ATTESTATION', stage: 'all-completed' }), 'AUTHORIZATION_MISMATCH'));
test('every valid truncation remains incomplete', () => {
  const events = full();
  for (let i = 0; i <= events.length; i++) assert.equal(sm.evaluateRunCompletion(events.slice(0, i), policy).isComplete, false);
});
for (const count of [2, 3, 4]) test('uncertain crash retains burned token at prefix ' + count, () => {
  const result = sm.evaluateRecovery(stage([], 0).slice(0, count), policy);
  assert.equal(result.classification, 'RECOVERY_REQUIRED');
  assert.deepEqual(result.consumedAuthorizations, [ids[0]]);
  assert.equal(result.requiresFreshAuthorization, true);
});
function failed() { return append(stage([], 0).slice(0, 3), { eventType: 'RESULT', outcome: 'FAILURE' }); }
test('failed result is retained consistently and cannot become success', () => {
  const result = sm.evaluateRecovery(failed(), policy);
  assert.equal(result.classification, 'FAILED');
  assert.deepEqual(result.consumedAuthorizations, [ids[0]]);
  assert.equal(sm.evaluateRunCompletion(failed(), policy).isComplete, false);
  refusal(append(failed(), { eventType: 'CHECKPOINT' }), 'CANNOT_TRANSITION_FROM_FAILED_STATE');
});
for (const events of [[], failed(), stage([], 0).slice(0, 2)]) test('recovery requires unavailable trusted verifier at prefix ' + events.length, () => {
  refusal(append(events, { eventType: 'RECOVERY_DECISION' }), 'RECOVERY_AUTHORIZATION_VERIFIER_REQUIRED');
});
for (const targetState of Object.values(sm.STATES)) test('arbitrary recovery target rejected: ' + targetState, () => {
  refusal(append(failed(), { eventType: 'RECOVERY_DECISION' }), 'SCHEMA_FIELDS', { ...policy, newAuthorizationSupplied: true, targetState });
});
for (const context of [undefined, null, [], true, 'yes', {}, { ...policy, attestationVerified: true }, { ...policy, stageCompleted: true }, { ...policy, runVerified: true }, Object.create(policy)]) {
  test('malformed/flag/inherited context fails closed ' + String(context), () => assert.throws(() => sm.evaluateRunCompletion(full(), context), sm.Refusal));
}
test('context accessor is rejected without evaluating it', () => {
  let reads = 0; const context = { ...policy };
  Object.defineProperty(context, 'expectedManifestSha256', { enumerable: true, get() { reads++; return 'a'.repeat(64); } });
  assert.throws(() => sm.evaluateRecovery([], context), /ACCESSOR_FIELDS_FORBIDDEN/);
  assert.equal(reads, 0);
});
test('expected hash mismatches fail even for a coherent rehashed history', () => {
  refusal(full(), 'EVENT_MANIFEST_HASH_MISMATCH', { ...policy, expectedManifestSha256: 'f'.repeat(64) });
  refusal(full(), 'EVENT_HANDOFF_HASH_MISMATCH', { ...policy, expectedSignedHandoffSha256: 'f'.repeat(64) });
});
test('unknown event properties and inherited data are rejected', () => {
  refusal(append([], { bypass: true }), 'SCHEMA_FIELDS');
  const events = append([]); Object.setPrototypeOf(events[0], { stageCompleted: true });
  refusal(events, 'NON_PLAIN_DATA');
});
test('sequence, predecessor, event hash and timestamps bind the prefix', () => {
  refusal(append([], { sequence: 2 }), 'EVENT_SEQUENCE_GAP');
  refusal(append([], { previousEventSha256: 'f'.repeat(64) }), 'BROKEN_EVENT_HASH_CHAIN');
  const events = append([]); events[0].eventSha256 = '0'.repeat(64); refusal(events, 'EVENT_HASH_MISMATCH');
  refusal(append(append([]), { eventType: 'CONSUMED', timestamp: '2026-10-17T00:00:00.000Z' }), 'EVENT_TIME_REGRESSION');
});
test('frozen run, protected database and malformed outcomes are refused', () => {
  refusal(append([], { runId: '1792179308882-99999999' }), 'RUN_ID_MISMATCH');
  for (const database of sm.PROTECTED_DATABASES) refusal(append([], { database }), 'DATABASE_MISMATCH');
  refusal(append([], { outcome: 'SUCCESS' }), 'NON_RESULT_EVENT_OUTCOME_MUST_BE_NONE');
});
test('transition refuses caller state inconsistent with its complete prefix', () => {
  assert.throws(() => sm.transitionState(sm.STATES.REGRESSIONS_EXECUTED, append([])[0], { ...policy, priorEvents: [] }), /STATE_PREFIX_MISMATCH/);
  assert.throws(() => sm.transitionState(sm.STATES.COMPLETE, append([])[0], { ...policy, priorEvents: [] }), /CANNOT_TRANSITION_FROM_COMPLETE_STATE/);
});
test('evaluators do not mutate events or policy', () => {
  const events = full().map(Object.freeze); Object.freeze(events);
  const before = JSON.stringify(events);
  sm.evaluateRecovery(events, policy);
  assert.equal(JSON.stringify(events), before);
});

// R1-R4: never execute user accessors, iterators or proxy traps.
const rejectsCode = (fn, code) => assert.throws(fn, e => e instanceof sm.Refusal && e.code === code);
for (const kind of ['get', 'set']) test('R1 rejects ' + kind + '-backed chain index without side effects', () => {
  let calls = 0; const events = append([]);
  Object.defineProperty(events, '0', { enumerable: true, configurable: true, [kind]() { calls++; } });
  for (const fn of [sm.validateEventChain, sm.evaluateRecovery, sm.evaluateRunCompletion]) rejectsCode(() => fn(events, policy), 'ACCESSOR_FIELDS_FORBIDDEN');
  rejectsCode(() => sm.transitionState(sm.STATES.UNPROVISIONED, append([])[0], { ...policy, priorEvents: events }), 'ACCESSOR_FIELDS_FORBIDDEN');
  assert.equal(calls, 0);
});
test('R1 rejects sparse arrays, subclasses and changed prototypes', () => {
  const sparse = new Array(1);
  rejectsCode(() => sm.evaluateRecovery(sparse, policy), 'ARRAY_SHAPE_INVALID');
  class Derived extends Array {}
  rejectsCode(() => sm.canonicalizeJCS(new Derived()), 'NON_ORDINARY_ARRAY');
  const events = append([]); Object.setPrototypeOf(events, Object.create(Array.prototype));
  rejectsCode(() => sm.evaluateRecovery(events, policy), 'NON_ORDINARY_ARRAY');
});
for (const key of [Symbol.iterator, Symbol('extra'), 'extra']) test('R1 rejects extra array property ' + String(key), () => {
  let called = 0; const events = append([]);
  Object.defineProperty(events, key, { value() { called++; }, enumerable: true });
  rejectsCode(() => sm.evaluateRecovery(events, policy), 'ARRAY_SHAPE_INVALID');
  assert.equal(called, 0);
});
test('R1 refuses inherited iterator override without invoking it', () => {
  const original = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator); let calls = 0, failure;
  try {
    Object.defineProperty(Array.prototype, Symbol.iterator, { ...original, value() { calls++; throw Error('must not run'); } });
    // node:assert itself uses array iteration. Capture without calling the
    // assertion library while the global iterator is deliberately hostile.
    try { sm.canonicalizeJCS([]); } catch (error) { failure = error; }
  } finally { Object.defineProperty(Array.prototype, Symbol.iterator, original); }
  assert(failure instanceof sm.Refusal);
  assert.equal(failure.code, 'ARRAY_ITERATOR_FORBIDDEN');
  assert.equal(calls, 0);
});
test('R1 rejects proxies and revoked proxies before reflection traps', () => {
  let traps = 0; const proxy = new Proxy([], { getPrototypeOf() { traps++; throw Error('trap'); }, ownKeys() { traps++; throw Error('trap'); } });
  rejectsCode(() => sm.evaluateRecovery(proxy, policy), 'PROXY_INPUT_FORBIDDEN');
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  rejectsCode(() => sm.canonicalizeJCS(revoked.proxy), 'PROXY_INPUT_FORBIDDEN');
  assert.equal(traps, 0);
});
test('R1 array metadata inspection failure is a stable refusal', () => {
  const events = append([]), original = Object.getOwnPropertyDescriptor;
  try {
    Object.getOwnPropertyDescriptor = (obj, key) => { if (obj === events) throw Error('private metadata failure'); return original(obj, key); };
    rejectsCode(() => sm.evaluateRecovery(events, policy), 'INPUT_INSPECTION_FAILED');
  } finally { Object.getOwnPropertyDescriptor = original; }
});
test('R1 descriptor snapshot is used even if original index changes after capture', () => {
  const events = append([]), original = Object.getOwnPropertyDescriptor; let reads = 0;
  const replacement = { notAnEvent: true };
  try {
    Object.getOwnPropertyDescriptor = (obj, key) => {
      const descriptor = original(obj, key);
      if (obj === events && key === '0') { reads++; events[0] = replacement; }
      return descriptor;
    };
    const result = sm.evaluateRecovery(events, policy);
    assert.equal(result.lastEvent.eventType, 'INTENT');
    assert(Object.isFrozen(result.lastEvent));
  } finally { Object.getOwnPropertyDescriptor = original; }
  assert.equal(reads, 1);
  assert.equal(events[0], replacement);
});
test('R2 chain length boundary is checked before traversal', () => {
  const events = full();
  assert.equal(sm.validateEventChain(events, policy).eventCount, 15);
  const atLimit = append(events, { eventType: 'FINAL_ATTESTATION', stage: 'all-completed', authorizationId: ids[2] });
  assert.equal(atLimit.length, sm.LIMITS.chainLength);
  rejectsCode(() => sm.evaluateRecovery(atLimit, policy), 'EXTERNAL_ATTESTATION_VERIFIER_REQUIRED');
  rejectsCode(() => sm.evaluateRecovery(new Array(sm.LIMITS.chainLength + 1), policy), 'ARRAY_LENGTH_LIMIT');
});
test('R2 string length boundary', () => {
  const text = 'a'.repeat(sm.LIMITS.stringLength);
  assert.equal(sm.canonicalizeJCS(text), JSON.stringify(text));
  rejectsCode(() => sm.canonicalizeJCS(text + 'a'), 'STRING_LENGTH_LIMIT');
});
test('R2 canonicalization depth is bounded without stack overflow', () => {
  let value = 0;
  for (let i = 0; i < sm.LIMITS.depth; i++) value = [value];
  assert.equal(sm.canonicalizeJCS(value), '['.repeat(sm.LIMITS.depth) + '0' + ']'.repeat(sm.LIMITS.depth));
  rejectsCode(() => sm.canonicalizeJCS([value]), 'INPUT_DEPTH_LIMIT');
  let object = null; for (let i = 0; i <= sm.LIMITS.depth; i++) object = { child: object };
  rejectsCode(() => sm.canonicalizeJCS(object), 'INPUT_DEPTH_LIMIT');
});
test('R2 array and object property count boundaries', () => {
  assert.equal(sm.canonicalizeJCS(new Array(sm.LIMITS.arrayLength).fill(null)), JSON.stringify(new Array(sm.LIMITS.arrayLength).fill(null)));
  rejectsCode(() => sm.canonicalizeJCS(new Array(sm.LIMITS.arrayLength + 1)), 'ARRAY_LENGTH_LIMIT');
  const object = {}; for (let i = 0; i < sm.LIMITS.objectProperties; i++) object['k' + i] = null;
  assert.equal(typeof sm.canonicalizeJCS(object), 'string');
  object.extra = null; rejectsCode(() => sm.canonicalizeJCS(object), 'OBJECT_PROPERTY_LIMIT');
});
test('R2 aggregate byte and node budgets are bounded', () => {
  rejectsCode(() => sm.canonicalizeJCS(new Array(20).fill('a'.repeat(sm.LIMITS.stringLength))), 'INPUT_BYTE_LIMIT');
  rejectsCode(() => sm.canonicalizeJCS(new Array(40).fill(new Array(128).fill(null))), 'INPUT_NODE_LIMIT');
});
test('R2 per-event budget refuses oversized payload before processing', () => {
  const event = append([])[0]; event.timestamp = 'x'.repeat(sm.LIMITS.stringLength);
  rejectsCode(() => sm.computeEventHash(event), 'INPUT_BYTE_LIMIT');
  // UTF-8 bytes exceed the event-specific bound while the whole input is bounded.
  event.timestamp = 'a'.repeat(sm.LIMITS.stringLength); event.detailsSha256 = 'a'.repeat(sm.LIMITS.stringLength);
  rejectsCode(() => sm.evaluateRecovery([event], policy), 'EVENT_BYTE_LIMIT');
});
for (const value of [['a'.repeat(64)], {}, new String('a'.repeat(64)), 'A'.repeat(64)]) test('R3 rejects noncanonical digest ' + Object.prototype.toString.call(value), () => {
  const event = append([])[0]; event.detailsSha256 = value;
  assert.throws(() => sm.computeEventHash(event), sm.Refusal);
  assert.throws(() => sm.validateEvent(event), sm.Refusal);
});
for (const timestamp of [[], {}, 0, new String('2026-10-18T00:00:00.000Z'), '2025-02-29T00:00:00.000Z',
  '2026-04-31T00:00:00Z', '2026-13-01T00:00:00Z', '2026-10-18T00:00:00+00:00', '2026-10-18T00:00:00.1Z',
  '2026-10-18T00:00:00.0000Z', ' 2026-10-18T00:00:00Z', '2026-10-18T24:00:00Z']) test('R3 rejects invalid timestamp ' + Object.prototype.toString.call(timestamp) + ' ' + (typeof timestamp === 'string' ? timestamp : ''), () => {
  const event = append([])[0]; event.timestamp = timestamp;
  assert.throws(() => sm.computeEventHash(event), sm.Refusal);
});
for (const timestamp of ['2024-02-29T00:00:00.000Z', '2026-10-18T00:00:00Z', '2026-10-18T23:59:59.999Z']) test('R3 preserves valid timestamp ' + timestamp, () => {
  const event = append([], { timestamp })[0];
  assert.equal(sm.validateEvent(event).timestamp, timestamp);
});
test('R4 object and event getters are never invoked by public helpers', () => {
  let calls = 0; const object = {};
  Object.defineProperty(object, 'secret', { enumerable: true, get() { calls++; return 'secret'; } });
  rejectsCode(() => sm.canonicalizeJCS(object), 'ACCESSOR_FIELDS_FORBIDDEN');
  const event = append([])[0]; Object.defineProperty(event, 'timestamp', { enumerable: true, get() { calls++; return ''; } });
  rejectsCode(() => sm.computeEventHash(event), 'ACCESSOR_FIELDS_FORBIDDEN');
  rejectsCode(() => sm.validateEvent(event), 'ACCESSOR_FIELDS_FORBIDDEN');
  assert.equal(calls, 0);
});
test('R4 canonicalizer rejects hostile arrays, cycles, nonfinite and unsupported types', () => {
  let calls = 0; const array = [0]; Object.defineProperty(array, '0', { enumerable: true, get() { calls++; } });
  rejectsCode(() => sm.canonicalizeJCS(array), 'ACCESSOR_FIELDS_FORBIDDEN');
  rejectsCode(() => sm.canonicalizeJCS(new Array(1)), 'ARRAY_SHAPE_INVALID');
  const cycle = {}; cycle.self = cycle; rejectsCode(() => sm.canonicalizeJCS(cycle), 'JCS_CYCLIC_INPUT');
  for (const number of [NaN, Infinity, -Infinity]) rejectsCode(() => sm.canonicalizeJCS(number), 'JCS_INVALID_NUMBER');
  for (const value of [undefined, Symbol('x'), () => {}, 1n]) rejectsCode(() => sm.canonicalizeJCS(value), 'JCS_UNSUPPORTED_TYPE');
  rejectsCode(() => sm.canonicalizeJCS(new Date()), 'NON_PLAIN_DATA');
  assert.equal(calls, 0);
});
test('R4 canonical hashes remain compatible for legitimate fixture data', () => {
  const event = append([])[0], payload = { ...event }; delete payload.eventSha256;
  // Independent fixture reference, not production canonicalizer output.
  const expected = sm.hash(Buffer.from(JSON.stringify(payload, Object.keys(payload).sort()), 'utf8'));
  assert.equal(sm.computeEventHash(payload), expected);
  assert.equal(sm.computeEventHash(event), expected);
  assert.equal(event.eventSha256, expected);
  assert.equal(sm.canonicalizeJCS(-0), '0');
  const shared = { z: '😀' }; assert.equal(sm.canonicalizeJCS([shared, shared]), '[{"z":"😀"},{"z":"😀"}]');
});
test('R4 malformed events and unexpected prototypes are refused by hash helper', () => {
  rejectsCode(() => sm.computeEventHash({}), 'SCHEMA_FIELDS');
  const event = append([])[0]; Object.setPrototypeOf(event, { bypass: true });
  rejectsCode(() => sm.computeEventHash(event), 'NON_PLAIN_DATA');
});
