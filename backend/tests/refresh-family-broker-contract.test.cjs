'use strict';
// Offline, synthetic data only. No files, services, environment, keys or clocks.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const c = require('../scripts/refresh-family-broker-contract.cjs');
const ids = ['aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003'];
const id = Object.freeze({ ...c.IDENTITY, databaseOid: '200001', ownerOid: '200002', runtimeOid: '200003', observerOid: '200004',
  manifestSha256: 'a'.repeat(64), signedHandoffSha256: 'b'.repeat(64) });
const time = '2026-10-18T00:00:00.000Z';
// Independent fixture serializer/hashing, deliberately able to construct invalid
// signed-shape events for negative tests. It is never an authorization helper.
function fixtureHash(event) {
  const payload = { ...event }; delete payload.eventSha256;
  const bytes = '{' + Object.keys(payload).sort().map(k => JSON.stringify(k) + ':' + JSON.stringify(payload[k])).join(',') + '}';
  return crypto.createHash('sha256').update('JAAZEX:4E-2C:EVENT:V3\n' + bytes, 'utf8').digest('hex');
}
const refuse = (fn, code) => assert.throws(fn, e => e instanceof c.Refusal && (!code || e.code === code));
function assertInert(result) {
  assert.equal(result.authenticated, false); assert.equal(result.actionAuthorized, false);
  assert.equal(result.completionAuthorized, false); assert.equal(result.simulationOnly, true);
}
function eventAt(index, previous, overrides = {}) {
  const stageIndex = Math.min(2, Math.floor(index / 5));
  const event = { schemaVersion: c.VERSION, sequence: index + 1,
    eventType: index < 15 ? ['INTENT', 'CONSUMED', 'ACTION_STARTED', 'RESULT', 'CHECKPOINT'][index % 5] : index === 15 ? 'FINAL_ATTESTATION' : 'FINAL_CHECKPOINT',
    stage: index < 15 ? c.STAGES[stageIndex] : 'all-completed', authorizationId: ids[stageIndex],
    runId: id.runId, database: id.database, manifestSha256: id.manifestSha256, signedHandoffSha256: id.signedHandoffSha256,
    timestamp: time, outcome: index < 15 && index % 5 === 3 ? 'SUCCESS' : 'NONE', detailsSha256: 'c'.repeat(64), previousEventSha256: previous, ...overrides };
  event.eventSha256 = fixtureHash(event); return event;
}
function history() { const events = []; for (let i = 0; i < 17; i++) events.push(eventAt(i, events.at(-1)?.eventSha256 ?? c.GENESIS)); return events; }
function rehash(events) {
  let previous = c.GENESIS;
  for (const event of events) { event.previousEventSha256 = previous; event.eventSha256 = fixtureHash(event); previous = event.eventSha256; }
  return events;
}
function receipt(overrides = {}) {
  return { protocolVersion: c.VERSION, domain: c.DOMAINS.receipt, witnessIdentity: 'synthetic-witness', keyId: 'synthetic-key', identity: { ...id },
    sequence: 0, previousHead: c.GENESIS, currentHead: c.GENESIS, stage: 'genesis', eventType: 'GENESIS', authorizationId: ids[0],
    trustVersion: 1, revocationEpoch: 0, nonce: ids[0], receiptId: ids[1], issuedAt: time,
    signatureAlgorithm: 'Ed25519', signature: '0'.repeat(128), ...overrides };
}
function parameters(fields) {
  const result = {};
  for (const field of fields) {
    if (field === 'event') result[field] = eventAt(0, c.GENESIS);
    else if (field === 'receipt') result[field] = receipt();
    else if (field === 'pendingSequence' || field === 'sequence') result[field] = 1;
    else if (/Head$|Digest$|^head$/.test(field)) result[field] = c.GENESIS;
    else result[field] = ids[0];
  }
  return result;
}
function request(family, name) {
  const table = family === 'broker' ? c.BROKER : c.WITNESS, spec = table[name];
  const p = parameters(spec.inputFields);
  const indexes = { recordConsumption: 1, recordActionStart: 2, recordCheckpoint: 4, freezeCompletedRun: 16 };
  if (Object.hasOwn(indexes, name)) p.event = history()[indexes[name]];
  if (p.event) p.expectedHead = p.event.previousEventSha256;
  return { protocolVersion: c.VERSION, domain: c.DOMAINS[family], operation: name, callerRole: spec.role,
    capabilityType: spec.capability, identity: { ...id }, requestId: ids[0], parameters: p };
}
function prefixFor(r) {
  const sequence = r.parameters.event?.sequence ?? r.parameters.receipt?.sequence ?? 0;
  return history().slice(0, Math.max(0, sequence - 1));
}
function receiptFor(r) {
  const e = r.parameters.event;
  return e ? receipt({ nonce: r.parameters.nonce, sequence: e.sequence, previousHead: e.previousEventSha256,
    currentHead: e.eventSha256, stage: e.stage, eventType: e.eventType, authorizationId: e.authorizationId }) : receipt({ nonce: r.parameters.nonce });
}
function contextFor(r) {
  const witness = r.domain === c.DOMAINS.witness, candidate = witness ? receiptFor(r) : null;
  const expected = candidate && Object.fromEntries(['witnessIdentity', 'keyId', 'trustVersion', 'revocationEpoch',
    'sequence', 'previousHead', 'currentHead', 'stage', 'eventType', 'authorizationId'].map(k => [k, candidate[k]]));
  return { contextVersion: '1.0.0', request: r, predecessorHistory: prefixFor(r), receiptExpectation: expected };
}
function outputFor(r) {
  const witness = r.domain === c.DOMAINS.witness;
  const data = witness ? { receipt: receiptFor(r) } : parameters(c.BROKER[r.operation].outputFields);
  if (r.operation === 'appendEvent') { data.pendingHead = r.parameters.event.eventSha256; data.pendingSequence = r.parameters.event.sequence; }
  if (r.operation === 'readVerifiedPrefix') { data.head = c.GENESIS; data.sequence = 0; }
  if (r.operation === 'verifyIdentity') data.identityDigest = crypto.createHash('sha256').update(c.canonicalize(id), 'utf8').digest('hex');
  return { protocolVersion: '3.0.0', domain: r.domain, operation: r.operation, identity: { ...id }, requestId: r.requestId, status: 'STRUCTURAL_ONLY', data };
}
function checkOutput(output, family, context) { return c.validateOperationOutput(output, family, id, context); }
test('full proposed 17-event sequence is structural only, never authenticated completion', () => {
  const result = c.validateHistory(history(), id); assert.equal(result.protocolSequenceComplete, true);
  assert.equal(result.eventCount, 17); assertInert(result);
});
test('16-event prefix stays structurally incomplete; v2 is not silently upgraded', () => {
  assert.equal(c.validateHistory(history().slice(0, 16), id).protocolSequenceComplete, false);
  const events = history(); events[0].schemaVersion = '2.0.0'; refuse(() => c.validateHistory(events, id), 'VERSION');
});
test('v3 event hashes use a distinct fixed domain and preserve fourteen fields', () => {
  const event = history()[0]; assert.equal(Object.keys(event).length, 14);
  assert.equal(c.EVENT_KEYS.length, 14); assert.match(c.DOMAINS.event, /V3$/);
  assert.equal(new Set(Object.values(c.DOMAINS)).size, 4);
  const payload = { ...event }; delete payload.eventSha256;
  assert.equal(c.computeEventHash(payload, id), event.eventSha256);
});
for (let length = 1; length <= 17; length++) test('valid structural prefix ' + length, () => {
  const result = c.validateHistory(history().slice(0, length), id);
  assert.equal(result.protocolSequenceComplete, length === 17); assertInert(result);
});
for (const [name, mutate, code] of [
  ['wrong stage', e => { e[5].stage = c.STAGES[0]; }, 'PROGRESSION'],
  ['missing consumption', e => { e[1].eventType = 'ACTION_STARTED'; }, 'PROGRESSION'],
  ['reordered stage', e => { e[0].stage = c.STAGES[1]; }, 'PROGRESSION'],
  ['reused authorization', e => { for (let i = 5; i < 10; i++) e[i].authorizationId = ids[0]; }, 'AUTHORIZATION_REPLAY'],
  ['wrong active authorization', e => { e[2].authorizationId = ids[1]; }, 'AUTHORIZATION_BINDING'],
  ['sequence gap', e => { e[2].sequence = 4; }, 'PROGRESSION'],
  ['failure', e => { e[3].outcome = 'FAILURE'; }, 'FAILED_HISTORY'],
  ['wrong final event', e => { e[16].eventType = 'FINAL_ATTESTATION'; }, 'PROGRESSION'],
  ['time regression', e => { e[1].timestamp = '2026-10-17T00:00:00.000Z'; }, 'TIME_ORDER']
]) test('history refuses ' + name, () => { const events = history(); mutate(events); rehash(events); refuse(() => c.validateHistory(events, id), code); });
test('predecessor and hash tampering rejected', () => {
  const events = history(); events[1].previousEventSha256 = 'f'.repeat(64); events[1].eventSha256 = c.computeEventHash(events[1], id);
  refuse(() => c.validateHistory(events, id), 'PREDECESSOR');
  events[0].eventSha256 = 'f'.repeat(64); refuse(() => c.validateHistory(events, id), 'EVENT_HASH');
});
for (const key of ['runId', 'database', 'manifestSha256', 'signedHandoffSha256']) test('event binding rejects ' + key, () => {
  const events = history(); events[0][key] = key.endsWith('Sha256') ? 'f'.repeat(64) : 'foreign';
  refuse(() => c.validateHistory(events, id));
});
for (const key of Object.keys(c.IDENTITY)) test('identity frozen field ' + key, () => {
  const wrong = { ...id, [key]: typeof id[key] === 'number' ? 99 : 'foreign' };
  refuse(() => c.validateIdentity(wrong), 'FROZEN_IDENTITY');
});
test('all identity OIDs validated without inventing real identity', () => {
  assertInert(c.validateIdentity(id));
  for (const value of ['0', '01', '-1', '4294967296', 200001]) refuse(() => c.validateIdentity({ ...id, databaseOid: value }), 'OID');
  refuse(() => c.validateIdentity({ ...id, observerOid: id.runtimeOid }), 'ROLE_OID_COLLISION');
});
for (const value of ['A'.repeat(64), ['a'.repeat(64)], {}, new String('a'.repeat(64)), 'short']) test('strict digest type ' + Object.prototype.toString.call(value), () => {
  refuse(() => c.validateIdentity({ ...id, manifestSha256: value }));
});
for (const authorizationId of [ids[0].toUpperCase(), ids[0].replace('a', 'A'), 'bad-id', {}, []]) test('strict authorization UUID ' + String(authorizationId), () => {
  const event = history()[0]; event.authorizationId = authorizationId; refuse(() => c.computeEventHash(event, id), 'UUID');
});
for (const value of ['2025-02-29T00:00:00.000Z', '2026-04-31T00:00:00.000Z', '2026-10-18T24:00:00.000Z',
  '2026-10-18T00:00:00Z', '2026-10-18T00:00:00.00Z', '2026-10-18T00:00:00.000+00:00', ' 2026-10-18T00:00:00.000Z', []]) test('strict v3 UTC timestamp ' + String(value), () => {
  const event = history()[0]; event.timestamp = value; refuse(() => c.computeEventHash(event, id), 'UTC_TIMESTAMP');
});
test('valid leap day and negative zero canonicalization', () => {
  const event = history()[0]; event.timestamp = '2024-02-29T00:00:00.000Z'; assert.match(c.computeEventHash(event, id), /^[a-f0-9]{64}$/);
  assert.equal(c.canonicalize(-0), '0');
});
test('exact schemas refuse extra and missing event/identity fields and old journal', () => {
  const event = history()[0]; event.extra = true; refuse(() => c.validateEvent(event, id), 'SCHEMA'); delete event.extra;
  delete event.detailsSha256; refuse(() => c.validateEvent(event, id), 'SCHEMA');
  refuse(() => c.validateIdentity({ ...id, unexpected: true }), 'SCHEMA');
  refuse(() => c.validateEvent({ schemaVersion: '2.0.0', consumedAt: time }, id), 'SCHEMA');
});
for (const kind of ['get', 'set']) test('array index ' + kind + ' never executed', () => {
  let calls = 0; const events = history(); Object.defineProperty(events, '0', { enumerable: true, [kind]() { calls++; } });
  refuse(() => c.validateHistory(events, id), 'ACCESSOR_OR_HOLE'); assert.equal(calls, 0);
});
test('object getter never executed', () => {
  let calls = 0; const event = history()[0]; Object.defineProperty(event, 'timestamp', { enumerable: true, get() { calls++; } });
  refuse(() => c.computeEventHash(event, id), 'ACCESSOR_FORBIDDEN'); assert.equal(calls, 0);
});
test('sparse, subclass, symbols, iterator and unsafe prototypes rejected', () => {
  refuse(() => c.validateHistory(new Array(1), id), 'ARRAY_SHAPE');
  class Sub extends Array {} refuse(() => c.canonicalize(new Sub()), 'ARRAY_PROTOTYPE');
  const array = [null]; array[Symbol.iterator] = () => { throw Error('not called'); };
  refuse(() => c.canonicalize(array), 'ARRAY_SHAPE');
  const object = {}; object[Symbol('x')] = 1; refuse(() => c.canonicalize(object), 'SYMBOL_FORBIDDEN');
  refuse(() => c.canonicalize(Object.create({ inherited: true })), 'OBJECT_PROTOTYPE');
});
test('proxy traps and revoked proxy are never entered', () => {
  let calls = 0; const proxy = new Proxy({}, { ownKeys() { calls++; throw Error('trap'); } });
  refuse(() => c.canonicalize(proxy), 'PROXY_FORBIDDEN');
  const rev = Proxy.revocable([], {}); rev.revoke(); refuse(() => c.canonicalize(rev.proxy), 'PROXY_FORBIDDEN'); assert.equal(calls, 0);
});
test('cycles, nonfinite and unsupported values rejected', () => {
  const cycle = {}; cycle.self = cycle; refuse(() => c.canonicalize(cycle), 'CYCLE_FORBIDDEN');
  for (const v of [NaN, Infinity, -Infinity]) refuse(() => c.canonicalize(v), 'NONFINITE_NUMBER');
  for (const v of [undefined, 1n, () => {}, Symbol('x')]) refuse(() => c.canonicalize(v), 'UNSUPPORTED_TYPE');
});
test('depth, string, array, object and aggregate limits', () => {
  let deep = null; for (let i = 0; i < c.LIMITS.depth; i++) deep = [deep]; assert.equal(typeof c.canonicalize(deep), 'string');
  refuse(() => c.canonicalize([deep]), 'DEPTH_LIMIT');
  assert.equal(typeof c.canonicalize('a'.repeat(c.LIMITS.stringLength)), 'string');
  refuse(() => c.canonicalize('a'.repeat(c.LIMITS.stringLength + 1)), 'STRING_LIMIT');
  refuse(() => c.canonicalize(new Array(c.LIMITS.arrayLength + 1)), 'ARRAY_LIMIT');
  const object = {}; for (let i = 0; i <= c.LIMITS.properties; i++) object['k' + i] = null;
  refuse(() => c.canonicalize(object), 'PROPERTY_LIMIT');
  refuse(() => c.canonicalize(new Array(20).fill('a'.repeat(4096))), 'BYTE_LIMIT');
  refuse(() => c.canonicalize(new Array(70).fill(new Array(128).fill(null))), 'NODE_LIMIT');
});
test('empty, oversized, recovery and post-terminal histories refused', () => {
  refuse(() => c.validateHistory([], id), 'HISTORY_LENGTH');
  refuse(() => c.validateHistory(new Array(22).fill(null), id), 'HISTORY_LENGTH');
  const event = history()[0]; event.eventType = 'RECOVERY_DECISION'; refuse(() => c.computeEventHash(event, id), 'RECOVERY_UNSUPPORTED');
  const events = history(); events.push(eventAt(17, events.at(-1).eventSha256)); refuse(() => c.validateHistory(events, id), 'INTEGER');
});
for (const family of ['broker', 'witness']) {
  const table = family === 'broker' ? c.BROKER : c.WITNESS;
  for (const name of Object.keys(table)) {
    test(family + ' request schema ' + name + ' is inert', () => {
      const r = request(family, name);
      assertInert((family === 'broker' ? c.validateBrokerRequest : c.validateWitnessRequest)(r, prefixFor(r)));
      assert(Object.isFrozen(table[name])); assert(Object.isFrozen(table[name].inputFields));
    });
    test(family + ' output schema ' + name + ' is inert', () => {
      const r = request(family, name), output = outputFor(r), context = contextFor(r);
      assertInert(checkOutput(output, family, context));
      output.rawHandle = 123; refuse(() => checkOutput(output, family, context), 'SCHEMA');
    });
  }
}
test('role, capability, version, domain and raw-handle confusion refused', () => {
  for (const changes of [{ callerRole: 'application' }, { capabilityType: 'administrator' }, { protocolVersion: '2.0.0' }, { domain: c.DOMAINS.witness }, { rawHandle: 1 }]) {
    refuse(() => c.validateBrokerRequest({ ...request('broker', 'createJournal'), ...changes }));
  }
  const r = request('broker', 'appendEvent'); r.parameters.expectedHead = 'f'.repeat(64); refuse(() => c.validateBrokerRequest(r, []), 'PREDECESSOR');
  const w = request('witness', 'recordConsumption'); w.parameters.event = eventAt(0, c.GENESIS); w.parameters.expectedHead = c.GENESIS;
  refuse(() => c.validateWitnessRequest(w, []), 'OPERATION_EVENT');
});
test('fake receipt can be shape-valid but never cryptographically authenticated', () => {
  const expected = { identity: id, nonce: ids[0], predecessorHistory: [] };
  const result = c.validateReceipt(receipt(), expected);
  assert.equal(result.signatureAuthenticated, false); assert.equal(result.freshnessVerified, false); assertInert(result);
  refuse(() => c.validateReceipt(receipt({ nonce: ids[1] }), expected), 'NONCE_BINDING');
  refuse(() => c.validateReceipt(receipt({ signature: 'fake' }), expected), 'SIGNATURE_SHAPE');
  refuse(() => c.validateReceipt(receipt({ signatureValid: true }), expected), 'SCHEMA');
  refuse(() => c.validateReceipt(receipt({ identity: { ...id, manifestSha256: 'f'.repeat(64) } }), expected), 'IDENTITY_BINDING');
});
for (const name of c.BLOCKED) test('real operation unconditionally blocked: ' + name, () => {
  let reads = 0; const malicious = new Proxy({}, { get() { reads++; throw Error('must not inspect'); } });
  for (const input of [undefined, true, { signatureValid: true, witnessVerified: true, actionAuthorized: true, chain: history(), receipt: receipt() }, malicious]) {
    const result = c.evaluateOperation(name, input); assert.equal(result.allowed, false); assert.equal(result.code, 'LIVE_OPERATION_FORBIDDEN'); assertInert(result);
  }
  assert.equal(reads, 0);
});
test('unknown operation also cannot dispatch', () => { assert.equal(c.evaluateOperation('anything').allowed, false); });

// F1: expectations are constructed from the request and an independent pinned
// fixture state, before the candidate output exists. They are not credentials.
test('F1 missing, malformed and version-confused expected contexts refuse', () => {
  const r = request('witness', 'recordConsumption'), output = outputFor(r);
  for (const context of [undefined, null, {}, { ...contextFor(r), contextVersion: '2.0.0' },
    { ...contextFor(r), request: null }, { ...contextFor(r), receiptExpectation: null }])
    refuse(() => checkOutput(output, 'witness', context));
});
for (const [field, value] of [['operation', 'recordActionStart'], ['requestId', ids[2]],
  ['protocolVersion', '4.0.0'], ['domain', c.DOMAINS.broker]]) test('F1 output envelope binding ' + field, () => {
  const r = request('witness', 'recordConsumption'), context = contextFor(r), output = outputFor(r);
  output[field] = value; refuse(() => checkOutput(output, 'witness', context));
});
for (const field of ['runId', 'database', 'cluster', 'databaseOid', 'ownerOid', 'runtimeOid', 'observerOid', 'manifestSha256', 'signedHandoffSha256']) {
  test('F1 response identity mismatch ' + field, () => {
    const r = request('witness', 'recordConsumption'), output = outputFor(r), context = contextFor(r);
    output.identity[field] = field.endsWith('Oid') ? '300099' : field.endsWith('Sha256') ? 'f'.repeat(64) : 'foreign';
    refuse(() => checkOutput(output, 'witness', context));
  });
  test('F1 nested receipt identity mismatch ' + field, () => {
    const r = request('witness', 'recordConsumption'), output = outputFor(r), context = contextFor(r);
    output.data.receipt.identity[field] = field.endsWith('Oid') ? '300099' : field.endsWith('Sha256') ? 'f'.repeat(64) : 'foreign';
    refuse(() => checkOutput(output, 'witness', context));
  });
}
for (const [field, value] of [['nonce', ids[2]], ['witnessIdentity', 'foreign-witness'], ['keyId', 'foreign-key'],
  ['trustVersion', 2], ['revocationEpoch', 1], ['sequence', 3], ['stage', 'initialize-disposable'],
  ['eventType', 'ACTION_STARTED'], ['previousHead', 'f'.repeat(64)], ['currentHead', 'f'.repeat(64)], ['authorizationId', ids[2]]])
  test('F1 receipt binding ' + field, () => {
    const r = request('witness', 'recordConsumption'), context = contextFor(r), output = outputFor(r);
    output.data.receipt[field] = value; refuse(() => checkOutput(output, 'witness', context));
  });
test('F1 expectations cannot jointly contradict the request event', () => {
  const r = request('witness', 'recordConsumption'), context = contextFor(r), output = outputFor(r);
  context.receiptExpectation.currentHead = output.data.receipt.currentHead = 'f'.repeat(64);
  refuse(() => checkOutput(output, 'witness', context), 'EVENT_RECEIPT_BINDING');
});
test('F1 cross-request replay and altered expected request refuse', () => {
  const r = request('witness', 'getSignedHead'), context = contextFor(r), output = outputFor(r);
  context.request = { ...r, requestId: ids[2] };
  refuse(() => checkOutput(output, 'witness', context), 'REQUEST_BINDING');
  context.request = { ...r, parameters: { nonce: ids[2] } };
  refuse(() => checkOutput(output, 'witness', context), 'NONCE_BINDING');
  context.request = { ...r, callerRole: 'administrator' };
  refuse(() => checkOutput(output, 'witness', context), 'ROLE_CAPABILITY');
});
for (const name of ['appendEvent', 'readVerifiedPrefix', 'verifyIdentity', 'releaseWriterLock', 'closeJournal'])
  test('F1 broker-specific response binding ' + name, () => {
    const r = request('broker', name), output = outputFor(r), context = contextFor(r);
    assertInert(checkOutput(output, 'broker', context));
    const field = { appendEvent: 'pendingHead', readVerifiedPrefix: 'head', verifyIdentity: 'identityDigest',
      releaseWriterLock: 'releasedLeaseId', closeJournal: 'closedCapabilityId' }[name];
    output.data[field] = field.endsWith('Id') ? ids[2] : 'f'.repeat(64);
    refuse(() => checkOutput(output, 'broker', context));
  });
test('F1 verifyReceipt returns exactly the requested receipt, not another receipt', () => {
  const r = request('witness', 'verifyReceipt'), output = outputFor(r), context = contextFor(r);
  output.data.receipt.receiptId = ids[2];
  refuse(() => checkOutput(output, 'witness', context), 'RECEIPT_BINDING');
});

// F2 positions are stated independently of exported operation metadata.
const positions = [
  ['verify-preprovisioned', 'INTENT'], ['verify-preprovisioned', 'CONSUMED'], ['verify-preprovisioned', 'ACTION_STARTED'],
  ['verify-preprovisioned', 'RESULT'], ['verify-preprovisioned', 'CHECKPOINT'],
  ['initialize-disposable', 'INTENT'], ['initialize-disposable', 'CONSUMED'], ['initialize-disposable', 'ACTION_STARTED'],
  ['initialize-disposable', 'RESULT'], ['initialize-disposable', 'CHECKPOINT'],
  ['execute-regressions', 'INTENT'], ['execute-regressions', 'CONSUMED'], ['execute-regressions', 'ACTION_STARTED'],
  ['execute-regressions', 'RESULT'], ['execute-regressions', 'CHECKPOINT'],
  ['all-completed', 'FINAL_ATTESTATION'], ['all-completed', 'FINAL_CHECKPOINT']
];
for (let i = 0; i < positions.length; i++) {
  test('F2 valid isolated event, broker/witness transition and receipt position ' + (i + 1), () => {
    const events = history(), event = events[i], prefix = events.slice(0, i);
    assert.deepEqual([event.stage, event.eventType], positions[i]);
    assertInert(c.validateEvent(event, id, prefix));
    for (const family of ['broker', 'witness']) {
      const r = request(family, family === 'broker' ? 'appendEvent' : 'compareAndSwapHead');
      r.parameters.event = event; r.parameters.expectedHead = event.previousEventSha256;
      assertInert((family === 'broker' ? c.validateBrokerRequest : c.validateWitnessRequest)(r, prefix));
      const context = contextFor(r); context.predecessorHistory = prefix;
      assertInert(checkOutput(outputFor(r), family, context));
      if (family === 'witness') assertInert(c.validateReceipt(receiptFor(r), { identity: id, nonce: ids[0], predecessorHistory: prefix }));
    }
  });
  test('F2 wrong event type at position ' + (i + 1), () => {
    const event = history()[i]; event.eventType = event.eventType === 'INTENT' ? 'CONSUMED' : 'INTENT';
    event.eventSha256 = fixtureHash(event);
    refuse(() => c.computeEventHash(event, id), 'PROGRESSION');
    refuse(() => c.validateEvent(event, id, history().slice(0, i)), 'PROGRESSION');
  });
  if (i > 0) test('F2 non-genesis position requires matching prefix ' + (i + 1), () => {
    const events = history(), event = events[i];
    refuse(() => c.validateEvent(event, id));
    refuse(() => c.validateEvent(event, id, []), 'PREDECESSOR_CONTEXT');
    const bad = { ...event, previousEventSha256: c.GENESIS }; bad.eventSha256 = fixtureHash(bad);
    refuse(() => c.validateEvent(bad, id, events.slice(0, i)), 'PREDECESSOR');
    const wrong = { ...event, previousEventSha256: 'f'.repeat(64) }; wrong.eventSha256 = fixtureHash(wrong);
    refuse(() => c.validateEvent(wrong, id, events.slice(0, i)), 'PREDECESSOR');
  });
}
for (const i of [0, 4, 5, 9, 10, 14, 15, 16]) test('F2 wrong stage boundary ' + (i + 1), () => {
  const event = history()[i]; event.stage = event.stage === 'all-completed' ? 'execute-regressions' : 'all-completed';
  event.eventSha256 = fixtureHash(event); refuse(() => c.validateEvent(event, id, history().slice(0, i)), 'PROGRESSION');
});
test('F2 final events retain stage-three authorization; prefixes and fake flags cannot authenticate', () => {
  const events = history(); events[16].authorizationId = ids[0]; events[16].eventSha256 = fixtureHash(events[16]);
  refuse(() => c.validateEvent(events[16], id, events.slice(0, 16)), 'AUTHORIZATION_BINDING');
  refuse(() => c.validateEvent(history()[1], id, { previousEventVerified: true }));
  assertInert(c.validateHistory(history().slice(0, 16), id));
});
test('F2 hashing alone does not claim a predecessor was authenticated', () => {
  assert.match(c.computeEventHash(history()[1], id), /^[a-f0-9]{64}$/);
  refuse(() => c.validateEvent(history()[1], id));
  for (const sequence of [18, 19, 20, 21]) {
    const event = { ...history()[16], sequence }; event.eventSha256 = fixtureHash(event);
    refuse(() => c.validateEvent(event, id, history()), 'INTEGER');
  }
});

for (const [name, bad] of [['null', null], ['undefined', undefined], ['string', 'receipt'], ['array', []],
  ['sparse', new Array(1)], ['number', 1], ['unsafe prototype', Object.create({ identity: id })]])
  test('F3 malformed receipt container: ' + name, () => {
    const r = request('witness', 'getSignedHead'), output = outputFor(r), context = contextFor(r);
    output.data.receipt = bad; refuse(() => checkOutput(output, 'witness', context));
  });
for (const field of ['identity', 'nonce', 'sequence', 'previousHead', 'currentHead', 'stage', 'eventType', 'authorizationId'])
  test('F3 missing receipt field ' + field, () => {
    const r = request('witness', 'getSignedHead'), output = outputFor(r), context = contextFor(r);
    delete output.data.receipt[field]; refuse(() => checkOutput(output, 'witness', context), 'SCHEMA');
  });
test('F3 hostile receipt getter and proxies are refused without side effects', () => {
  const r = request('witness', 'getSignedHead'), output = outputFor(r), context = contextFor(r); let calls = 0;
  Object.defineProperty(output.data.receipt, 'identity', { enumerable: true, get() { calls++; throw Error('never'); } });
  refuse(() => checkOutput(output, 'witness', context), 'ACCESSOR_FORBIDDEN'); assert.equal(calls, 0);
  output.data.receipt = new Proxy({}, { ownKeys() { calls++; throw Error('never'); } });
  refuse(() => checkOutput(output, 'witness', context), 'PROXY_FORBIDDEN'); assert.equal(calls, 0);
});
for (const changes of [{ extra: true }, { signatureValid: true }, { domain: c.DOMAINS.witness }, { protocolVersion: '4.0.0' }])
  test('F3 extra flags, wrong version or domain ' + Object.keys(changes)[0], () => {
    const r = request('witness', 'getSignedHead'), output = outputFor(r), context = contextFor(r);
    Object.assign(output.data.receipt, changes); refuse(() => checkOutput(output, 'witness', context));
  });
test('independent fixed canonical preimage vector preserves existing event hash contract', () => {
  const preimage = 'JAAZEX:4E-2C:EVENT:V3\n{"authorizationId":"aaaaaaaa-0000-4000-8000-000000000001","database":"jaazex_erp_test_1792179308882_0cd49418","detailsSha256":"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc","eventType":"INTENT","manifestSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","outcome":"NONE","previousEventSha256":"0000000000000000000000000000000000000000000000000000000000000000","runId":"1792179308882-0cd49418","schemaVersion":"3.0.0","sequence":1,"signedHandoffSha256":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","stage":"verify-preprovisioned","timestamp":"2026-10-18T00:00:00.000Z"}';
  assert.equal(c.computeEventHash(history()[0], id), crypto.createHash('sha256').update(preimage, 'utf8').digest('hex'));
  assert.equal(c.canonicalize({ z: [null, -0, true], a: 'text' }), '{"a":"text","z":[null,0,true]}');
  assert.equal(c.VERSION, '3.0.0'); assert.equal(c.VALIDATION_CONTEXT_VERSION, '1.0.0');
});
