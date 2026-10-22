'use strict';
// Phase 7Q-3: inert structural specification. No I/O, clocks, environment,
// enrollment, signing, native code, execution dispatch or persistent state.
const crypto = require('node:crypto');
const { types } = require('node:util');
const VERSION = '3.0.0';
// Local validator API only: no change to any hash-covered protocol schema.
const VALIDATION_CONTEXT_VERSION = '1.0.0';
const DOMAINS = Object.freeze({ event: 'JAAZEX:4E-2C:EVENT:V3',
  broker: 'JAAZEX:4E-2C:BROKER:V3', witness: 'JAAZEX:4E-2C:WITNESS:V3',
  receipt: 'JAAZEX:4E-2C:WITNESS-RECEIPT:V3' });
const IDENTITY = Object.freeze({ runId: '1792179308882-0cd49418',
  database: 'jaazex_erp_test_1792179308882_0cd49418', cluster: '7693253845535830348',
  host: '127.0.0.1', port: 5432, major: 16,
  ownerRole: 'jzx_family_m_1792179308882_0cd49418',
  runtimeRole: 'jzx_family_r_1792179308882_0cd49418',
  observerRole: 'jzx_family_o_1792179308882_0cd49418' });
const LIMITS = Object.freeze({ successEvents: 17, reservedRecoveryEvents: 4,
  historyEvents: 21, recoveryEnabled: false, depth: 16, arrayLength: 128,
  properties: 64, stringLength: 4096, nodes: 8192, bytes: 262144, eventBytes: 8192 });
const GENESIS = '0'.repeat(64);
const STAGES = Object.freeze(['verify-preprovisioned', 'initialize-disposable', 'execute-regressions']);
const STEPS = Object.freeze(['INTENT', 'CONSUMED', 'ACTION_STARTED', 'RESULT', 'CHECKPOINT']);
const EVENT_KEYS = Object.freeze(['schemaVersion', 'sequence', 'eventType', 'stage', 'authorizationId',
  'runId', 'database', 'manifestSha256', 'signedHandoffSha256', 'timestamp', 'outcome',
  'detailsSha256', 'previousEventSha256', 'eventSha256']);
const iterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator).value;
class Refusal extends Error { constructor(code) { super(code); this.code = code; } }
function requireThat(ok, code) { if (!ok) throw new Refusal(code); }
function structural(extra = {}) {
  return Object.freeze({ ...extra, structurallyValid: true, authenticated: false,
    actionAuthorized: false, completionAuthorized: false, simulationOnly: true });
}
// This is not a sandbox for already executing hostile code or patched intrinsics.
// Node's proxy check precedes reflection; no object coercion, getter, iterator or
// toJSON hook is used. Reflect.ownKeys must allocate before key-count rejection.
function snapshot(value, maxBytes = LIMITS.bytes) {
  let bytes = 0, nodes = 0; const active = new WeakSet();
  function charge(n) { bytes += n; requireThat(bytes <= maxBytes, 'BYTE_LIMIT'); }
  function string(s) {
    requireThat(s.length <= LIMITS.stringLength, 'STRING_LIMIT'); charge(2 + s.length * 6);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) { const next = s.charCodeAt(++i); requireThat(next >= 0xdc00 && next <= 0xdfff, 'LONE_SURROGATE'); }
      else requireThat(c < 0xdc00 || c > 0xdfff, 'LONE_SURROGATE');
    }
    return s;
  }
  function copy(v, depth) {
    requireThat(depth <= LIMITS.depth, 'DEPTH_LIMIT'); requireThat(++nodes <= LIMITS.nodes, 'NODE_LIMIT');
    if (v === null || typeof v === 'boolean') { charge(5); return v; }
    if (typeof v === 'number') { requireThat(Number.isFinite(v), 'NONFINITE_NUMBER'); charge(25); return v; }
    if (typeof v === 'string') return string(v);
    requireThat(typeof v === 'object', 'UNSUPPORTED_TYPE');
    requireThat(!types.isProxy(v), 'PROXY_FORBIDDEN'); requireThat(!active.has(v), 'CYCLE_FORBIDDEN');
    active.add(v); const proto = Object.getPrototypeOf(v); let result;
    if (Array.isArray(v)) {
      requireThat(proto === Array.prototype, 'ARRAY_PROTOTYPE');
      const it = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
      requireThat(it && Object.hasOwn(it, 'value') && it.value === iterator, 'ARRAY_ITERATOR');
      const d = Object.getOwnPropertyDescriptor(v, 'length');
      requireThat(d && Object.hasOwn(d, 'value') && Number.isSafeInteger(d.value) && d.value >= 0 && d.value <= LIMITS.arrayLength, 'ARRAY_LIMIT');
      const keys = Reflect.ownKeys(v); requireThat(keys.length === d.value + 1, 'ARRAY_SHAPE');
      result = new Array(d.value); charge(2 + d.value);
      for (let i = 0; i < d.value; i++) {
        const item = Object.getOwnPropertyDescriptor(v, String(i));
        requireThat(item && Object.hasOwn(item, 'value') && item.enumerable, 'ACCESSOR_OR_HOLE');
        Object.defineProperty(result, String(i), { value: copy(item.value, depth + 1), enumerable: true });
      }
    } else {
      requireThat(proto === null || proto === Object.prototype, 'OBJECT_PROTOTYPE');
      const keys = Reflect.ownKeys(v); requireThat(keys.length <= LIMITS.properties, 'PROPERTY_LIMIT');
      result = Object.create(null); charge(2 + keys.length * 2);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]; requireThat(typeof key === 'string', 'SYMBOL_FORBIDDEN'); string(key);
        const d = Object.getOwnPropertyDescriptor(v, key);
        requireThat(d && Object.hasOwn(d, 'value') && d.enumerable, 'ACCESSOR_FORBIDDEN');
        Object.defineProperty(result, key, { value: copy(d.value, depth + 1), enumerable: true });
      }
    }
    active.delete(v); return Object.freeze(result);
  }
  try { return copy(value, 0); } catch (error) { if (error instanceof Refusal) throw error; throw new Refusal('INSPECTION_FAILED'); }
}
function exact(v, keys) {
  requireThat(v && typeof v === 'object' && !Array.isArray(v), 'SCHEMA');
  const actual = Object.keys(v).sort(), expected = keys.slice().sort();
  requireThat(actual.length === expected.length && actual.every((key, i) => key === expected[i]), 'SCHEMA');
}
function text(v) { requireThat(typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(v), 'TEXT'); }
function digest(v) { requireThat(typeof v === 'string' && /^[a-f0-9]{64}$/.test(v), 'DIGEST'); }
function uuid(v) { requireThat(typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v), 'UUID'); }
function integer(v, min, max) { requireThat(typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max, 'INTEGER'); }
function oid(v) { requireThat(typeof v === 'string' && /^[1-9][0-9]{0,9}$/.test(v) && BigInt(v) <= 4294967295n, 'OID'); }
function timestamp(v) {
  requireThat(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v), 'UTC_TIMESTAMP');
  const ms = Date.parse(v); requireThat(Number.isFinite(ms) && new Date(ms).toISOString() === v, 'UTC_TIMESTAMP');
}
function serialize(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) { let s = '['; for (let i = 0; i < v.length; i++) s += (i ? ',' : '') + serialize(v[i]); return s + ']'; }
  const keys = Object.keys(v).sort(); let s = '{';
  for (let i = 0; i < keys.length; i++) s += (i ? ',' : '') + JSON.stringify(keys[i]) + ':' + serialize(v[keys[i]]);
  return s + '}';
}
function canonicalize(value) { return serialize(snapshot(value)); }
function sha(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }
const ID_KEYS = Object.freeze(Object.keys(IDENTITY).concat(['databaseOid', 'ownerOid', 'runtimeOid', 'observerOid', 'manifestSha256', 'signedHandoffSha256']));
function identityData(v) {
  exact(v, ID_KEYS);
  for (const key of Object.keys(IDENTITY)) requireThat(v[key] === IDENTITY[key], 'FROZEN_IDENTITY');
  for (const key of ['databaseOid', 'ownerOid', 'runtimeOid', 'observerOid']) oid(v[key]);
  requireThat(new Set([v.ownerOid, v.runtimeOid, v.observerOid]).size === 3, 'ROLE_OID_COLLISION');
  // Database and role OIDs belong to different catalogs; cross-catalog equality
  // is not itself an ownership violation. No real OID is invented here.
  digest(v.manifestSha256); digest(v.signedHandoffSha256);
}
function validateIdentity(value) { const v = snapshot(value); identityData(v); return structural(); }
function sameIdentity(a, b) { identityData(a); identityData(b); requireThat(serialize(a) === serialize(b), 'IDENTITY_BINDING'); }
function position(sequence, stage, eventType) {
  requireThat(eventType !== 'RECOVERY_DECISION', 'RECOVERY_UNSUPPORTED');
  integer(sequence, 1, LIMITS.successEvents);
  const i = sequence - 1;
  requireThat(stage === (i < 15 ? STAGES[Math.floor(i / 5)] : 'all-completed') &&
    eventType === (i < 15 ? STEPS[i % 5] : i === 15 ? 'FINAL_ATTESTATION' : 'FINAL_CHECKPOINT'), 'PROGRESSION');
}
function eventData(v, withHash, identity) {
  exact(v, withHash ? EVENT_KEYS : EVENT_KEYS.slice(0, -1));
  requireThat(v.schemaVersion === VERSION, 'VERSION');
  requireThat(v.runId === identity.runId && v.database === identity.database, 'EVENT_IDENTITY');
  requireThat(v.manifestSha256 === identity.manifestSha256 && v.signedHandoffSha256 === identity.signedHandoffSha256, 'EVENT_BINDING');
  position(v.sequence, v.stage, v.eventType); uuid(v.authorizationId); timestamp(v.timestamp);
  digest(v.manifestSha256); digest(v.signedHandoffSha256); digest(v.detailsSha256); digest(v.previousEventSha256);
  requireThat(v.sequence === 1 ? v.previousEventSha256 === GENESIS : v.previousEventSha256 !== GENESIS, 'PREDECESSOR');
  if (withHash) digest(v.eventSha256);
  requireThat(v.eventType !== 'RECOVERY_DECISION', 'RECOVERY_UNSUPPORTED');
  requireThat(STEPS.includes(v.eventType) || ['FINAL_ATTESTATION', 'FINAL_CHECKPOINT'].includes(v.eventType), 'EVENT_TYPE');
  const final = ['FINAL_ATTESTATION', 'FINAL_CHECKPOINT'].includes(v.eventType);
  requireThat(final ? v.stage === 'all-completed' : STAGES.includes(v.stage), 'EVENT_STAGE');
  requireThat(v.eventType === 'RESULT' ? ['SUCCESS', 'FAILURE'].includes(v.outcome) : v.outcome === 'NONE', 'OUTCOME');
}
function eventHash(v) {
  const payload = Object.create(null); for (let i = 0; i < EVENT_KEYS.length - 1; i++) payload[EVENT_KEYS[i]] = v[EVENT_KEYS[i]];
  return sha(Buffer.from(DOMAINS.event + '\n' + serialize(payload), 'utf8'));
}
function computeEventHash(value, expectedIdentity) {
  const v = snapshot(value, LIMITS.eventBytes), id = snapshot(expectedIdentity); identityData(id);
  const withHash = v !== null && typeof v === 'object' && Object.hasOwn(v, 'eventSha256');
  eventData(v, withHash, id); return eventHash(v);
}
function validateEvent(value, expectedIdentity, predecessorHistory) {
  const v = snapshot(value, LIMITS.eventBytes), id = snapshot(expectedIdentity); identityData(id);
  eventData(v, true, id); requireThat(v.eventSha256 === eventHash(v), 'EVENT_HASH');
  transition(v, snapshot(predecessorHistory), id); return structural();
}
function validateHistory(value, expectedIdentity) {
  const events = snapshot(value), id = snapshot(expectedIdentity); identityData(id);
  return historyData(events, id);
}
function historyData(events, id) {
  requireThat(Array.isArray(events) && events.length >= 1 && events.length <= LIMITS.historyEvents, 'HISTORY_LENGTH');
  let previous = GENESIS, lastTime = -Infinity; const consumed = new Set(); let active;
  for (let i = 0; i < events.length; i++) {
    const v = events[i]; requireThat(Buffer.byteLength(serialize(v), 'utf8') <= LIMITS.eventBytes, 'EVENT_BYTES');
    eventData(v, true, id); requireThat(v.eventSha256 === eventHash(v), 'EVENT_HASH');
    requireThat(v.sequence === i + 1, 'SEQUENCE'); requireThat(v.previousEventSha256 === previous, 'PREDECESSOR');
    requireThat(Date.parse(v.timestamp) >= lastTime, 'TIME_ORDER'); lastTime = Date.parse(v.timestamp);
    requireThat(i < LIMITS.successEvents, 'EXTRA_EVENTS');
    const stageIndex = Math.floor(i / 5), step = i % 5;
    if (i < 15) {
      requireThat(v.stage === STAGES[stageIndex] && v.eventType === STEPS[step], 'PROGRESSION');
      if (step === 0) { requireThat(!consumed.has(v.authorizationId), 'AUTHORIZATION_REPLAY'); active = v.authorizationId; }
      requireThat(v.authorizationId === active, 'AUTHORIZATION_BINDING');
      if (step === 1) consumed.add(active);
      requireThat(v.outcome !== 'FAILURE', 'FAILED_HISTORY');
    } else {
      requireThat(v.stage === 'all-completed' && v.eventType === (i === 15 ? 'FINAL_ATTESTATION' : 'FINAL_CHECKPOINT'), 'PROGRESSION');
      requireThat(v.authorizationId === active, 'AUTHORIZATION_BINDING');
    }
    previous = v.eventSha256;
  }
  return structural({ protocolSequenceComplete: events.length === 17, eventCount: events.length, head: previous });
}
// Full bounded prefixes are explicit local consistency context, never proof of
// authentication, witnessing, freshness or durable persistence. Final events
// retain the third stage's authorization ID; no new final-stage authority exists.
function prefixData(prefix, id) {
  requireThat(Array.isArray(prefix) && prefix.length <= LIMITS.successEvents, 'PREDECESSOR_CONTEXT');
  if (prefix.length) historyData(prefix, id);
}
function transition(event, prefix, id) {
  prefixData(prefix, id);
  requireThat(prefix.length === event.sequence - 1, 'PREDECESSOR_CONTEXT');
  historyData(prefix.concat([event]), id);
}

// Declarative metadata is a specification, not an operational capability.
// A future broker may hold GENERIC_WRITE to satisfy FlushFileBuffers. Its
// append-only interface is software policy, not OS-enforced append-only
// authority. An independently trusted external witness must detect rewriting.
function operation(capability, role, inputs, outputs, preconditions, postconditions, failures) {
  return { capability, role, inputFields: inputs, outputFields: outputs,
    preconditions, postconditions, failureCodes: failures,
    invariants: ['no raw handles', 'no authority from structural validation', 'no automatic repair/retry/cleanup'] };
}
const BROKER = snapshot({
  createJournal: operation('enrollment', 'enrollment', ['artifactId'], ['capabilityId'], ['explicit external enrollment', 'destination absent'], ['exclusive creation; ACL/identity inspected'], ['EXISTS', 'ACL', 'IDENTITY']),
  openExistingJournal: operation('reader', 'observer', ['artifactId'], ['capabilityId'], ['enrolled identity exists'], ['opened object verified; no creation'], ['NOT_FOUND', 'IDENTITY']),
  verifyIdentity: operation('reader', 'observer', ['capabilityId'], ['identityDigest'], ['pinned live handle'], ['identity evidence returned'], ['IDENTITY_CHANGED']),
  acquireWriterLock: operation('writer', 'broker', ['capabilityId'], ['leaseId'], ['broker owns write-capable handle'], ['exclusive lease held'], ['BUSY', 'LOCK_FAILED']),
  readVerifiedPrefix: operation('reader', 'observer', ['capabilityId', 'expectedHead'], ['head', 'sequence'], ['witness head supplied'], ['bounded prefix reconciled'], ['TORN_RECORD', 'HEAD_CONFLICT']),
  appendEvent: operation('writer', 'broker', ['capabilityId', 'expectedHead', 'event'], ['pendingHead', 'pendingSequence'], ['lease and legal predecessor'], ['locally written only; not dispatched'], ['HEAD_CONFLICT', 'SHORT_WRITE']),
  flushEvent: operation('writer', 'broker', ['capabilityId', 'pendingHead', 'pendingSequence'], ['localFlushId'], ['exact pending append'], ['locally flushed only; witness still required'], ['FLUSH_FAILED']),
  releaseWriterLock: operation('writer', 'broker', ['capabilityId', 'leaseId'], ['releasedLeaseId'], ['exact lock range and lease'], ['lease invalidated'], ['UNLOCK_FAILED']),
  closeJournal: operation('reader', 'observer', ['capabilityId'], ['closedCapabilityId'], ['no implicit commit'], ['handle closed; uncertainty retained'], ['CLOSE_FAILED', 'PENDING_UNCERTAINTY'])
});
const WITNESS = snapshot({
  getSignedHead: operation('witness-reader', 'observer', ['nonce'], ['receipt'], ['independent witness authentication'], ['fresh signed head'], ['UNAVAILABLE']),
  compareAndSwapHead: operation('witness-writer', 'broker', ['nonce', 'expectedHead', 'event'], ['receipt'], ['exact head and legal transition'], ['durable CAS or conflict'], ['HEAD_CONFLICT']),
  recordConsumption: operation('witness-writer', 'broker', ['nonce', 'expectedHead', 'event', 'authorizationDigest'], ['receipt'], ['independently authenticated authorization'], ['authorization durably burned'], ['REPLAY', 'UNTRUSTED']),
  recordActionStart: operation('executor', 'executor', ['nonce', 'expectedHead', 'event', 'consumptionReceiptId'], ['receipt'], ['witnessed consumption'], ['start durably committed'], ['MISSING_CONSUMPTION']),
  recordCheckpoint: operation('witness-writer', 'broker', ['nonce', 'expectedHead', 'event', 'resultEvidenceDigest'], ['receipt'], ['independent result reconciliation'], ['stage checkpoint committed'], ['EVIDENCE_INVALID']),
  verifyReceipt: operation('witness-reader', 'observer', ['nonce', 'receipt'], ['receipt'], ['independently enrolled witness key'], ['signature and freshness checked externally'], ['UNTRUSTED']),
  freezeCompletedRun: operation('observer', 'observer', ['nonce', 'expectedHead', 'event', 'attestationDigest'], ['receipt'], ['independent final attestation'], ['run terminal; no reuse'], ['ATTESTATION_INVALID'])
});
const RECEIPT_KEYS = Object.freeze(['protocolVersion', 'domain', 'witnessIdentity', 'keyId', 'identity', 'sequence', 'previousHead', 'currentHead',
  'stage', 'eventType', 'authorizationId', 'trustVersion', 'revocationEpoch', 'nonce', 'receiptId', 'issuedAt', 'signatureAlgorithm', 'signature']);
function receiptData(v, expected) {
  exact(v, RECEIPT_KEYS); requireThat(v.protocolVersion === VERSION && v.domain === DOMAINS.receipt, 'VERSION_DOMAIN');
  sameIdentity(v.identity, expected.identity); requireThat(v.nonce === expected.nonce, 'NONCE_BINDING');
  text(v.witnessIdentity); text(v.keyId); integer(v.sequence, 0, LIMITS.successEvents);
  digest(v.previousHead); digest(v.currentHead); uuid(v.authorizationId); uuid(v.nonce); uuid(v.receiptId);
  integer(v.trustVersion, 1, Number.MAX_SAFE_INTEGER); integer(v.revocationEpoch, 0, Number.MAX_SAFE_INTEGER); timestamp(v.issuedAt);
  requireThat(v.signatureAlgorithm === 'Ed25519' && typeof v.signature === 'string' && /^[a-f0-9]{128}$/.test(v.signature), 'SIGNATURE_SHAPE');
  if (v.sequence === 0) requireThat(v.previousHead === GENESIS && v.currentHead === GENESIS && v.stage === 'genesis' && v.eventType === 'GENESIS', 'GENESIS_RECEIPT');
  else {
    position(v.sequence, v.stage, v.eventType);
    requireThat(v.sequence === 1 ? v.previousHead === GENESIS : v.previousHead !== GENESIS, 'PREDECESSOR');
    requireThat(v.currentHead !== GENESIS, 'RECEIPT_HEAD');
  }
}
function receiptPrefix(v, prefix, id) {
  prefixData(prefix, id);
  requireThat(prefix.length === Math.max(0, v.sequence - 1), 'PREDECESSOR_CONTEXT');
  if (v.sequence > 1) {
    const prior = prefix[prefix.length - 1];
    requireThat(v.previousHead === prior.eventSha256, 'PREDECESSOR');
    requireThat(Date.parse(v.issuedAt) >= Date.parse(prior.timestamp), 'TIME_ORDER');
    if (v.sequence > 15 || (v.sequence - 1) % 5 !== 0)
      requireThat(v.authorizationId === prior.authorizationId, 'AUTHORIZATION_BINDING');
    else for (const event of prefix) requireThat(v.authorizationId !== event.authorizationId, 'AUTHORIZATION_REPLAY');
  }
}
function validateReceipt(value, expectations) {
  const v = snapshot(value), expected = snapshot(expectations); exact(expected, ['identity', 'nonce', 'predecessorHistory']); uuid(expected.nonce);
  receiptData(v, expected); receiptPrefix(v, expected.predecessorHistory, expected.identity);
  return structural({ signatureAuthenticated: false, freshnessVerified: false });
}
function field(key, value, id) {
  if (key === 'event') { eventData(value, true, id); requireThat(value.eventSha256 === eventHash(value), 'EVENT_HASH'); }
  else if (key === 'pendingSequence' || key === 'sequence') integer(value, 0, LIMITS.historyEvents);
  else if (/Head$|Digest$|^head$/.test(key)) digest(value);
  else uuid(value);
}
function definition(table, name) { requireThat(typeof name === 'string' && Object.hasOwn(table, name), 'OPERATION'); return table[name]; }
function requestData(v, table, domain, prefix) {
  exact(v, ['protocolVersion', 'domain', 'operation', 'callerRole', 'capabilityType', 'identity', 'requestId', 'parameters']);
  requireThat(v.protocolVersion === VERSION && v.domain === domain, 'VERSION_DOMAIN'); identityData(v.identity); uuid(v.requestId);
  const spec = definition(table, v.operation);
  requireThat(v.callerRole === spec.role && v.capabilityType === spec.capability, 'ROLE_CAPABILITY'); exact(v.parameters, spec.inputFields);
  prefixData(prefix, v.identity);
  for (const key of spec.inputFields) {
    if (key === 'receipt') {
      receiptData(v.parameters.receipt, { identity: v.identity, nonce: v.parameters.nonce });
      receiptPrefix(v.parameters.receipt, prefix, v.identity);
    }
    else field(key, v.parameters[key], v.identity);
  }
  const event = v.parameters.event;
  if (event) {
    if (v.operation === 'appendEvent' || table === WITNESS) requireThat(event.previousEventSha256 === v.parameters.expectedHead, 'PREDECESSOR');
    const required = { recordConsumption: 'CONSUMED', recordActionStart: 'ACTION_STARTED', recordCheckpoint: 'CHECKPOINT', freezeCompletedRun: 'FINAL_CHECKPOINT' };
    if (required[v.operation]) requireThat(event.eventType === required[v.operation], 'OPERATION_EVENT');
    transition(event, prefix, v.identity);
  }
}
function validateBrokerRequest(value, predecessorHistory) { requestData(snapshot(value), BROKER, DOMAINS.broker, snapshot(predecessorHistory)); return structural(); }
function validateWitnessRequest(value, predecessorHistory) { requestData(snapshot(value), WITNESS, DOMAINS.witness, snapshot(predecessorHistory)); return structural(); }
const RECEIPT_EXPECTATION_KEYS = Object.freeze(['witnessIdentity', 'keyId', 'trustVersion', 'revocationEpoch',
  'sequence', 'previousHead', 'currentHead', 'stage', 'eventType', 'authorizationId']);
function receiptExpectation(v) {
  exact(v, RECEIPT_EXPECTATION_KEYS); text(v.witnessIdentity); text(v.keyId);
  integer(v.trustVersion, 1, Number.MAX_SAFE_INTEGER); integer(v.revocationEpoch, 0, Number.MAX_SAFE_INTEGER);
  integer(v.sequence, 0, LIMITS.successEvents); digest(v.previousHead); digest(v.currentHead); uuid(v.authorizationId);
  if (v.sequence === 0) requireThat(v.stage === 'genesis' && v.eventType === 'GENESIS' && v.previousHead === GENESIS && v.currentHead === GENESIS, 'GENESIS_RECEIPT');
  else position(v.sequence, v.stage, v.eventType);
}
// Independently supplied context is mandatory. It is not signed protocol data
// and must never be synthesized from the candidate output by a future caller.
// Matching expectations proves only structural correlation, never trust.
function validateOperationOutput(value, family, expectedIdentity, expectedContext) {
  const v = snapshot(value), id = snapshot(expectedIdentity); identityData(id);
  requireThat(family === 'broker' || family === 'witness', 'FAMILY');
  const context = snapshot(expectedContext);
  exact(context, ['contextVersion', 'request', 'predecessorHistory', 'receiptExpectation']);
  requireThat(context.contextVersion === VALIDATION_CONTEXT_VERSION, 'CONTEXT_VERSION');
  const request = context.request, table = family === 'broker' ? BROKER : WITNESS;
  requestData(request, table, DOMAINS[family], context.predecessorHistory); sameIdentity(request.identity, id);
  exact(v, ['protocolVersion', 'domain', 'operation', 'identity', 'requestId', 'status', 'data']);
  requireThat(v.protocolVersion === VERSION && v.domain === DOMAINS[family], 'VERSION_DOMAIN');
  sameIdentity(v.identity, id); uuid(v.requestId); requireThat(v.status === 'STRUCTURAL_ONLY', 'OUTPUT_STATUS');
  requireThat(v.operation === request.operation && v.requestId === request.requestId, 'REQUEST_BINDING');
  const spec = definition(table, v.operation); exact(v.data, spec.outputFields);
  if (family === 'witness') receiptExpectation(context.receiptExpectation);
  else requireThat(context.receiptExpectation === null, 'RECEIPT_EXPECTATION');
  for (const key of spec.outputFields) {
    if (key === 'receipt') {
      const receipt = v.data.receipt;
      // receiptData checks the container and exact schema BEFORE any dereference.
      receiptData(receipt, { identity: id, nonce: request.parameters.nonce });
      receiptPrefix(receipt, context.predecessorHistory, id);
      for (const name of RECEIPT_EXPECTATION_KEYS)
        requireThat(receipt[name] === context.receiptExpectation[name], 'RECEIPT_BINDING');
      const event = request.parameters.event;
      if (event) {
        for (const name of ['sequence', 'stage', 'eventType', 'authorizationId'])
          requireThat(receipt[name] === event[name], 'EVENT_RECEIPT_BINDING');
        requireThat(receipt.previousHead === event.previousEventSha256 && receipt.currentHead === event.eventSha256, 'EVENT_RECEIPT_BINDING');
        requireThat(Date.parse(receipt.issuedAt) >= Date.parse(event.timestamp), 'TIME_ORDER');
      }
      if (request.operation === 'verifyReceipt')
        requireThat(serialize(receipt) === serialize(request.parameters.receipt), 'RECEIPT_BINDING');
    }
    else field(key, v.data[key], id);
  }
  const p = request.parameters;
  if (request.operation === 'appendEvent') requireThat(v.data.pendingHead === p.event.eventSha256 && v.data.pendingSequence === p.event.sequence, 'OUTPUT_HEAD');
  if (request.operation === 'readVerifiedPrefix') {
    const prefix = context.predecessorHistory, head = prefix.length ? prefix[prefix.length - 1].eventSha256 : GENESIS;
    requireThat(v.data.head === p.expectedHead && v.data.head === head && v.data.sequence === prefix.length, 'OUTPUT_HEAD');
  }
  if (request.operation === 'verifyIdentity') requireThat(v.data.identityDigest === sha(Buffer.from(serialize(id), 'utf8')), 'IDENTITY_DIGEST');
  if (request.operation === 'releaseWriterLock') requireThat(v.data.releasedLeaseId === p.leaseId, 'LEASE_BINDING');
  if (request.operation === 'closeJournal') requireThat(v.data.closedCapabilityId === p.capabilityId, 'CAPABILITY_BINDING');
  return structural();
}
const BLOCKED = Object.freeze(['createJournal', 'openExistingJournal', 'verifyIdentity', 'acquireWriterLock', 'readVerifiedPrefix',
  'appendEvent', 'flushEvent', 'releaseWriterLock', 'closeJournal', 'witnessConnection', 'signatureAuthentication',
  'actionDispatch', 'recoveryAuthorization', 'finalCompletion', 'databaseExecution', 'nativeProviderActivation',
  'getSignedHead', 'compareAndSwapHead', 'recordConsumption', 'recordActionStart', 'recordCheckpoint', 'verifyReceipt', 'freezeCompletedRun']);
function evaluateOperation() {
  // Intentionally do not inspect inputs: no fake capability/receipt/boolean can
  // enable execution. Structural validators above never call this as a dispatcher.
  return Object.freeze({ allowed: false, authenticated: false, actionAuthorized: false,
    completionAuthorized: false, code: 'LIVE_OPERATION_FORBIDDEN', simulationOnly: true });
}
module.exports = Object.freeze({ VERSION, VALIDATION_CONTEXT_VERSION, DOMAINS, IDENTITY, LIMITS, GENESIS, STAGES, EVENT_KEYS,
  BROKER, WITNESS, BLOCKED, Refusal, canonicalize, validateIdentity, computeEventHash,
  validateEvent, validateHistory, validateReceipt, validateBrokerRequest, validateWitnessRequest,
  validateOperationOutput, evaluateOperation });
