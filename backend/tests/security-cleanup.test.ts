import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { securitySchema } from '../src/config/security';
import { assertIsolatedTestDatabase } from '../src/config/test-database';

const mocks = vi.hoisted(() => {
  const tx = {
    $queryRaw: vi.fn(),
    user: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    role: { findUnique: vi.fn() },
    company: { upsert: vi.fn() },
    auditLog: { create: vi.fn(), findFirst: vi.fn() },
  };
  return { tx, prisma: { $transaction: vi.fn((callback) => callback(tx)), $disconnect: vi.fn() } };
});
vi.mock('../src/config/database', () => ({ prisma: mocks.prisma }));
import { bootstrapOwner } from '../src/services/owner-bootstrap.service';
import { parseOwnerArgs, promptPassword } from '../src/scripts/provision-owner';

const randomSecret = () => randomBytes(32).toString('base64url');
const secrets = () => ({ JWT_ACCESS_SECRET: randomSecret(), JWT_REFRESH_SECRET: randomSecret(), ACTIVATION_CODE_SALT: randomSecret() });
const ownerInput = () => ({ email: 'bootstrap@example.test', fullName: 'Test owner', password: `Aa1!${randomSecret()}`, authorized: true });

afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

describe('Required security configuration', () => {
  it('accepts independent random secrets', () => expect(securitySchema.safeParse(secrets()).success).toBe(true));
  it('rejects missing secrets', () => expect(securitySchema.safeParse({}).success).toBe(false));
  it('rejects placeholders and low-diversity values', () => {
    for (const candidate of ['<generate_random_secret_with_32_characters>', 'a'.repeat(64), 'dev_' + randomSecret()]) {
      expect(securitySchema.safeParse({ ...secrets(), JWT_ACCESS_SECRET: candidate }).success).toBe(false);
    }
  });
  it('rejects sharing access and refresh secrets', () => {
    const config = secrets(); config.JWT_REFRESH_SECRET = config.JWT_ACCESS_SECRET;
    expect(securitySchema.safeParse(config).success).toBe(false);
  });
});

describe('Test database safety', () => {
  it('rejects missing, application and remote databases', () => {
    for (const url of [undefined, 'postgresql://localhost/jaazex_erp', 'postgresql://example.com/jaazex_erp_test_fixture']) {
      expect(() => assertIsolatedTestDatabase(url)).toThrow();
    }
  });
  it('rejects the same database even with a different schema', () => {
    expect(() => assertIsolatedTestDatabase('postgresql://localhost/jaazex_erp_test_fixture', 'postgresql://localhost/jaazex_erp_test_fixture?schema=other')).toThrow();
  });
  it('accepts a separate local test database', () => {
    expect(assertIsolatedTestDatabase('postgresql://localhost/jaazex_erp_test_fixture', 'postgresql://localhost/jaazex_erp')).toContain('jaazex_erp_test_fixture');
  });
});

describe('One-time owner bootstrap (database mocked; no accounts created)', () => {
  it('requires explicit authorization before database access', async () => {
    await expect(bootstrapOwner({ ...ownerInput(), authorized: false })).rejects.toThrow('authorization');
    expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('rejects an existing owner without modifying accounts', async () => {
    mocks.tx.user.findFirst.mockResolvedValueOnce({ id: 'existing-owner' });
    await expect(bootstrapOwner(ownerInput())).rejects.toThrow('already exists');
    expect(mocks.tx.user.create).not.toHaveBeenCalled();
    expect(mocks.tx.company.upsert).not.toHaveBeenCalled();
  });
  it('never promotes an existing customer email', async () => {
    mocks.tx.user.findFirst.mockResolvedValueOnce(null);
    mocks.tx.user.findUnique.mockResolvedValueOnce({ id: 'existing-customer' });
    await expect(bootstrapOwner(ownerInput())).rejects.toThrow('never promotes');
    expect(mocks.tx.user.create).not.toHaveBeenCalled();
    expect(mocks.tx.company.upsert).not.toHaveBeenCalled();
  });
  it('keeps bootstrap closed after an owner is removed', async () => {
    mocks.tx.user.findFirst.mockResolvedValueOnce(null);
    mocks.tx.auditLog.findFirst.mockResolvedValueOnce({ id: 'prior-bootstrap-audit' });
    await expect(bootstrapOwner(ownerInput())).rejects.toThrow('already recorded');
    expect(mocks.tx.user.create).not.toHaveBeenCalled();
    expect(mocks.tx.company.upsert).not.toHaveBeenCalled();
  });
  it('rejects CLI and environment passwords', () => {
    vi.stubEnv('OWNER_BOOTSTRAP_AUTHORIZED', 'true');
    expect(() => parseOwnerArgs(['--bootstrap-owner', '--password', randomSecret()])).toThrow('forbidden');
    vi.stubEnv('OWNER_PASSWORD', randomSecret());
    expect(() => parseOwnerArgs(['--bootstrap-owner'])).toThrow('Environment passwords');
  });
  it('requires both bootstrap flag and environment authorization', () => {
    vi.stubEnv('OWNER_BOOTSTRAP_AUTHORIZED', '');
    expect(() => parseOwnerArgs(['--bootstrap-owner'])).toThrow('authorization');
    vi.stubEnv('OWNER_BOOTSTRAP_AUTHORIZED', 'true');
    expect(() => parseOwnerArgs([])).toThrow('authorization');
  });
  it('refuses noninteractive password input', async () => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) await expect(promptPassword('Hidden: ')).rejects.toThrow('interactive terminal');
  });
});
