import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), candidate: vi.fn(), globalUser: vi.fn(), userUpdate: vi.fn(), role: vi.fn(), plan: vi.fn(),
  verify: vi.fn(), hash: vi.fn(), generate: vi.fn(), audit: vi.fn(), passwordVerify: vi.fn(), passwordHash: vi.fn(),
  activationVerify: vi.fn(), consumeActivation: vi.fn(), companyCode: vi.fn(),
}));
// Real configuration/database imports are forbidden in this isolated unit suite.
vi.mock('../../src/config/env', () => { throw new Error('Unit tests must not load environment configuration'); });
vi.mock('../../src/config/database', () => ({ prisma: {
  $transaction: mocks.transaction, refreshToken: { findUnique: mocks.candidate },
  user: { findUnique: mocks.globalUser, update: mocks.userUpdate }, role: { findUnique: mocks.role }, plan: { findUnique: mocks.plan },
} }));
vi.mock('../../src/services/token.service', () => ({ TokenService: { verifyRefreshToken: mocks.verify, hashToken: mocks.hash, generateAuthTokens: mocks.generate } }));
vi.mock('../../src/services/audit.service', () => ({ AuditService: { log: mocks.audit } }));
vi.mock('../../src/services/password.service', () => ({ PasswordService: { verify: mocks.passwordVerify, hash: mocks.passwordHash } }));
vi.mock('../../src/services/company-id.service', () => ({ CompanyIdService: { generateCompanyId: mocks.companyCode } }));
vi.mock('../../src/services/activation-code.service', () => ({ ActivationCodeService: { verifyCode: mocks.activationVerify, consumeCode: mocks.consumeActivation } }));
import { AuthService } from '../../src/services/auth.service';
import { refreshFamilyLockKey, legacyRefreshFamily, lockRefreshFamily } from '../../src/services/refresh-family-lock.service';

interface Row { id: string; userId: string; tokenHash: string; familyId: string | null; isRevoked: boolean; expiresAt: Date }
const original = (): Row => ({ id: 'old', userId: 'user', tokenHash: 'old-hash', familyId: 'family', isRevoked: false, expiresAt: new Date('2099-01-01T00:00:00Z') });
const activeUser = () => ({ id: 'user', companyId: 'company', status: 'ACTIVE', email: 'unit@example.test', fullName: 'Unit User',
  company: { id: 'company', status: 'ACTIVE', country: 'INDIA', currency: 'INR', companyCode: 'UNIT', name: 'Unit' },
  role: { id: 'role', name: 'COMPANY_ADMIN', rolePermissions: [{ permission: { name: 'users.read' } }] }, permissionGrants: [],
});
type Options = { concurrentReads?: boolean; failCreate?: boolean; failLock?: boolean; failRevoke?: boolean; zeroConsume?: boolean; onLock?: (rows: Row[]) => void };

// Transaction/lock simulation, NOT a PostgreSQL concurrency proof. Candidate
// reads may be stale; family lock acquisition refreshes the transaction snapshot.
function database(options: Options = {}) {
  const state = { rows: [original()], consumed: 0, assignments: 0, creates: 0, commits: 0, events: [] as string[], txs: [] as any[], user: activeUser() };
  const tails = new Map<string, Promise<void>>();
  let reads = 0;
  let releaseReads!: () => void;
  const readBarrier = new Promise<void>(resolve => { releaseReads = resolve; });
  mocks.candidate.mockImplementation(async ({ where }) => {
    state.events.push('candidate');
    const row = structuredClone(state.rows.find(row => row.tokenHash === where.tokenHash) ?? null);
    if (options.concurrentReads) { if (++reads === 2) releaseReads(); await readBarrier; }
    return row && { ...row, user: { companyId: state.user.companyId } };
  });
  mocks.transaction.mockImplementation(async (callback, transactionOptions) => {
    if (transactionOptions) expect(transactionOptions).toEqual({ isolationLevel: 'ReadCommitted' });
    let working: Row[] | undefined, baseline: Row[] = [];
    let release: (() => void) | undefined;
    let consumed = 0, assignments = 0, creates = 0;
    const tx = {
      $queryRaw: vi.fn(async (sql, key) => {
        state.events.push('lock');
        expect(sql.join('?')).toBe('SELECT pg_advisory_xact_lock(?::bigint)::text');
        expect(typeof key).toBe('string');
        if (options.failLock) throw new Error('Synthetic lock unavailable');
        const previous = tails.get(key) ?? Promise.resolve();
        tails.set(key, new Promise<void>(resolve => { release = resolve; }));
        await previous;
        options.onLock?.(state.rows);
        baseline = structuredClone(state.rows); working = structuredClone(state.rows);
      }),
      refreshToken: {
        findUnique: vi.fn(async ({ where }) => {
          state.events.push('reread'); expect(working).toBeDefined();
          const row = structuredClone(working!.find(row => row.tokenHash === where.tokenHash) ?? null);
          return row && { ...row, user: { companyId: state.user.companyId } };
        }),
        updateMany: vi.fn(async ({ where, data }) => {
          expect(working).toBeDefined(); state.events.push(data.familyId ? 'assign' : where.id ? 'consume' : 'revoke');
          if (!where.id && options.failRevoke) throw new Error('Synthetic revocation unavailable');
          if (where.id && data.isRevoked && options.zeroConsume) return { count: 0 };
          let count = 0;
          for (const row of working!) {
            const matches = Object.entries(where).every(([field, value]) => field === 'user' ? (value as any).companyId === state.user.companyId : (row as any)[field] === value);
            if (matches) { Object.assign(row, data); count++; }
          }
          if (data.familyId) assignments += count;
          else if (where.id && where.isRevoked === false) consumed += count;
          return { count };
        }),
        create: vi.fn(async ({ data }) => {
          state.events.push('create'); expect(working).toBeDefined();
          if (options.failCreate) throw new Error('Synthetic replacement persistence failure');
          working!.push({ id: 'child-' + data.tokenHash, isRevoked: false, ...data }); creates++;
        }),
      },
      user: { findUnique: vi.fn(async () => state.user), create: vi.fn(async () => state.user) },
      company: { create: vi.fn(async () => state.user.company) }, companySubscription: { create: vi.fn(async () => ({})) },
    };
    state.txs.push(tx);
    try {
      const result = await callback(tx);
      if (working) for (const row of working) {
        const before = baseline.find(b => b.id === row.id);
        if (JSON.stringify(before) !== JSON.stringify(row)) {
          const i = state.rows.findIndex(r => r.id === row.id);
          if (i < 0) state.rows.push(row); else state.rows[i] = row;
        }
      }
      state.consumed += consumed; state.assignments += assignments; state.creates += creates; state.commits++; state.events.push('commit');
      return result;
    } finally { release?.(); }
  });
  return state;
}

beforeEach(() => {
  vi.resetAllMocks();
  const issued = new Map<string, { hash: string; familyId: string }>(); let sequence = 0;
  mocks.verify.mockImplementation(raw => ({ userId: 'user', companyId: 'company', familyId: issued.get(raw)?.familyId ?? 'family' }));
  mocks.hash.mockImplementation(raw => issued.get(raw)?.hash ?? (raw === 'other-input' ? 'other-hash' : 'old-hash'));
  mocks.generate.mockImplementation((userId, companyId, role, family = 'new-family') => {
    const n = ++sequence, raw = 'synthetic-refresh-' + n, hash = 'child-hash-' + n;
    issued.set(raw, { hash, familyId: family });
    return { tokens: { accessToken: 'synthetic-access-' + n, refreshToken: raw, expiresIn: '15m' }, tokenHash: hash, familyId: family, expiresAt: new Date('2099-01-01T00:00:00Z') };
  });
  mocks.globalUser.mockResolvedValue(activeUser()); mocks.userUpdate.mockResolvedValue(activeUser());
  mocks.role.mockResolvedValue(activeUser().role); mocks.plan.mockResolvedValue({ id: 'plan' });
  mocks.passwordVerify.mockResolvedValue(true); mocks.passwordHash.mockResolvedValue('synthetic-password-hash');
  mocks.activationVerify.mockResolvedValue({ valid: true }); mocks.consumeActivation.mockResolvedValue(undefined); mocks.companyCode.mockResolvedValue('UNIT');
  mocks.audit.mockResolvedValue(undefined);
});

describe('family synchronization and atomic refresh (no database)', () => {
  it('locks before reread and mutation, uses the same tx, commits before returning', async () => {
    const s = database(); const result = await AuthService.refresh('synthetic-input');
    expect(s.events).toEqual(['candidate', 'lock', 'reread', 'consume', 'create', 'commit']);
    expect(s.txs[0].$queryRaw).toHaveBeenCalledTimes(1); expect(s.txs[0].refreshToken.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ expiresIn: '15m' }); expect(s.consumed).toBe(1); expect(s.creates).toBe(1);
    expect(s.rows.map(r => r.isRevoked)).toEqual([true, false]);
  });
  it('rechecks revoked state after acquiring the lock instead of trusting candidate state', async () => {
    const s = database({ onLock: rows => { rows[0].isRevoked = true; } });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' });
    expect(s.consumed).toBe(0); expect(s.creates).toBe(0); expect(s.commits).toBe(1);
  });
  it('serializes stale concurrent requests: one replacement then strict family revocation', async () => {
    const s = database({ concurrentReads: true });
    const results = await Promise.allSettled([AuthService.refresh('synthetic-input'), AuthService.refresh('synthetic-input')]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((results.find(r => r.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ code: 'TOKEN_REVOKED', statusCode: 401 });
    expect(s.consumed).toBe(1); expect(s.creates).toBe(1); expect(s.rows.every(r => r.isRevoked)).toBe(true);
  });
  it.each([true, false])('simulates descendant rotation overlapping reuse, revocation starts first=%s', async revokeFirst => {
    const options: Options = {}; const s = database(options);
    const child = await AuthService.refresh('synthetic-input'); options.concurrentReads = true;
    const operations = revokeFirst
      ? [AuthService.refresh('synthetic-input'), AuthService.refresh(child.refreshToken)]
      : [AuthService.refresh(child.refreshToken), AuthService.refresh('synthetic-input')];
    const results = await Promise.allSettled(operations);
    const parentIndex = revokeFirst ? 0 : 1;
    expect(results[parentIndex].status).toBe('rejected');
    expect((results[parentIndex] as PromiseRejectedResult).reason.code).toBe('TOKEN_REVOKED');
    expect(s.rows.every(row => row.isRevoked)).toBe(true);
    expect(s.rows).toHaveLength(revokeFirst ? 2 : 3);
  });
  it('rolls back consumption and replacement and permits retry after write failure', async () => {
    const options = { failCreate: true }; const s = database(options);
    await expect(AuthService.refresh('synthetic-input')).rejects.toThrow('Synthetic replacement persistence failure');
    expect(s.rows).toEqual([original()]); expect(s.commits).toBe(0); expect(mocks.audit).not.toHaveBeenCalled();
    options.failCreate = false; await AuthService.refresh('synthetic-input'); expect(s.creates).toBe(1);
  });
  it('commits reuse revocation before its public error and preserves unrelated families', async () => {
    const s = database(); await AuthService.refresh('synthetic-input');
    s.rows.push({ ...original(), id: 'other', tokenHash: 'other-hash', familyId: 'other' });
    mocks.audit.mockImplementation(async () => { expect(s.events.at(-1)).toBe('commit'); });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' });
    expect(s.rows.filter(r => r.familyId === 'family').every(r => r.isRevoked)).toBe(true);
    expect(s.rows.find(r => r.id === 'other')!.isRevoked).toBe(false);
  });
  it('family revocation never crosses user ownership even if stored family strings collide', async () => {
    const s = database(); s.rows[0].isRevoked = true;
    s.rows.push({ ...original(), id: 'foreign', userId: 'foreign-user', tokenHash: 'foreign-hash' });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' });
    expect(s.rows.find(r => r.id === 'foreign')!.isRevoked).toBe(false);
  });
  it('retains conditional-consumption failure handling with no replacement', async () => {
    const s = database({ zeroConsume: true });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' }); expect(s.creates).toBe(0);
  });
  it('does not bypass lock failure or disguise it as an authentication rejection', async () => {
    const s = database({ failLock: true });
    const error = await AuthService.refresh('synthetic-input').catch(e => e);
    expect(error.message).toBe('Synthetic lock unavailable'); expect(error.code).toBeUndefined();
    expect(s.txs[0].refreshToken.updateMany).not.toHaveBeenCalled(); expect(s.txs[0].refreshToken.create).not.toHaveBeenCalled(); expect(s.commits).toBe(0);
  });
  it('propagates revocation failure and never reports a committed authentication denial', async () => {
    const s = database({ failRevoke: true }); s.rows[0].isRevoked = true;
    await expect(AuthService.refresh('synthetic-input')).rejects.toThrow('Synthetic revocation unavailable'); expect(s.commits).toBe(0);
  });
  it('releases a simulated lock after rollback so the next transaction succeeds', async () => {
    const options = { failCreate: true }; const s = database(options);
    await AuthService.refresh('synthetic-input').catch(() => {}); options.failCreate = false;
    await AuthService.refresh('synthetic-input'); expect(s.creates).toBe(1);
  });
  it.each(['missing', 'expired', 'inactive'])('preserves %s token/account errors without replacement', async kind => {
    const s = database();
    if (kind === 'missing') s.rows = [];
    if (kind === 'expired') s.rows[0].expiresAt = new Date('2000-01-01T00:00:00Z');
    if (kind === 'inactive') s.user.status = 'INACTIVE';
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: kind === 'missing' ? 'INVALID_REFRESH_TOKEN' : kind === 'expired' ? 'REFRESH_TOKEN_EXPIRED' : 'ACCOUNT_INACTIVE' }); expect(s.creates).toBe(0);
  });
  it('preserves signature/type/expiry verification errors before any candidate query', async () => {
    database(); const denied = Object.assign(new Error('Expired'), { code: 'REFRESH_TOKEN_EXPIRED' }); mocks.verify.mockImplementationOnce(() => { throw denied; });
    await expect(AuthService.refresh('synthetic-input')).rejects.toBe(denied); expect(mocks.candidate).not.toHaveBeenCalled();
  });
  it.each(['tenant', 'user'])('rejects cross-%s ownership before locking', async kind => {
    const s = database(); mocks.verify.mockReturnValueOnce({ userId: kind === 'user' ? 'foreign' : 'user', companyId: kind === 'tenant' ? 'foreign' : 'company', familyId: 'family' });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'PERMISSION_TENANT_MISMATCH' }); expect(s.txs).toHaveLength(0);
  });
  it('rejects ordinary JWT/database family mismatch without writes', async () => {
    const s = database(); mocks.verify.mockReturnValueOnce({ userId: 'user', companyId: 'company', familyId: 'foreign-family' });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN' }); expect(s.creates).toBe(0); expect(s.consumed).toBe(0);
  });
  it('rechecks family identity after lock acquisition and fails closed if it changed', async () => {
    const s = database({ onLock: rows => { rows[0].familyId = 'changed'; } });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'PERMISSION_TENANT_MISMATCH' }); expect(s.creates).toBe(0);
  });
  it.each([null, undefined, 42, ''])('rejects malformed ordinary family claim %s', async familyId => {
    const s = database(); mocks.verify.mockReturnValueOnce({ userId: 'user', companyId: 'company', familyId });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN' }); expect(s.creates).toBe(0);
  });
});

describe('legacy compatibility (no database)', () => {
  it('atomically assigns canonical family, consumes and creates a linked replacement', async () => {
    const s = database(); s.rows[0].familyId = null;
    const canonical = legacyRefreshFamily('company', 'user', 'old');
    const tokens = await AuthService.refresh('synthetic-input');
    expect(s.events).toEqual(['candidate', 'lock', 'reread', 'assign', 'consume', 'create', 'commit']);
    expect(s.rows.every(r => r.familyId === canonical)).toBe(true); expect(s.assignments).toBe(1);
    // Newly issued descendants verify against the same canonical family.
    await AuthService.refresh(tokens.refreshToken); expect(s.rows).toHaveLength(3);
    expect(s.rows.every(r => r.familyId === canonical)).toBe(true);
  });
  it('reusing the promoted original revokes every canonical descendant despite its old claim', async () => {
    const s = database(); s.rows[0].familyId = null;
    await AuthService.refresh('synthetic-input');
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' }); expect(s.rows.every(r => r.isRevoked)).toBe(true);
  });
  it('accepts an absent legacy JWT family claim without losing lineage', async () => {
    const s = database(); s.rows[0].familyId = null; mocks.verify.mockReturnValue({ userId: 'user', companyId: 'company' });
    await AuthService.refresh('synthetic-input'); await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' }); expect(s.rows.every(r => r.isRevoked)).toBe(true);
  });
  it('rolls back legacy assignment and consumption when replacement insertion fails', async () => {
    const s = database({ failCreate: true }); s.rows[0].familyId = null; const before = structuredClone(s.rows);
    await expect(AuthService.refresh('synthetic-input')).rejects.toThrow('Synthetic replacement persistence failure'); expect(s.rows).toEqual(before); expect(s.assignments).toBe(0); expect(s.commits).toBe(0);
  });
  it('concurrent legacy candidates use one canonical identity and exactly one assignment', async () => {
    const s = database({ concurrentReads: true }); s.rows[0].familyId = null;
    const results = await Promise.allSettled([AuthService.refresh('synthetic-input'), AuthService.refresh('synthetic-input')]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect(s.assignments).toBe(1); expect(s.creates).toBe(1);
    expect(s.rows.every(r => r.familyId === legacyRefreshFamily('company', 'user', 'old') && r.isRevoked)).toBe(true);
  });
  it('rejects a revoked null-family token without inventing lineage or modifying other rows', async () => {
    const s = database(); s.rows[0].familyId = null; s.rows[0].isRevoked = true; const before = structuredClone(s.rows);
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'TOKEN_REVOKED' }); expect(s.rows).toEqual(before); expect(s.assignments).toBe(0); expect(s.creates).toBe(0);
  });
  it('legacy claim exceptions never bypass tenant ownership validation', async () => {
    const s = database(); s.rows[0].familyId = null; mocks.verify.mockReturnValueOnce({ userId: 'user', companyId: 'foreign', familyId: 'foreign-family' });
    await expect(AuthService.refresh('synthetic-input')).rejects.toMatchObject({ code: 'PERMISSION_TENANT_MISMATCH' }); expect(s.assignments).toBe(0);
  });
});

describe('issuance, logout and diagnostics (no database)', () => {
  it('logout locks and rereads but revokes only the supplied token', async () => {
    const s = database(); s.rows.push({ ...original(), id: 'child', tokenHash: 'other-hash' });
    await AuthService.logout('synthetic-input'); expect(s.rows.map(r => r.isRevoked)).toEqual([true, false]); expect(s.events.slice(0, 3)).toEqual(['candidate', 'lock', 'reread']);
  });
  it('logout of an already-consumed token leaves its issued replacement unchanged', async () => {
    const s = database(); await AuthService.refresh('synthetic-input'); await AuthService.logout('synthetic-input'); expect(s.rows.map(r => r.isRevoked)).toEqual([true, false]);
  });
  it('logout rejects foreign authenticated ownership without token mutation', async () => {
    const s = database(); await expect(AuthService.logout('synthetic-input', 'foreign', 'company')).rejects.toMatchObject({ code: 'PERMISSION_TENANT_MISMATCH' }); expect(s.txs).toHaveLength(0);
  });
  it('login creates a non-null family under its narrow READ COMMITTED transaction', async () => {
    const s = database(); s.rows = []; await AuthService.login({ email: 'unit@example.test', password: 'synthetic-password' });
    expect(s.rows[0].familyId).toBe('new-family'); expect(s.events).toEqual(['lock', 'create', 'commit']); expect(mocks.userUpdate).toHaveBeenCalledTimes(1);
  });
  it('registration issues a non-null family inside its existing transaction, without nesting', async () => {
    const s = database(); s.rows = []; mocks.globalUser.mockResolvedValueOnce(null);
    await AuthService.register({ email: 'unit@example.test', password: 'synthetic-password', fullName: 'Unit User', companyName: 'Unit', country: 'INDIA', activationCode: 'synthetic-code' });
    expect(mocks.transaction).toHaveBeenCalledTimes(1); expect(s.rows[0].familyId).toBe('new-family'); expect(s.events).toEqual(['lock', 'create', 'commit']);
  });
  it('diagnostics and audit arguments contain no raw token, lock key or family identifier', async () => {
    const s = database(); s.rows[0].isRevoked = true; const spies = ['error', 'warn', 'log'].map(k => vi.spyOn(console, k as 'error').mockImplementation(() => {}));
    try {
      const error = await AuthService.refresh('synthetic-input').catch(e => e);
      const diagnostics = JSON.stringify({ message: error.message, code: error.code, audits: mocks.audit.mock.calls, console: spies.map(spy => spy.mock.calls) });
      for (const sensitive of ['synthetic-input', 'synthetic-refresh', 'synthetic-access', 'family', 'old-hash', refreshFamilyLockKey('company', 'user', 'family')]) expect(diagnostics).not.toContain(sensitive);
    } finally { spies.forEach(spy => spy.mockRestore()); }
  });
});

describe('advisory identity helper (no database)', () => {
  it('derives a stable exact signed 64-bit key beyond Number precision', () => {
    const input = ['company', 'user', 'family'];
    const expected = createHash('sha256').update(JSON.stringify(['jaazex:refresh-family-lock:v1', ...input])).digest().readBigInt64BE(0).toString();
    const key = refreshFamilyLockKey(...input as [string, string, string]); expect(key).toBe(expected); expect(key).toBe(refreshFamilyLockKey('company', 'user', 'family'));
    expect(BigInt(key) > BigInt(Number.MAX_SAFE_INTEGER) || BigInt(key) < BigInt(Number.MIN_SAFE_INTEGER)).toBe(true);
    expect(BigInt(key)).toBeGreaterThanOrEqual(-(1n << 63n)); expect(BigInt(key)).toBeLessThan(1n << 63n);
  });
  it('separates tenant, user, family and ambiguous delimiter inputs', () => {
    const values = [refreshFamilyLockKey('c', 'u', 'f'), refreshFamilyLockKey('other', 'u', 'f'), refreshFamilyLockKey('c', 'other', 'f'), refreshFamilyLockKey('c', 'u', 'other'), refreshFamilyLockKey('c:u', 'v', 'f'), refreshFamilyLockKey('c', 'u:v', 'f')]; expect(new Set(values).size).toBe(values.length);
  });
  it('derives deterministic domain-separated legacy identity from immutable scoped token id', () => {
    const a = legacyRefreshFamily('company', 'user', 'old'); expect(a).toMatch(/^legacy:v1:[a-f0-9]{64}$/); expect(a).toBe(legacyRefreshFamily('company', 'user', 'old')); expect(a).not.toBe(legacyRefreshFamily('company', 'user', 'other')); expect(a).not.toBe(legacyRefreshFamily('other', 'user', 'old'));
  });
  it('parameterizes the exact bigint and never swallows query errors', async () => {
    const query = vi.fn().mockRejectedValue(new Error('Synthetic query failure'));
    await expect(lockRefreshFamily({ $queryRaw: query } as any, 'company', 'user', 'family')).rejects.toThrow('Synthetic query failure');
    expect(query.mock.calls[0][1]).toBe(refreshFamilyLockKey('company', 'user', 'family')); expect(query).toHaveBeenCalledTimes(1);
  });
  it('rejects an accidental global client before executing a lock query', async () => {
    const query = vi.fn();
    await expect(lockRefreshFamily({ $queryRaw: query, $transaction: vi.fn() } as any, 'company', 'user', 'family')).rejects.toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(query).not.toHaveBeenCalled();
  });
});
