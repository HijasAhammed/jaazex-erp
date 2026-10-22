'use strict';
// Phase 4E-2C-7O: Pure deterministic state-machine, authorization consumption,
// event chaining, and crash-recovery classification helpers.
// Database-independent, side-effect-free, in-memory implementation only.

const crypto = require('node:crypto');
const { types: utilTypes } = require('node:util');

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

const PROTECTED_DATABASES = Object.freeze([
  'jaazex_erp',
  'jaazex_erp_dev_20261012_5862a873',
  'jaazex_erp_test_1792049170361_fc362c72',
  'jaazex_erp_test_1792159200000_4e2a7c91',
  'jaazex_erp_dev_recovery_20261013_161326',
]);

const STATES = Object.freeze({
  UNPROVISIONED: 'UNPROVISIONED',
  PREPROVISIONED_VERIFIED: 'PREPROVISIONED_VERIFIED',
  DISPOSABLE_INITIALIZED: 'DISPOSABLE_INITIALIZED',
  REGRESSIONS_EXECUTED: 'REGRESSIONS_EXECUTED',
  FINAL_EVIDENCE_SIGNED: 'FINAL_EVIDENCE_SIGNED',
  COMPLETE: 'COMPLETE',
  FAILED: 'FAILED',
  RECOVERY_REQUIRED: 'RECOVERY_REQUIRED',
});

const EVENT_TYPES = Object.freeze([
  'INTENT',
  'CONSUMED',
  'ACTION_STARTED',
  'RESULT',
  'CHECKPOINT',
  'RECOVERY_DECISION',
  'FINAL_ATTESTATION',
]);

const STAGES = Object.freeze([
  'verify-preprovisioned',
  'initialize-disposable',
  'execute-regressions',
]);

const OUTCOMES = Object.freeze(['SUCCESS', 'FAILURE', 'NONE']);

const GENESIS_EVENT_PREDECESSOR = '0000000000000000000000000000000000000000000000000000000000000000';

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

// Bounds apply to every public data boundary. Byte budget is a conservative
// UTF-8 JSON upper bound (including worst-case escaping), not serialized input
// byte length. Limits are local protocol policy, not RFC 8785 requirements.
const LIMITS = Object.freeze({ chainLength: 16, depth: 16, arrayLength: 128,
  objectProperties: 64, stringLength: 4096, aggregateBytes: 262144,
  eventBytes: 8192, nodes: 4096 });
const arrayIterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator).value;
const own = Object.hasOwn;
function charge(budget, amount) {
  budget.bytes += amount;
  guard(budget.bytes <= budget.max, 'INPUT_BYTE_LIMIT');
}
function checkedString(value, budget) {
  guard(value.length <= LIMITS.stringLength, 'STRING_LENGTH_LIMIT');
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = value.charCodeAt(++i);
      guard(next >= 0xdc00 && next <= 0xdfff, 'JCS_LONE_SURROGATE');
    } else guard(c < 0xdc00 || c > 0xdfff, 'JCS_LONE_SURROGATE');
  }
  charge(budget, 2 + value.length * 6);
  return value;
}
// Node's native isProxy check rejects proxies (including revoked proxies)
// without invoking their traps. Reflection failures also fail closed. This
// does not sandbox hostile code, a compromised VM, or mutated global intrinsics.
function snapshot(value, maxBytes = LIMITS.aggregateBytes, rootArrayLimit = LIMITS.arrayLength) {
  const budget = { bytes: 0, max: maxBytes, nodes: 0 }, active = new WeakSet();
  function copy(v, depth) {
    guard(depth <= LIMITS.depth, 'INPUT_DEPTH_LIMIT');
    guard(++budget.nodes <= LIMITS.nodes, 'INPUT_NODE_LIMIT');
    if (v === null || typeof v === 'boolean') { charge(budget, 5); return v; }
    if (typeof v === 'number') {
      guard(Number.isFinite(v), 'JCS_INVALID_NUMBER'); charge(budget, 25); return v;
    }
    if (typeof v === 'string') return checkedString(v, budget);
    guard(typeof v === 'object', 'JCS_UNSUPPORTED_TYPE');
    guard(!utilTypes.isProxy(v), 'PROXY_INPUT_FORBIDDEN');
    guard(!active.has(v), 'JCS_CYCLIC_INPUT');
    active.add(v);
    const proto = Object.getPrototypeOf(v);
    let result;
    if (Array.isArray(v)) {
      guard(proto === Array.prototype, 'NON_ORDINARY_ARRAY');
      const iterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
      guard(iterator && own(iterator, 'value') && iterator.value === arrayIterator, 'ARRAY_ITERATOR_FORBIDDEN');
      const lengthDescriptor = Object.getOwnPropertyDescriptor(v, 'length');
      guard(lengthDescriptor && own(lengthDescriptor, 'value'), 'ARRAY_METADATA_INVALID');
      const length = lengthDescriptor.value;
      guard(Number.isSafeInteger(length) && length >= 0 && length <= (depth === 0 ? rootArrayLimit : LIMITS.arrayLength), 'ARRAY_LENGTH_LIMIT');
      const keys = Reflect.ownKeys(v);
      guard(keys.length === length + 1, 'ARRAY_SHAPE_INVALID');
      // Checking every own indexed descriptor also excludes non-index extras,
      // symbols, holes, own iterators and inherited array elements.
      result = new Array(length); charge(budget, 2 + length);
      for (let i = 0; i < length; i++) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        guard(d, 'SPARSE_ARRAY_FORBIDDEN');
        guard(own(d, 'value') && d.enumerable, 'ACCESSOR_FIELDS_FORBIDDEN');
        result[i] = copy(d.value, depth + 1);
      }
    } else {
      guard(proto === Object.prototype || proto === null, 'NON_PLAIN_DATA');
      const keys = Reflect.ownKeys(v);
      guard(keys.length <= LIMITS.objectProperties, 'OBJECT_PROPERTY_LIMIT');
      result = Object.create(null); charge(budget, 2 + keys.length * 2);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        guard(typeof key === 'string', 'SYMBOL_PROPERTY_FORBIDDEN');
        checkedString(key, budget);
        const d = Object.getOwnPropertyDescriptor(v, key);
        guard(d && own(d, 'value') && d.enumerable, 'ACCESSOR_FIELDS_FORBIDDEN');
        Object.defineProperty(result, key, { value: copy(d.value, depth + 1), enumerable: true });
      }
    }
    active.delete(v);
    return Object.freeze(result);
  }
  try { return copy(value, 0); }
  catch (error) {
    if (error instanceof Refusal) throw error;
    throw new Refusal('INPUT_INSPECTION_FAILED');
  }
}
function exactData(object, keys) {
  guard(object && typeof object === 'object' && !Array.isArray(object), 'SCHEMA_FIELDS');
  const actual = Object.keys(object).sort(), expected = keys.slice().sort();
  guard(actual.length === expected.length && actual.every((k, i) => k === expected[i]), 'SCHEMA_FIELDS');
}
function exact(object, keys) { exactData(snapshot(object), snapshot(keys)); }
// Private serializer only receives immutable, descriptor-validated snapshots.
function serialize(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) {
    let out = '[';
    for (let i = 0; i < v.length; i++) out += (i ? ',' : '') + serialize(v[i]);
    return out + ']';
  }
  const keys = Object.keys(v).sort(); let out = '{';
  for (let i = 0; i < keys.length; i++) out += (i ? ',' : '') + JSON.stringify(keys[i]) + ':' + serialize(v[keys[i]]);
  return out + '}';
}
function canonicalizeJCS(value) { return serialize(snapshot(value)); }
const EVENT_KEYS = Object.freeze(['schemaVersion', 'sequence', 'eventType', 'stage', 'authorizationId',
  'runId', 'database', 'manifestSha256', 'signedHandoffSha256', 'timestamp', 'outcome',
  'detailsSha256', 'previousEventSha256']);
function digest(value, code) { guard(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value), code); }
function validateEventData(event, withHash) {
  exactData(event, withHash ? EVENT_KEYS.concat('eventSha256') : EVENT_KEYS);
  guard(event.schemaVersion === '2.0.0', 'INVALID_EVENT_SCHEMA_VERSION');
  guard(typeof event.sequence === 'number' && Number.isSafeInteger(event.sequence) && event.sequence >= 1, 'INVALID_EVENT_SEQUENCE');
  guard(EVENT_TYPES.includes(event.eventType), 'INVALID_EVENT_TYPE');
  const completion = ['FINAL_ATTESTATION', 'CHECKPOINT'].includes(event.eventType) && event.stage === 'all-completed';
  guard(STAGES.includes(event.stage) || completion, 'INVALID_EVENT_STAGE');
  guard(typeof event.authorizationId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(event.authorizationId), 'INVALID_AUTHORIZATION_ID');
  guard(event.runId === FROZEN_IDENTITY.runId, 'RUN_ID_MISMATCH');
  guard(event.database === FROZEN_IDENTITY.database, 'DATABASE_MISMATCH');
  guard(!PROTECTED_DATABASES.includes(event.database), 'PROTECTED_DATABASE_FORBIDDEN');
  for (const pair of [['manifestSha256', 'INVALID_MANIFEST_HASH_FORMAT'], ['signedHandoffSha256', 'INVALID_HANDOFF_HASH_FORMAT'],
    ['detailsSha256', 'INVALID_DETAILS_HASH_FORMAT'], ['previousEventSha256', 'INVALID_PREVIOUS_EVENT_HASH_FORMAT']]) digest(event[pair[0]], pair[1]);
  if (withHash) digest(event.eventSha256, 'INVALID_EVENT_HASH_FORMAT');
  guard(OUTCOMES.includes(event.outcome), 'INVALID_OUTCOME');
  if (event.eventType === 'RESULT') guard(event.outcome === 'SUCCESS' || event.outcome === 'FAILURE', 'RESULT_REQUIRES_TERMINAL_OUTCOME');
  else guard(event.outcome === 'NONE', 'NON_RESULT_EVENT_OUTCOME_MUST_BE_NONE');
  // Preserve both previously accepted valid UTC spellings without normalizing
  // signed bytes: YYYY-MM-DDTHH:mm:ssZ or YYYY-MM-DDTHH:mm:ss.sssZ.
  guard(typeof event.timestamp === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(event.timestamp), 'INVALID_TIMESTAMP_FORMAT');
  const ms = Date.parse(event.timestamp);
  guard(Number.isFinite(ms), 'INVALID_TIMESTAMP_PARSE');
  const expected = event.timestamp.length === 20 ? event.timestamp.slice(0, -1) + '.000Z' : event.timestamp;
  guard(new Date(ms).toISOString() === expected, 'INVALID_TIMESTAMP_CALENDAR');
}
function hashEventData(event) {
  const payload = Object.create(null);
  for (let i = 0; i < EVENT_KEYS.length; i++) payload[EVENT_KEYS[i]] = event[EVENT_KEYS[i]];
  return hash(Buffer.from(serialize(payload), 'utf8'));
}
// Fixture construction accepts exactly the hashless event schema; an existing
// eventSha256 may also be supplied, but must be well formed. No circular call.
function computeEventHash(event) {
  const data = snapshot(event, LIMITS.eventBytes);
  const withHash = data !== null && typeof data === 'object' && own(data, 'eventSha256');
  validateEventData(data, withHash);
  return hashEventData(data);
}
function validateEventSnapshot(event) {
  // Per-event budget is enforced independently of the whole-chain budget.
  const encoded = serialize(event);
  guard(Buffer.byteLength(encoded, 'utf8') <= LIMITS.eventBytes, 'EVENT_BYTE_LIMIT');
  validateEventData(event, true);
  guard(event.eventSha256 === hashEventData(event), 'EVENT_HASH_MISMATCH');
  return event;
}
function validateEvent(event) {
  return validateEventSnapshot(snapshot(event, LIMITS.eventBytes));
}
/** Pure simulation only. Hashes and SUCCESS records are not external proof.
 * Recovery/resume and completion deliberately remain blocked until a separately
 * reviewed trusted verifier and durable witness are available. No callbacks or
 * caller boolean flags may stand in for those boundaries.
 */
function validateContext(context) {
  context = snapshot(context);
  exactData(context, ['expectedManifestSha256', 'expectedSignedHandoffSha256']);
  for (const value of Object.values(context)) {
    guard(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value), 'INVALID_EXPECTED_HASH');
  }
  return context;
}

// One reducer is used by every public chain/recovery/completion entry point.
function reduceEvents(events, context) {
  context = validateContext(context);
  events = snapshot(events, LIMITS.aggregateBytes, LIMITS.chainLength);
  guard(Array.isArray(events), 'INVALID_EVENT_CHAIN');
  const protocol = ['INTENT', 'CONSUMED', 'ACTION_STARTED', 'RESULT', 'CHECKPOINT'];
  const checkpointStates = [STATES.PREPROVISIONED_VERIFIED, STATES.DISPOSABLE_INITIALIZED, STATES.REGRESSIONS_EXECUTED];
  let previous = GENESIS_EVENT_PREDECESSOR, stageIndex = 0, step = 0;
  let activeAuthorization = null, state = STATES.UNPROVISIONED, lastTime = -Infinity;
  const consumed = new Set();
  for (let index = 0; index < events.length; index++) {
    guard(Object.hasOwn(events, index), 'SPARSE_EVENT_CHAIN');
    const event = validateEventSnapshot(events[index]);
    guard(event.sequence === index + 1, 'EVENT_SEQUENCE_GAP');
    guard(event.previousEventSha256 === previous, 'BROKEN_EVENT_HASH_CHAIN');
    guard(event.manifestSha256 === context.expectedManifestSha256, 'EVENT_MANIFEST_HASH_MISMATCH');
    guard(event.signedHandoffSha256 === context.expectedSignedHandoffSha256, 'EVENT_HANDOFF_HASH_MISMATCH');
    const time = Date.parse(event.timestamp);
    guard(time >= lastTime, 'EVENT_TIME_REGRESSION');
    lastTime = time;
    // Never discard failure history or choose an arbitrary recovery target.
    if (event.eventType === 'RECOVERY_DECISION') {
      throw new Refusal('RECOVERY_AUTHORIZATION_VERIFIER_REQUIRED');
    }
    guard(state !== STATES.FAILED, 'CANNOT_TRANSITION_FROM_FAILED_STATE');
    if (stageIndex === STAGES.length) {
      guard(event.eventType === 'FINAL_ATTESTATION' && event.stage === 'all-completed', 'FINAL_ATTESTATION_REQUIRED');
      guard(event.authorizationId === activeAuthorization, 'AUTHORIZATION_MISMATCH');
      throw new Refusal('EXTERNAL_ATTESTATION_VERIFIER_REQUIRED');
    }
    guard(event.stage === STAGES[stageIndex], 'INVALID_STAGE_ORDER');
    guard(event.eventType === protocol[step], 'INVALID_EVENT_ORDER');
    if (step === 0) {
      guard(!consumed.has(event.authorizationId), 'DUPLICATE_AUTHORIZATION_CONSUMPTION');
      activeAuthorization = event.authorizationId;
    }
    guard(event.authorizationId === activeAuthorization, 'AUTHORIZATION_MISMATCH');
    if (step === 1) {
      guard(!consumed.has(activeAuthorization), 'DUPLICATE_AUTHORIZATION_CONSUMPTION');
      consumed.add(activeAuthorization);
    }
    if (step === 3 && event.outcome === 'FAILURE') {
      state = STATES.FAILED;
    } else if (step === 4) {
      state = checkpointStates[stageIndex++];
      step = -1;
    }
    previous = event.eventSha256;
    step++;
  }
  return { valid: true, eventCount: events.length, finalEventSha256: previous,
    lastEvent: events.length ? events[events.length - 1] : null,
    currentState: state, stageIndex, step, consumedAuthorizations: [...consumed],
    simulationOnly: true, externallyVerified: false };
}

function validateEventChain(events, context) {
  const result = reduceEvents(events, context);
  guard(result.eventCount > 0, 'EMPTY_OR_INVALID_EVENT_CHAIN');
  return result;
}

// Compatibility wrapper requires the complete prefix, never a state assertion
// plus flags. It returns only the state derived from the same strict reducer.
function transitionState(currentState, event, context) {
  guard(Object.values(STATES).includes(currentState), 'INVALID_CURRENT_STATE');
  guard(currentState !== STATES.COMPLETE, 'CANNOT_TRANSITION_FROM_COMPLETE_STATE');
  context = snapshot(context);
  exactData(context, ['expectedManifestSha256', 'expectedSignedHandoffSha256', 'priorEvents']);
  guard(Array.isArray(context.priorEvents) && context.priorEvents.length < LIMITS.chainLength, 'ARRAY_LENGTH_LIMIT');
  event = snapshot(event, LIMITS.eventBytes);
  const policy = { expectedManifestSha256: context.expectedManifestSha256,
    expectedSignedHandoffSha256: context.expectedSignedHandoffSha256 };
  const before = reduceEvents(context.priorEvents, policy);
  guard(before.currentState === currentState, 'STATE_PREFIX_MISMATCH');
  const combined = new Array(context.priorEvents.length + 1);
  for (let i = 0; i < context.priorEvents.length; i++) combined[i] = context.priorEvents[i];
  combined[combined.length - 1] = event;
  return reduceEvents(combined, policy).currentState;
}

function evaluateRecovery(events, context) {
  const reduced = reduceEvents(events, context);
  const last = reduced.lastEvent;
  const result = { ...reduced, requiresFreshAuthorization: true };
  if (!last || last.eventType === 'INTENT') {
    return { ...result, classification: 'SAFE_TO_REQUEST_NEW_AUTHORIZATION', pendingStage: last?.stage ?? null };
  }
  if (reduced.currentState === STATES.FAILED) {
    return { ...result, classification: 'FAILED', failedStage: last.stage };
  }
  if (last.eventType === 'CHECKPOINT') {
    return { ...result, classification: reduced.stageIndex === 3 ? 'AWAITING_FINAL_ATTESTATION' : 'STAGE_CHECKPOINTED_AWAITING_NEXT_STAGE',
      completedStage: last.stage };
  }
  return { ...result, classification: 'RECOVERY_REQUIRED', currentState: STATES.RECOVERY_REQUIRED,
    burnedAuthorizationId: last.authorizationId, stage: last.stage };
}

function evaluateRunCompletion(events, context) {
  const recovery = evaluateRecovery(events, context);
  // No authenticated verifier/witness is implemented in this source-only model.
  return { ...recovery, isComplete: false, reason: 'EXTERNAL_ATTESTATION_VERIFIER_REQUIRED' };
}

module.exports = {
  LIMITS, FROZEN_IDENTITY, PROTECTED_DATABASES, STATES, EVENT_TYPES, STAGES, OUTCOMES,
  GENESIS_EVENT_PREDECESSOR, Refusal, guard, hash, exact, canonicalizeJCS,
  computeEventHash, validateEvent, validateContext, reduceEvents, validateEventChain,
  transitionState, evaluateRecovery, evaluateRunCompletion,
};
