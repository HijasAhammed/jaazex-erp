import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient, Prisma } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/config/database';
import { env } from '../src/config/env';
import { app } from '../src/app';
import { ActivationCodeService as Codes, ACTIVATION_UNAVAILABLE, NEW_ACTIVATION_FORMAT } from '../src/services/activation-code.service';
import { ActivationBridgeService, saltFingerprint, SEEDED_ACTIVATION_RECORD_ID } from '../src/services/activation-bridge.service';
import { SecurityRateLimitService as Limits } from '../src/services/security-rate-limit.service';
import { SeedService } from '../src/services/seed.service';
import { TokenService } from '../src/services/token.service';
import { AuthService } from '../src/services/auth.service';
import jwt from 'jsonwebtoken';

const companyData = () => ({ companyCode: 'TEST-' + randomUUID(), name: 'Isolated security fixture', country: 'INDIA', currency: 'INR' });
const password = () => 'Aa1!' + randomBytes(24).toString('base64url');
const legacyCode = () => 'JZX-ERP-' + randomBytes(2).toString('hex').toUpperCase() + '-' + randomBytes(2).toString('hex').toUpperCase();
const rollback = new Error('Intentional isolated fixture rollback');

// Each bridge fixture rolls back its complete transaction. No immutable policy is removed or extended.
async function bridgeFixture(
  options: { start?: number; end?: number; listed?: boolean; seeded?: boolean; maxUses?: number; usedCount?: number; status?: string; expired?: boolean; linked?: boolean; consumed?: boolean; wrongFingerprint?: boolean },
  check: (tx: Prisma.TransactionClient, code: string, id: string, companyId: string) => Promise<void>
) {
  try {
    await prisma.$transaction(async tx => {
      const code = legacyCode();
      const id = options.seeded ? SEEDED_ACTIVATION_RECORD_ID : randomUUID();
      const company = await tx.company.create({ data: companyData() });
      const record = await tx.activationCode.create({ data: {
        id, codeHash: Codes.hashCode(code, env.ACTIVATION_LEGACY_SALT), maxUses: options.maxUses ?? 1,
        usedCount: options.usedCount ?? 0, status: options.status ?? 'ACTIVE',
        expiresAt: options.expired ? new Date(Date.now() - 10000) : null,
        consumedAt: options.consumed ? new Date() : null,
        consumedByCompanyId: options.linked ? company.id : null,
      } });
      await tx.activationBridgePolicy.create({ data: {
        id: 1, startsAt: new Date(Date.now() + (options.start ?? -60000)), expiresAt: new Date(Date.now() + (options.end ?? 60000)),
        recordIds: options.listed === false || options.seeded ? [randomUUID()] : [record.id],
        primarySaltFingerprint: options.wrongFingerprint ? 'mismatch' : saltFingerprint(env.ACTIVATION_CODE_SALT),
        legacySaltFingerprint: saltFingerprint(env.ACTIVATION_LEGACY_SALT!),
      } });
      await check(tx, code, id, company.id);
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
}

beforeAll(async () => { await SeedService.seedAll(); });
afterAll(async () => { await prisma.$disconnect(); });

describe('Secure issuance and generic verification', () => {
  it('issues 128-bit codes under the primary salt and never audits plaintext or hashes', async () => {
    const issued = await Promise.all(Array.from({ length: 20 }, () => Codes.createCode()));
    expect(new Set(issued.map(x => x.code)).size).toBe(20);
    for (const item of issued) {
      expect(NEW_ACTIVATION_FORMAT.test(item.code)).toBe(true);
      expect(item.code.replace(/^JZX-ERP-/, '').replace(/-/g, '').length).toBe(32);
      const row = await prisma.activationCode.findUniqueOrThrow({ where: { id: item.id } });
      expect(row.codeHash === Codes.hashCode(item.code)).toBe(true);
      expect(row.codeHash === Codes.hashCode(item.code, env.ACTIVATION_LEGACY_SALT)).toBe(false);
      const log = await prisma.auditLog.findFirstOrThrow({ where: { event: 'ACTIVATION_CODE_CREATED', details: { path: ['recordId'], equals: item.id } } });
      expect(JSON.stringify(log.details).includes(item.code)).toBe(false);
      expect(JSON.stringify(log.details).includes(item.codeHash)).toBe(false);
    }
  });
  it('rejects custom codes, invalid usage and invalid expiration', async () => {
    for (const options of [{ customCode: legacyCode() }, { maxUses: 0 }, { maxUses: 1.5 }, { maxUses: 1001 }, { expiresInDays: -1 }, { expiresInDays: Infinity }]) {
      await expect(Codes.createCode(options)).rejects.toMatchObject({ code: 'INVALID_ISSUANCE_OPTIONS' });
    }
  });
  it('accepts lowercase and whitespace for newly issued codes', async () => {
    const issued = await Codes.createCode();
    const response = await request(app).post('/api/v1/auth/verify-activation-code').send({ code: ' ' + issued.code.toLowerCase() + ' ' });
    expect(response.status).toBe(200);
  });
  it('returns identical failure bodies for malformed, missing, revoked, used and expired codes, with no verification writes', async () => {
    const examples: unknown[] = [undefined, '', 'incorrect', legacyCode()];
    const ids: string[] = [];
    for (const state of ['REVOKED', 'CONSUMED', 'EXPIRED', 'deadline']) {
      const item = await Codes.createCode(); ids.push(item.id); examples.push(item.code);
      await prisma.activationCode.update({ where: { id: item.id }, data: state === 'deadline'
        ? { expiresAt: new Date(Date.now() - 10000) } : { status: state } });
    }
    const before = await prisma.activationCode.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } });
    const bodies = [];
    for (const code of examples) {
      const response = await request(app).post('/api/v1/auth/verify-activation-code').send({ code });
      expect(response.status).toBe(400); bodies.push(response.body.error);
    }
    for (const body of bodies) expect(body).toEqual(bodies[0]);
    expect(await prisma.activationCode.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } })).toEqual(before);
  });
});

describe('Frozen legacy bridge', () => {
  it('fails closed without a configured policy', async () => {
    const code = legacyCode();
    await prisma.activationCode.create({ data: { codeHash: Codes.hashCode(code, env.ACTIVATION_LEGACY_SALT) } });
    expect((await Codes.verifyCode(code)).valid).toBe(false);
  });
  it.each([
    ['not allowlisted', { listed: false }], ['seeded', { seeded: true }],
    ['multi-use', { maxUses: 2 }], ['previously used', { usedCount: 1 }],
    ['already linked', { linked: true }], ['already consumed timestamp', { consumed: true }],
    ['revoked', { status: 'REVOKED' }], ['record expired', { expired: true }],
    ['bridge expired', { start: -120000, end: -60000 }], ['not started', { start: 60000, end: 120000 }],
    ['wrong salt fingerprint', { wrongFingerprint: true }],
  ])('rejects %s records for verification and consumption', async (_label, options) => {
    await bridgeFixture(options, async (tx, code, id, companyId) => {
      expect(await Codes.verifyCode(code, tx)).toEqual({ valid: false, message: ACTIVATION_UNAVAILABLE });
      await expect(Codes.consumeCode(code, companyId, tx)).rejects.toMatchObject({ code: 'INVALID_ACTIVATION_CODE' });
      const record = await tx.activationCode.findUniqueOrThrow({ where: { id } });
      expect(record.consumedByCompanyId).toBe(options.linked ? companyId : null);
    });
  });
  it('consumes an eligible code once, upgrades its hash and audits the migration atomically', async () => {
    await bridgeFixture({}, async (tx, code, id, companyId) => {
      expect((await Codes.verifyCode(code, tx)).valid).toBe(true);
      await Codes.consumeCode(code, companyId, tx);
      const row = await tx.activationCode.findUniqueOrThrow({ where: { id } });
      expect(row.usedCount).toBe(1); expect(row.status).toBe('CONSUMED');
      expect(row.codeHash === Codes.hashCode(code)).toBe(true);
      expect((await Codes.verifyCode(code, tx)).valid).toBe(false);
      await expect(Codes.consumeCode(code, companyId, tx)).rejects.toMatchObject({ code: 'INVALID_ACTIVATION_CODE' });
      const logs = await tx.auditLog.findMany({ where: { companyId, event: { in: ['ACTIVATION_USED', 'LEGACY_ACTIVATION_MIGRATED'] } } });
      expect(logs).toHaveLength(2);
      expect(logs.every(log => !JSON.stringify(log.details).includes(code))).toBe(true);
    });
  });
  it('database rejects policy updates and deadline extension', async () => {
    await expect(bridgeFixture({}, async tx => {
      await tx.activationBridgePolicy.update({ where: { id: 1 }, data: { expiresAt: new Date(Date.now() + 86400000) } });
    })).rejects.toThrow('immutable');
  });
  it('database rejects policy deletion and truncate', async () => {
    await expect(bridgeFixture({}, async tx => { await tx.activationBridgePolicy.delete({ where: { id: 1 } }); })).rejects.toThrow('immutable');
    await expect(bridgeFixture({}, async tx => { await tx.$executeRaw`TRUNCATE activation_bridge_policy`; })).rejects.toThrow('immutable');
  });
  it('database rejects lifetime over 14 days and seeded allowlist IDs', async () => {
    await expect(bridgeFixture({ end: 15 * 86400000 }, async () => {})).rejects.toThrow();
    const policy = { id: 1, startsAt: new Date(), expiresAt: new Date(Date.now() + 60000),
      primarySaltFingerprint: 'primary', legacySaltFingerprint: 'legacy', recordIds: [SEEDED_ACTIVATION_RECORD_ID] };
    await expect(prisma.activationBridgePolicy.create({ data: policy })).rejects.toThrow();
  });
  it('explicit configuration rejects seeded IDs and invalid eligibility without writes', async () => {
    await expect(ActivationBridgeService.configure([SEEDED_ACTIVATION_RECORD_ID], new Date(Date.now() + 60000), new Date(Date.now() + 120000))).rejects.toThrow();
    await expect(ActivationBridgeService.configure([randomUUID()], new Date(Date.now() + 60000), new Date(Date.now() + 120000))).rejects.toThrow('ineligible');
    expect(await prisma.activationBridgePolicy.count()).toBe(0);
  });
  it('rechecks the legacy deadline at the atomic claim, after preliminary verification', async () => {
    await bridgeFixture({ end: 100 }, async (tx, code, id, companyId) => {
      expect((await Codes.verifyCode(code, tx)).valid).toBe(true);
      await tx.$executeRaw`SELECT pg_sleep(0.15)`;
      await expect(Codes.consumeCode(code, companyId, tx)).rejects.toMatchObject({ code: 'INVALID_ACTIVATION_CODE' });
      expect((await tx.activationCode.findUniqueOrThrow({ where: { id } })).usedCount).toBe(0);
    });
  });
});

describe('Atomic use, replay and tenant isolation', () => {
  it('allows exactly one of eight concurrent claims and writes one audit entry', async () => {
    const item = await Codes.createCode();
    const companies = await Promise.all(Array.from({ length: 8 }, () => prisma.company.create({ data: companyData() })));
    const attempts = await Promise.allSettled(companies.map(company => prisma.$transaction(tx => Codes.consumeCode(item.code, company.id, tx))));
    expect(attempts.filter(x => x.status === 'fulfilled')).toHaveLength(1);
    const record = await prisma.activationCode.findUniqueOrThrow({ where: { id: item.id } });
    expect(record.usedCount).toBe(1);
    expect(await prisma.auditLog.count({ where: { event: 'ACTIVATION_USED', details: { path: ['recordId'], equals: item.id } } })).toBe(1);
    await expect(prisma.$transaction(tx => Codes.consumeCode(item.code, companies[0].id, tx))).rejects.toMatchObject({ code: 'INVALID_ACTIVATION_CODE' });
  });
  it('enforces multi-use limits under concurrency without lost updates', async () => {
    const item = await Codes.createCode({ maxUses: 3 });
    const company = await prisma.company.create({ data: companyData() });
    const attempts = await Promise.allSettled(Array.from({ length: 7 }, () => prisma.$transaction(tx => Codes.consumeCode(item.code, company.id, tx))));
    expect(attempts.filter(x => x.status === 'fulfilled')).toHaveLength(3);
    expect((await prisma.activationCode.findUniqueOrThrow({ where: { id: item.id } })).usedCount).toBe(3);
  });
  it('rolls back the claim when its audit insert fails', async () => {
    const item = await Codes.createCode();
    const company = await prisma.company.create({ data: companyData() });
    await expect(prisma.$transaction(async tx => {
      const failingTx = new Proxy(tx, { get(target, property) {
        if (property === 'auditLog') return { create: async () => { throw new Error('Isolated audit failure'); } };
        return Reflect.get(target, property);
      } });
      await Codes.consumeCode(item.code, company.id, failingTx);
    })).rejects.toThrow('Isolated audit failure');
    const record = await prisma.activationCode.findUniqueOrThrow({ where: { id: item.id } });
    expect(record.usedCount).toBe(0); expect(record.consumedByCompanyId).toBeNull();
  });
  it('concurrent registrations cannot reuse a code or leave losing tenants behind', async () => {
    const item = await Codes.createCode();
    const emails = [randomUUID() + '@example.test', randomUUID() + '@example.test'];
    const tenantsBefore = await prisma.company.count();
    const responses = await Promise.all(emails.map(email => request(app).post('/api/v1/auth/register').send({
      companyName: 'Isolated concurrent tenant', country: 'INDIA', fullName: 'Isolated fixture', email,
      password: password(), activationCode: item.code,
    })));
    expect(responses.map(x => x.status).sort()).toEqual([201, 400]);
    expect(await prisma.user.count({ where: { email: { in: emails } } })).toBe(1);
    expect(await prisma.company.count()).toBe(tenantsBefore + 1);
    const winner = responses.find(x => x.status === 201)!;
    const token = winner.body.data.tokens.accessToken;
    expect((await request(app).get('/api/v1/super-admin/activation-codes').set('Authorization', 'Bearer ' + token)).status).toBe(403);
    const other = await prisma.company.create({ data: companyData() });
    expect((await request(app).get('/api/v1/tenant/profile?companyId=' + other.id).set('Authorization', 'Bearer ' + token)).status).toBe(403);
  });
});

describe('Shared durable rate limiting', () => {
  it('is atomic across concurrent attempts and persists for a new database client', async () => {
    const scope = randomUUID();
    const attempts = await Promise.all(Array.from({ length: 20 }, () => Limits.attempt(scope, 'isolated-identity', 5, 60000)));
    expect(attempts.filter(Boolean)).toHaveLength(5);
    const another = new PrismaClient();
    try { expect(await another.securityRateLimit.count({ where: { key: { startsWith: scope + ':' } } })).toBe(1); }
    finally { await another.$disconnect(); }
    expect(await Limits.attempt(scope, 'isolated-identity', 5, 60000)).toBe(false);
  });
  it('resets after the database window expires', async () => {
    const scope = randomUUID();
    expect(await Limits.attempt(scope, 'identity', 1, 60000)).toBe(true);
    await prisma.securityRateLimit.updateMany({ where: { key: { startsWith: scope + ':' } }, data: { resetsAt: new Date(Date.now() - 1000) } });
    expect(await Limits.attempt(scope, 'identity', 1, 60000)).toBe(true);
  });
  it('limits verification and registration before code lookup and fails closed on storage errors', async () => {
    const spy = vi.spyOn(Limits, 'attempt');
    const verifySpy = vi.spyOn(Codes, 'verifyCode');
    try {
      spy.mockResolvedValue(false);
      expect((await request(app).post('/api/v1/auth/verify-activation-code').send({ code: legacyCode() })).status).toBe(429);
      expect((await request(app).post('/api/v1/auth/register').send({})).status).toBe(429);
      spy.mockRejectedValue(new Error('Isolated storage outage'));
      expect((await request(app).post('/api/v1/auth/verify-activation-code').send({ code: legacyCode() })).status).toBe(503);
      expect(verifySpy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); verifySpy.mockRestore(); }
  });
});

describe('Reference seeding and isolated JWT cutover rehearsal', () => {
  it('reference seeding leaves customer records, subscriptions, accounts and codes unchanged', async () => {
    const company = await prisma.company.create({ data: companyData() });
    const before = { users: await prisma.user.count(), codes: await prisma.activationCode.count(), subscriptions: await prisma.companySubscription.count() };
    await SeedService.seedAll();
    expect(await prisma.companySubscription.findUnique({ where: { companyId: company.id } })).toBeNull();
    expect({ users: await prisma.user.count(), codes: await prisma.activationCode.count(), subscriptions: await prisma.companySubscription.count() }).toEqual(before);
  });
  it('registration fails closed instead of seeding missing reference data', async () => {
    const code = await Codes.createCode();
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'COMPANY_ADMIN' } });
    const temporaryName = 'ISOLATED_MISSING_REFERENCE_' + randomUUID();
    await prisma.role.update({ where: { id: role.id }, data: { name: temporaryName } });
    try {
      await expect(AuthService.register({ companyName: 'Isolated fixture', country: 'INDIA', fullName: 'Isolated fixture',
        email: randomUUID() + '@example.test', password: password(), activationCode: code.code })).rejects.toMatchObject({ code: 'REFERENCE_DATA_UNAVAILABLE' });
      expect(await prisma.role.findUnique({ where: { name: 'COMPANY_ADMIN' } })).toBeNull();
      expect((await prisma.activationCode.findUniqueOrThrow({ where: { id: code.id } })).usedCount).toBe(0);
    } finally { await prisma.role.update({ where: { id: role.id }, data: { name: 'COMPANY_ADMIN' } }); }
  });
  it('expired access and refresh JWTs are rejected', async () => {
    const payload = { userId: randomUUID(), companyId: randomUUID(), sub: randomUUID() };
    const access = jwt.sign({ ...payload, tokenType: 'access' }, env.JWT_ACCESS_SECRET, { expiresIn: -1 });
    const refresh = jwt.sign({ ...payload, tokenType: 'refresh' }, env.JWT_REFRESH_SECRET, { expiresIn: -1 });
    expect(() => TokenService.verifyAccessToken(access)).toThrow('expired');
    expect(() => TokenService.verifyRefreshToken(refresh)).toThrow('expired');
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer ' + access)).status).toBe(401);
  });
  it('new isolated JWT secrets force sign-in without modifying refresh-token rows; restoring keys restores old JWT validity', async () => {
    const code = await Codes.createCode();
    const credentials = { email: randomUUID() + '@example.test', password: password() };
    const registration = await AuthService.register({ ...credentials, companyName: 'JWT cutover test', country: 'INDIA', fullName: 'Isolated fixture', activationCode: code.code });
    const before = await prisma.refreshToken.findMany({ where: { userId: registration.user.id } });
    const oldAccess = env.JWT_ACCESS_SECRET, oldRefresh = env.JWT_REFRESH_SECRET;
    try {
      // Only the test worker's in-memory configuration is changed. No environment file is read or written.
      env.JWT_ACCESS_SECRET = randomBytes(32).toString('base64url');
      env.JWT_REFRESH_SECRET = randomBytes(32).toString('base64url');
      expect(() => TokenService.verifyAccessToken(registration.tokens.accessToken)).toThrow('Invalid');
      await expect(AuthService.refresh(registration.tokens.refreshToken)).rejects.toMatchObject({ statusCode: 401 });
      expect(await prisma.refreshToken.findMany({ where: { userId: registration.user.id } })).toEqual(before);
      const signedIn = await AuthService.login(credentials);
      expect(TokenService.verifyAccessToken(signedIn.tokens.accessToken).userId).toBe(registration.user.id);
    } finally { env.JWT_ACCESS_SECRET = oldAccess; env.JWT_REFRESH_SECRET = oldRefresh; }
    expect(TokenService.verifyAccessToken(registration.tokens.accessToken).userId).toBe(registration.user.id);
  });
});

// Last bridge test: installs one immutable policy in the isolated database and retains it for inspection.
describe('Legacy concurrency and expiry during a row lock', () => {
  it('permits one concurrent legacy claim and rejects another claim whose deadline expires while waiting', async () => {
    const company = await prisma.company.create({ data: companyData() });
    const first = legacyCode(), second = legacyCode();
    const firstRow = await prisma.activationCode.create({ data: { codeHash: Codes.hashCode(first, env.ACTIVATION_LEGACY_SALT) } });
    const secondRow = await prisma.activationCode.create({ data: { codeHash: Codes.hashCode(second, env.ACTIVATION_LEGACY_SALT) } });
    await ActivationBridgeService.configure([firstRow.id, secondRow.id], new Date(Date.now() + 100), new Date(Date.now() + 3000));
    await prisma.$executeRaw`SELECT pg_sleep(0.15)`;
    const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => prisma.$transaction(tx => Codes.consumeCode(first, company.id, tx))));
    expect(attempts.filter(x => x.status === 'fulfilled')).toHaveLength(1);
    let acquired!: () => void, release!: () => void, updateStarted!: () => void;
    const acquiredPromise = new Promise<void>(resolve => { acquired = resolve; });
    const releasePromise = new Promise<void>(resolve => { release = resolve; });
    const updatePromise = new Promise<void>(resolve => { updateStarted = resolve; });
    const blocker = prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM activation_codes WHERE id = ${secondRow.id} FOR UPDATE`;
      acquired(); await releasePromise;
    }, { timeout: 10000 });
    await acquiredPromise;
    const claim = prisma.$transaction(async tx => {
      const observed = new Proxy(tx, { get(target, property) {
        if (property === '$queryRaw') return (...args: unknown[]) => {
          if (Array.isArray(args[0]) && args[0].join('').includes('FOR UPDATE')) updateStarted();
          return Reflect.apply(target.$queryRaw, target, args);
        };
        return Reflect.get(target, property);
      } });
      await Codes.consumeCode(second, company.id, observed);
    }, { timeout: 10000 });
    // Attach rejection handling immediately so an unexpected early failure is also reported safely.
    const outcome = claim.then(() => 'claimed', error => error.code);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([updatePromise, new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Isolated claim did not reach its update')), 5000);
      })]);
      await prisma.$executeRaw`SELECT pg_sleep(3.1)`;
    }
    finally { if (timer) clearTimeout(timer); release(); }
    await blocker;
    expect(await outcome).toBe('INVALID_ACTIVATION_CODE');
    expect((await prisma.activationCode.findUniqueOrThrow({ where: { id: secondRow.id } })).usedCount).toBe(0);
  });
});
