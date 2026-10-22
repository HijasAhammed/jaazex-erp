'use strict';
// Standalone future runner; never discovered by ordinary Vitest test globs.
// Importing exports metadata only. All Prisma/application imports are gated.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const h = require('../scripts/refresh-family-verification.cjs');
const DEFINITIONS = Object.freeze({
  A: { fixture: 'active token', sessions: 1, barrier: 'none', expected: 'one consumed parent, one active replacement, TOKEN_REFRESH +1' },
  B: { fixture: 'same active token twice', sessions: 2, barrier: 'first advisory lock held; second observed waiting', expected: 'one success, one TOKEN_REVOKED, replacement revoked' },
  C: { fixture: 'active token; duplicate-hash insert fault', sessions: 1, barrier: 'replacement insert', expected: 'P2002; rollback; subsequent planned retry succeeds' },
  D: { fixture: 'consumed parent and active child', sessions: 1, barrier: 'none', expected: 'TOKEN_REVOKED, committed family revocation, ACCESS_DENIED +1' },
  E: { fixture: 'two unrelated families', sessions: 1, barrier: 'none', expected: 'unrelated rows unchanged and usable' },
  F: { fixture: 'same token; first writer insert fails', sessions: 2, barrier: 'first lock held; waiter observed', expected: 'rollback releases lock; waiter creates sole valid replacement' },
  G: { fixture: 'consumed root and active child', sessions: 2, barrier: 'G1 rotation-first and G2 revocation-first advisory waits', expected: 'no active descendants after either schedule' },
  H: { fixture: 'captured logs/errors/audits', sessions: 0, barrier: 'final read-only observation', expected: 'no raw secrets or credential URLs' },
  I: { fixture: 'explicit synthetic forked family', sessions: 2, barrier: 'shared advisory lock', expected: 'both distinct tokens rotate serially; later reuse revokes all' },
  J: { fixture: 'committed revoked family', sessions: 1, barrier: 'revocation committed before refresh', expected: 'TOKEN_REVOKED; no replacement' },
  K: { fixture: 'active token', sessions: 2, barrier: 'logout-first and refresh-first waits', expected: 'single-token logout semantics maintained' },
  L: { fixture: 'active token; external advisory blocker', sessions: 2, barrier: 'observed wait; transaction-local lock_timeout', expected: 'database failure, no token writes or unlocked retry' },
  M: { fixture: 'active token; first transaction aborts after lock', sessions: 2, barrier: 'wait observed before rollback', expected: 'rollback releases lock; waiter succeeds' },
  N: { fixture: 'two tenants; deliberately inconsistent synthetic ownership', sessions: 1, barrier: 'none', expected: 'PERMISSION_TENANT_MISMATCH; foreign rows unchanged' },
  O: { fixture: 'active and consumed roots; injected audit FK failure', sessions: 1, barrier: 'post-commit audit insertion', expected: 'best-effort audit failure cannot undo rotation/revocation' },
  P: { fixture: 'active null-family root', sessions: 1, barrier: 'none', expected: 'canonical promotion and linked descendant' },
  Q: { fixture: 'two candidates read same null root', sessions: 2, barrier: 'candidate barrier then observed same-key advisory wait', expected: 'one canonical family, one replacement, strict reuse revocation' },
  R: { fixture: 'promoted original legacy root', sessions: 1, barrier: 'none', expected: 'old root claim accepted for identification; replay revokes descendants' },
  S: { fixture: 'null root; insertion failure', sessions: 1, barrier: 'replacement insert', expected: 'null assignment and consumption roll back together' },
  T: { fixture: 'stale/absent legacy claim; mismatched descendant; revoked null root', sessions: 1, barrier: 'none', expected: 'safe root compatibility; invalid descendant rejected; no invented lineage' },
});
function deferred(milliseconds = 5000) {
  let release, reject; const promise = new Promise((yes, no) => { release = yes; reject = no; }); promise.catch(() => {});
  const timer = setTimeout(() => reject(new Error('SYNCHRONIZATION_TIMEOUT')), milliseconds);
  return { promise, release: () => { clearTimeout(timer); release(); }, cancel: () => { clearTimeout(timer); reject(new Error('SYNCHRONIZATION_CANCELLED')); } };
}
async function boundedPoll(check, milliseconds = 4000) {
  const end = Date.now() + milliseconds;
  while (Date.now() < end) { const result = await check(); if (result) return result; await new Promise(resolve => setImmediate(resolve)); }
  throw new Error('EXPECTED_LOCK_CONTENTION_NOT_OBSERVED');
}
async function run() {
  let m, c, key, owner, runtime, originalTransaction, originalCandidate, originalAuditCreate;
  let stage = 'child authorization', current = 'setup';
  const result = { scenarios: {}, lockObservations: [], controls: [], expectedErrors: [], databaseConnectionsProtected: 0, servicesRestarted: 0 };
  const secretsSeen = [], logs = [], savedConsole = {};
  const gates = new Set();
  const gate = () => { const g = deferred(); gates.add(g); return g; };
  let control = null, transactionIndex = 0;
  try {
    h.guard(process.argv.length === 2 && process.env.JAAZEX_FAMILY_CHILD_MANIFEST, 'CHILD_MANIFEST_REQUIRED');
    m = h.parseManifest(process.env.JAAZEX_FAMILY_CHILD_MANIFEST);
    h.guard(process.env.JAAZEX_FAMILY_CHILD_APPROVAL === m.approvalMarker && /^[a-f0-9]{64}$/.test(process.env.JAAZEX_FAMILY_CHILD_MANIFEST_HASH || ''), 'CHILD_APPROVAL_REQUIRED');
    h.protectedPath(m.evidenceDirectory); h.protectedPath(path.join(m.evidenceDirectory, 'private-secrets.json'));
    const secrets = JSON.parse(fs.readFileSync(path.join(m.evidenceDirectory, 'private-secrets.json'))); key = secrets.signing;
    c = h.checkpoint(JSON.parse(fs.readFileSync(path.join(m.evidenceDirectory, 'checkpoint.json'))), key, m, process.env.JAAZEX_FAMILY_CHILD_MANIFEST_HASH);
    h.guard(!fs.existsSync(path.join(m.evidenceDirectory, 'final-attestation.json')), 'EXISTING_RUN_EVIDENCE');
    for (const [file, hash] of Object.entries(m.sourceHashes)) h.guard(h.hash(fs.readFileSync(path.join(h.ROOT, file))) === hash, 'CHILD_SOURCE_CHANGED');
    h.guard(process.env.DATABASE_URL === h.targetURL(m, m.runtimeRole, secrets.runtime) && process.env.TEST_DATABASE_URL === process.env.DATABASE_URL, 'CHILD_RUNTIME_URL');
    h.guard(!Object.keys(process.env).some(k => /ADMIN|MIGRATION/.test(k)), 'ADMINISTRATOR_ENVIRONMENT_FORBIDDEN');
    for (const method of ['log', 'info', 'warn', 'error', 'debug']) { savedConsole[method] = console[method]; console[method] = (...args) => logs.push(args.map(a => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')); }
    secretsSeen.push(...Object.values(secrets), process.env.DATABASE_URL);
    require('dotenv').config = () => ({ parsed: {} }); require('tsx/cjs/api').register();
    const { PrismaClient } = require('@prisma/client');
    owner = new PrismaClient({ datasources: { db: { url: h.targetURL(m, m.ownerRole, secrets.owner) } }, log: [] });
    stage = 'pinned prefixture checks'; await h.target(owner, c, m.ownerRole); await h.migrationState(owner);
    const [observer] = await owner.$queryRawUnsafe("SELECT has_table_privilege(current_user,'pg_catalog.pg_locks','SELECT') lock_view,has_function_privilege(current_user,'pg_catalog.pg_blocking_pids(integer)','EXECUTE') blocking_function");
    h.guard(observer.lock_view && observer.blocking_function, 'LOCK_OBSERVATION_PRIVILEGE'); result.observerPrivileges = observer;
    const before = await h.counts(owner); assert.deepEqual(before, c.preFixture);
    const database = require('../src/config/database.ts'); runtime = database.prisma;
    await h.target(runtime, c, m.runtimeRole); await h.privileges(runtime, m);
    const { AuthService } = require('../src/services/auth.service.ts'); const { TokenService } = require('../src/services/token.service.ts');
    const { PasswordService } = require('../src/services/password.service.ts');
    const { refreshFamilyLockKey, legacyRefreshFamily } = require('../src/services/refresh-family-lock.service.ts');
    stage = 'minimal synthetic fixtures';
    const role = await owner.role.create({ data: { name: 'COMPANY_ADMIN' } });
    const permission = await owner.permission.create({ data: { name: 'users.read', module: 'users' } }); await owner.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
    const passwordHash = await PasswordService.hash(secrets.fixture), users = [];
    for (let index = 0; index < 2; index++) {
      const company = await owner.company.create({ data: { companyCode: 'FAMILY-' + index, name: 'Synthetic family verification ' + index, country: 'INDIA', currency: 'INR' } });
      users.push(await owner.user.create({ data: { companyId: company.id, roleId: role.id, email: 'family-' + index + '@example.test', fullName: 'Synthetic User ' + index, passwordHash } }));
    }
    h.writeEvidence(m.evidenceDirectory, 'fixtures.json', { companies: 2, users: users.map(u => ({ id: u.id, companyId: u.companyId })), roleId: role.id, permissions: ['users.read'], supplierFinanceFixtures: 0 }, key);
    originalTransaction = runtime.$transaction.bind(runtime); originalCandidate = runtime.refreshToken.findUnique.bind(runtime.refreshToken); originalAuditCreate = runtime.auditLog.create.bind(runtime.auditLog);
    runtime.refreshToken.findUnique = async args => { const row = await originalCandidate(args); result.controls.push({ scenario: current, point: 'candidate-lookup' }); await control?.candidate?.(row); return row; };
    runtime.$transaction = (callback, options) => originalTransaction(async tx => {
      const n = transactionIndex++; const [session] = await tx.$queryRawUnsafe('SELECT pg_backend_pid() pid,current_database() database,current_user role');
      assert.equal(session.database, m.database); assert.equal(session.role, m.runtimeRole);
      control?.session?.(n, session.pid);
      if (control?.lockTimeout) await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '1000ms'");
      const model = new Proxy(tx.refreshToken, { get(target, field) {
        if (field === 'findUnique') return async args => { const row = await target.findUnique(args); result.controls.push({ scenario: current, point: 'post-lock-reread', session: session.pid }); await control?.read?.(n, row); return row; };
        if (field === 'updateMany') return async args => { const output = await target.updateMany(args); result.controls.push({ scenario: current, point: args.data.familyId ? 'legacy-assignment' : args.where.id ? 'conditional-consumption' : 'family-revocation', count: output.count, session: session.pid }); await control?.update?.(n, args, output); return output; };
        if (field === 'create') return async args => { await control?.beforeInsert?.(n); const output = await target.create(control?.insert ? control.insert(n, args) : args); result.controls.push({ scenario: current, point: 'replacement-insert', session: session.pid }); return output; };
        const value = target[field]; return typeof value === 'function' ? value.bind(target) : value;
      } });
      const proxy = new Proxy(tx, { get(target, field) {
        if (field === 'refreshToken') return model;
        if (field === '$queryRaw') return async (sql, ...values) => {
          assert(sql.join('?').includes('pg_advisory_xact_lock')); assert.equal(typeof values[0], 'string');
          result.controls.push({ scenario: current, point: 'before-lock', session: session.pid }); control?.beforeLock?.(n, values[0]);
          if (control?.queryFailure) return target.$queryRawUnsafe("SELECT pg_advisory_xact_lock('deliberate-invalid-key'::bigint)");
          const answer = await target.$queryRaw(sql, ...values);
          result.controls.push({ scenario: current, point: 'after-lock', session: session.pid }); await control?.afterLock?.(n); return answer;
        };
        const value = target[field]; return typeof value === 'function' ? value.bind(target) : value;
      } });
      return callback(proxy);
    }, { ...options, timeout: 15000, maxWait: 5000 }).then(value => { result.controls.push({ scenario: current, point: 'commit' }); return value; });
    function remember(tokens) { secretsSeen.push(tokens.accessToken, tokens.refreshToken); return tokens.refreshToken; }
    async function login(index = 0) { const output = await AuthService.login({ email: users[index].email, password: secrets.fixture }); return remember(output.tokens); }
    async function refresh(token) { const output = await AuthService.refresh(token); remember(output); assert.equal(typeof output.expiresIn, 'string'); return output.refreshToken; }
    const row = token => owner.refreshToken.findUniqueOrThrow({ where: { tokenHash: TokenService.hashToken(token) } });
    const family = (id, userId = users[0].id) => owner.refreshToken.findMany({ where: { familyId: id, userId }, orderBy: { id: 'asc' } });
    const deny = token => assert.rejects(refresh(token), e => e.code === 'TOKEN_REVOKED' && e.statusCode === 401);
    const audits = () => owner.auditLog.groupBy({ by: ['event'], _count: { _all: true } }).then(rows => Object.fromEntries(rows.map(r => [r.event, r._count._all])));
    const tokenSnapshot = () => owner.refreshToken.findMany({ select: { id: true, userId: true, familyId: true, isRevoked: true, expiresAt: true }, orderBy: { id: 'asc' } })
      .then(rows => rows.map(r => ({ id: r.id, userId: r.userId, familyDigest: r.familyId === null ? null : h.hash(r.familyId), revoked: r.isRevoked, expiresAt: r.expiresAt })));
    const auditDifference = (before, after) => Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(after)])].map(k => [k, (after[k] || 0) - (before[k] || 0)]));
    async function auditExpected(before, expected) { const delta = auditDifference(before, await audits()); for (const event of ['TOKEN_REFRESH', 'ACCESS_DENIED']) assert.equal(delta[event] || 0, expected[event] || 0); return delta; }
    async function waitForAdvisory(waiter, blocker) {
      assert.notEqual(waiter, blocker);
      const observation = await boundedPoll(async () => {
        const [r] = await owner.$queryRawUnsafe("SELECT pg_blocking_pids($1::int) blockers,EXISTS(SELECT 1 FROM pg_locks WHERE pid=$1::int AND locktype='advisory' AND NOT granted) advisory_wait", waiter);
        return r.advisory_wait && r.blockers.includes(blocker) ? { waiter, blocker, advisory: true } : null;
      }); result.lockObservations.push({ scenario: current, ...observation });
    }
    async function pair(first, second, fault = null, candidateBarrier = false) {
      const held = gate(), release = gate(), waiterReady = gate(), candidates = gate(); const pids = [], keys = []; let candidateCount = 0;
      transactionIndex = 0;
      control = { session(n, pid) { pids[n] = pid; }, beforeLock(n, key) { keys[n] = key; if (n === 1) waiterReady.release(); },
        async afterLock(n) { if (n === 0) { held.release(); await release.promise; if (fault === 'abort') throw new Error('DELIBERATE_LOCK_HOLDER_ABORT'); } },
        insert(n, args) { return n === 0 && fault ? { ...args, data: { ...args.data, tokenHash: fault } } : args; },
        async candidate() { if (candidateBarrier) { if (++candidateCount === 2) candidates.release(); await candidates.promise; } } };
      const a = first(); a.catch(() => {});
      let b, settled;
      try {
        if (candidateBarrier) { b = second(); b.catch(() => {}); settled = Promise.allSettled([a, b]); }
        await held.promise;
        if (!b) { b = second(); b.catch(() => {}); settled = Promise.allSettled([a, b]); }
        await waiterReady.promise; assert.equal(keys[0], keys[1]); await waitForAdvisory(pids[1], pids[0]); release.release();
        return await settled;
      } finally { release.release(); held.release(); waiterReady.release(); candidates.release(); if (settled) await settled; else await Promise.allSettled([a]); control = null; }
    }
    const legacy = async () => { const token = await login(); const r = await row(token); await owner.refreshToken.update({ where: { id: r.id }, data: { familyId: null } }); return { token, original: { ...r, familyId: null }, canonical: legacyRefreshFamily(users[0].companyId, users[0].id, r.id) }; };
    const assertOneWinner = outcomes => { assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1); const error = outcomes.find(r => r.status === 'rejected').reason; assert.equal(error.code, 'TOKEN_REVOKED'); assert.equal(error.statusCode, 401); };
    const cases = {
      async A() { const token = await login(), r = await row(token), before = await audits(); const child = await refresh(token); assert((await row(token)).isRevoked); assert(!(await row(child)).isRevoked); assert.equal((await family(r.familyId)).length, 2); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), response: 'SUCCESS', replacements: 1 }; },
      async B() { const token = await login(), r = await row(token), before = await audits(); const outcomes = await pair(() => refresh(token), () => refresh(token)); assertOneWinner(outcomes); const rows = await family(r.familyId); assert.equal(rows.length, 2); assert(rows.every(r => r.isRevoked)); const winner = outcomes.find(r => r.status === 'fulfilled').value; await deny(winner); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1, ACCESS_DENIED: 2 }), replacements: 1, replacementUsable: false }; },
      async C() { const token = await login(), r = await row(token), before = await audits(); transactionIndex = 0; control = { insert(n, args) { return { ...args, data: { ...args.data, tokenHash: r.tokenHash } }; } }; await assert.rejects(refresh(token), e => { result.expectedErrors.push(h.diagnostic(e, 'C deliberate insertion fault')); return e.code === 'P2002'; }); control = null; assert.deepEqual(await row(token), r); assert.equal((await family(r.familyId)).length, 1); await auditExpected(before, {}); await refresh(token); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), rollback: true }; },
      async D() { const token = await login(), r = await row(token); await refresh(token); const before = await audits(); await deny(token); assert((await family(r.familyId)).every(r => r.isRevoked)); assert.equal((await family(r.familyId)).length, 2); return { auditDelta: await auditExpected(before, { ACCESS_DENIED: 1 }) }; },
      async E() { const token = await login(), other = await login(), r = await row(token), untouched = await row(other); await refresh(token); await deny(token); assert.deepEqual(await row(other), untouched); const before = await audits(); await refresh(other); assert((await family(r.familyId)).every(r => r.isRevoked)); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), unrelatedUnchangedBeforeOwnRotation: true }; },
      async F() { const token = await login(), r = await row(token), before = await audits(); const outcomes = await pair(() => refresh(token), () => refresh(token), r.tokenHash); assert.equal(outcomes[0].status, 'rejected'); assert.equal(outcomes[0].reason.code, 'P2002'); assert.equal(outcomes[1].status, 'fulfilled'); const rows = await family(r.familyId); assert.equal(rows.length, 2); assert.equal(rows.filter(r => !r.isRevoked).length, 1); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }) }; },
      async G() { const schedules = []; for (const rotationFirst of [true, false]) { const parent = await login(), r = await row(parent), child = await refresh(parent), before = await audits(); const outcomes = rotationFirst ? await pair(() => refresh(child), () => refresh(parent)) : await pair(() => refresh(parent), () => refresh(child)); if (rotationFirst) { assert.equal(outcomes[0].status, 'fulfilled'); assert.equal(outcomes[1].reason.code, 'TOKEN_REVOKED'); } else for (const outcome of outcomes) { assert.equal(outcome.status, 'rejected'); assert.equal(outcome.reason.code, 'TOKEN_REVOKED'); } const rows = await family(r.familyId); assert.equal(rows.length, rotationFirst ? 3 : 2); assert(rows.every(r => r.isRevoked)); schedules.push({ schedule: rotationFirst ? 'G1' : 'G2', rows: rows.length, active: 0, auditDelta: await auditExpected(before, rotationFirst ? { TOKEN_REFRESH: 1, ACCESS_DENIED: 1 } : { ACCESS_DENIED: 2 }) }); } return { schedules }; },
      async H() { const rows = await owner.auditLog.findMany(); const diagnostic = JSON.stringify({ logs, audits: rows, errors: result.expectedErrors, results: result.scenarios }); assert(!/postgres(?:ql)?:\/\//i.test(diagnostic)); for (const secret of secretsSeen) assert(!diagnostic.includes(secret)); return { rawSecretMatches: 0, capturedLogs: logs.length, audits: rows.length }; },
      async I() { const first = await login(), r = await row(first); const issued = TokenService.generateAuthTokens(users[0].id, users[0].companyId, 'COMPANY_ADMIN', r.familyId); const other = remember(issued.tokens); await owner.refreshToken.create({ data: { userId: users[0].id, tokenHash: issued.tokenHash, familyId: issued.familyId, expiresAt: issued.expiresAt } }); const before = await audits(); const outcomes = await pair(() => refresh(first), () => refresh(other)); assert(outcomes.every(r => r.status === 'fulfilled')); assert.equal((await family(r.familyId)).length, 4); await deny(first); assert((await family(r.familyId)).every(r => r.isRevoked)); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 2, ACCESS_DENIED: 1 }) }; },
      async J() { const parent = await login(), r = await row(parent), child = await refresh(parent); await deny(parent); const before = await audits(), rows = await family(r.familyId); await deny(child); const stable = values => values.map(({ updatedAt, ...row }) => row); assert.deepEqual(stable(await family(r.familyId)), stable(rows)); return { auditDelta: await auditExpected(before, { ACCESS_DENIED: 1 }) }; },
      async K() { const schedules = []; for (const logoutFirst of [true, false]) { const token = await login(), r = await row(token), before = await audits(); const logout = () => AuthService.logout(token, users[0].id, users[0].companyId); const outcomes = logoutFirst ? await pair(logout, () => refresh(token)) : await pair(() => refresh(token), logout); assert.equal(outcomes[0].status, 'fulfilled'); if (logoutFirst) assert.equal(outcomes[1].reason.code, 'TOKEN_REVOKED'); else assert.equal(outcomes[1].status, 'fulfilled'); const rows = await family(r.familyId); assert.equal(rows.length, logoutFirst ? 1 : 2); assert.equal(rows.filter(r => !r.isRevoked).length, logoutFirst ? 0 : 1); const delta = await auditExpected(before, logoutFirst ? { ACCESS_DENIED: 1 } : { TOKEN_REFRESH: 1 }); assert.equal(delta.LOGOUT, 1); schedules.push({ logoutFirst, active: logoutFirst ? 0 : 1, auditDelta: delta }); } return { schedules }; },
      async L() { const token = await login(), r = await row(token), before = await audits(), held = gate(), release = gate(), ready = gate(); let blocker, waiter;
        control = { queryFailure: true }; try { await assert.rejects(refresh(token), e => { result.expectedErrors.push(h.diagnostic(e, 'L deliberate advisory query failure')); return e.code === 'P2010' && e.meta?.code === '22P02'; }); } finally { control = null; }
        assert.deepEqual(await row(token), r);
        const external = owner.$transaction(async tx => { const [p] = await tx.$queryRawUnsafe('SELECT pg_backend_pid() pid'); blocker = p.pid; const lockKey = refreshFamilyLockKey(users[0].companyId, users[0].id, r.familyId); await tx.$queryRaw`SELECT pg_advisory_xact_lock(${lockKey}::bigint)::text`; held.release(); await release.promise; }, { timeout: 15000 }); external.catch(() => {});
        try { await held.promise; control = { lockTimeout: true, session(n, pid) { waiter = pid; }, beforeLock() { ready.release(); } }; const operation = refresh(token); operation.catch(() => {}); await ready.promise; await waitForAdvisory(waiter, blocker); await assert.rejects(operation, e => { result.expectedErrors.push(h.diagnostic(e, 'L advisory timeout')); return e.code === 'P2010' && e.meta?.code === '55P03'; }); } finally { release.release(); held.release(); ready.release(); await external; control = null; }
        assert.deepEqual(await row(token), r); assert.equal((await family(r.familyId)).length, 1); return { auditDelta: await auditExpected(before, {}), unlockedFallback: false }; },
      async M() { const token = await login(), r = await row(token), before = await audits(); const outcomes = await pair(() => refresh(token), () => refresh(token), 'abort'); assert.equal(outcomes[0].status, 'rejected'); assert.equal(outcomes[0].reason.message, 'DELIBERATE_LOCK_HOLDER_ABORT'); assert.equal(outcomes[1].status, 'fulfilled'); const rows = await family(r.familyId); assert.equal(rows.length, 2); assert.equal(rows.filter(r => !r.isRevoked).length, 1); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), releasedOnRollback: true }; },
      async N() { const token = await login(), foreign = await login(1), r = await row(token), untouched = await row(foreign); await owner.refreshToken.update({ where: { id: r.id }, data: { userId: users[1].id } }); const baseline = await row(token), before = await audits(); await assert.rejects(refresh(token), e => e.code === 'PERMISSION_TENANT_MISMATCH' && e.statusCode === 403); assert.deepEqual(await row(token), baseline); assert.deepEqual(await row(foreign), untouched); await auditExpected(before, {}); await refresh(foreign); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), foreignTokenPreserved: true }; },
      async O() { const token = await login(), r = await row(token), before = await audits(); runtime.auditLog.create = args => originalAuditCreate({ ...args, data: { ...args.data, companyId: '00000000-0000-0000-0000-000000000000' } }); try { await refresh(token); await deny(token); } finally { runtime.auditLog.create = originalAuditCreate; } assert.equal((await family(r.familyId)).length, 2); assert((await family(r.familyId)).every(r => r.isRevoked)); assert(logs.some(line => line.includes('Failed to write audit log entry'))); return { auditDelta: await auditExpected(before, {}), committedRevocationDespiteAuditFailure: true }; },
      async P() { const l = await legacy(), before = await audits(); const child = await refresh(l.token); const rows = await family(l.canonical); assert.equal(rows.length, 2); assert.equal((await row(l.token)).familyId, l.canonical); assert.equal((await row(child)).familyId, l.canonical); assert((await row(l.token)).isRevoked); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), canonicalLinked: true }; },
      async Q() { const l = await legacy(), before = await audits(); const outcomes = await pair(() => refresh(l.token), () => refresh(l.token), null, true); assertOneWinner(outcomes); const rows = await family(l.canonical); assert.equal(rows.length, 2); assert(rows.every(r => r.isRevoked)); assert.equal((await row(l.token)).familyId, l.canonical); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1, ACCESS_DENIED: 1 }), canonicalLockIdentityShared: true }; },
      async R() { const l = await legacy(); await refresh(l.token); const before = await audits(); await deny(l.token); const rows = await family(l.canonical); assert.equal(rows.length, 2); assert(rows.every(r => r.isRevoked)); return { auditDelta: await auditExpected(before, { ACCESS_DENIED: 1 }) }; },
      async S() { const l = await legacy(), before = await audits(); transactionIndex = 0; control = { insert(n, args) { return { ...args, data: { ...args.data, tokenHash: l.original.tokenHash } }; } }; try { await assert.rejects(refresh(l.token), e => { result.expectedErrors.push(h.diagnostic(e, 'S deliberate insertion fault')); return e.code === 'P2002'; }); } finally { control = null; } assert.deepEqual(await row(l.token), l.original); assert.equal((await family(l.canonical)).length, 0); await auditExpected(before, {}); await refresh(l.token); return { auditDelta: await auditExpected(before, { TOKEN_REFRESH: 1 }), legacyAssignmentRolledBack: true }; },
      async T() { const l = await legacy(); const child = await refresh(l.token); const before = await audits(); await deny(l.token); await auditExpected(before, { ACCESS_DENIED: 1 });
        const ordinary = await login(), r = await row(ordinary); await owner.refreshToken.update({ where: { id: r.id }, data: { familyId: 'synthetic-mismatch-' + crypto.randomUUID() } }); const changed = await row(ordinary), baselineAudit = await audits(); await assert.rejects(refresh(ordinary), e => e.code === 'INVALID_REFRESH_TOKEN' && e.statusCode === 401); assert.deepEqual(await row(ordinary), changed); await auditExpected(baselineAudit, {});
        const revoked = await legacy(); await owner.refreshToken.update({ where: { id: revoked.original.id }, data: { isRevoked: true } }); const oldState = await row(revoked.token), oldAudit = await audits(); await deny(revoked.token); assert.deepEqual(await row(revoked.token), oldState); assert.equal((await family(revoked.canonical)).length, 0); await auditExpected(oldAudit, { ACCESS_DENIED: 1 });
        // Explicitly approved synthetic claimless legacy issuer: never signs for
        // a real user or copies an existing session. Production expiration is kept.
        const seed = await login(), seedRow = await row(seed), jwt = require('jsonwebtoken'); const payload = jwt.verify(seed, secrets.refresh); delete payload.familyId; payload.jti = crypto.randomUUID(); const claimless = jwt.sign(payload, secrets.refresh); secretsSeen.push(claimless);
        await owner.refreshToken.create({ data: { userId: users[0].id, tokenHash: TokenService.hashToken(claimless), familyId: null, expiresAt: seedRow.expiresAt } });
        const missing = await row(claimless), missingFamily = legacyRefreshFamily(users[0].companyId, users[0].id, missing.id), missingAudit = await audits(); await refresh(claimless); await deny(claimless); assert.equal((await family(missingFamily)).length, 2); assert((await family(missingFamily)).every(r => r.isRevoked));
        return { staleRootClaimSupported: true, ordinaryMismatchRejected: true, revokedNullRootRejectedWithoutLineage: true, claimlessRootSupported: true, auditDelta: await auditExpected(missingAudit, { TOKEN_REFRESH: 1, ACCESS_DENIED: 1 }) }; },
    };
    stage = 'regression execution'; let failed = false;
    // H observes the complete run, including any failure, and is read-only.
    for (const name of h.SCENARIOS.filter(n => n !== 'H')) {
      if (failed) { result.scenarios[name] = { status: 'NOT EXECUTED', reason: 'PRIOR_FAILURE' }; h.writeEvidence(m.evidenceDirectory, 'scenario-' + name + '.json', result.scenarios[name], key); continue; }
      current = name; transactionIndex = 0;
      const auditBefore = await audits(), tokenBefore = await tokenSnapshot();
      try { const output = await cases[name](); result.scenarios[name] = { status: 'PASS', definition: DEFINITIONS[name], ...output }; }
      catch (e) { failed = true; result.scenarios[name] = { status: 'FAIL', definition: DEFINITIONS[name], diagnostic: h.diagnostic(e, name) }; }
      finally { control = null; for (const g of gates) g.release(); gates.clear(); }
      result.scenarios[name].tokenStateBefore = tokenBefore;
      result.scenarios[name].tokenStateAfter = await tokenSnapshot();
      result.scenarios[name].observedAuditDelta = auditDifference(auditBefore, await audits());
      h.writeEvidence(m.evidenceDirectory, 'scenario-' + name + '.json', result.scenarios[name], key);
    }
    current = 'H'; try { result.scenarios.H = { status: 'PASS', ...await cases.H() }; } catch (e) { result.scenarios.H = { status: 'FAIL', diagnostic: h.diagnostic(e, 'H') }; }
    h.writeEvidence(m.evidenceDirectory, 'scenario-H.json', result.scenarios.H, key);
    stage = 'read-only final reconciliation'; await h.target(owner, c, m.ownerRole); await h.target(runtime, c, m.runtimeRole); result.migrations = await h.migrationState(owner); result.privileges = await h.privileges(runtime, m);
    const finalSchema = await owner.$queryRawUnsafe("SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position"); assert.deepEqual(finalSchema, c.schema); result.schemaUnchanged = true;
    const finalCounts = await h.counts(owner), authTables = new Set(['companies', 'users', 'roles', 'permissions', 'role_permissions', 'refresh_tokens', 'audit_logs']);
    for (const [table, count] of Object.entries(finalCounts)) if (!authTables.has(table)) assert.equal(count, c.preFixture[table]);
    assert.equal(finalCounts.companies, 2); assert.equal(finalCounts.users, 2); assert.equal(finalCounts.roles, 1); assert.equal(finalCounts.permissions, 1); assert.equal(finalCounts.role_permissions, 1);
    result.finalCounts = finalCounts; result.auditCounts = await audits(); result.database = m.database; result.oid = c.oid; result.cluster = c.cluster;
    result.overall = Object.values(result.scenarios).every(s => s.status === 'PASS') ? 'PASS' : 'FAIL';
  } catch (e) { result.overall = 'FAIL'; result.failure = h.diagnostic(e, stage); }
  finally {
    for (const g of gates) g.release();
    if (runtime && originalTransaction) runtime.$transaction = originalTransaction;
    if (runtime && originalCandidate) runtime.refreshToken.findUnique = originalCandidate;
    if (runtime && originalAuditCreate) runtime.auditLog.create = originalAuditCreate;
    await runtime?.$disconnect(); await owner?.$disconnect();
    for (const [method, fn] of Object.entries(savedConsole)) console[method] = fn;
    for (const scenario of h.SCENARIOS) if (!result.scenarios[scenario]) result.scenarios[scenario] = { status: 'NOT EXECUTED', reason: 'SETUP_OR_INFRASTRUCTURE_FAILURE' };
    if (m && key) {
      // Signed, additive report plus hash-bound final attestation, including FAIL.
      h.writeEvidence(m.evidenceDirectory, 'verification.json', result, key);
      const files = fs.readdirSync(m.evidenceDirectory).filter(f => f !== 'private-secrets.json' && f.endsWith('.json'));
      h.writeEvidence(m.evidenceDirectory, 'final-attestation.json', { overall: result.overall, database: m.database, oid: c?.oid,
        manifestHash: process.env.JAAZEX_FAMILY_CHILD_MANIFEST_HASH, files: Object.fromEntries(files.map(f => [f, h.hash(fs.readFileSync(path.join(m.evidenceDirectory, f)))])), createdAt: new Date().toISOString() }, key);
    }
    console.log(JSON.stringify({ status: result.overall, scenarios: Object.fromEntries(Object.entries(result.scenarios).map(([n, r]) => [n, r.status])) }));
    if (result.overall !== 'PASS') process.exitCode = 1;
  }
}
if (require.main === module) run().catch(() => { console.error('PRIVATE_REGRESSION_FAILURE'); process.exitCode = 1; });
module.exports = { DEFINITIONS, deferred, boundedPoll };
