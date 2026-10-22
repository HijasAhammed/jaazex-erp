import { randomBytes } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const mocks = vi.hoisted(() => {
  const prisma = {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    refreshToken: {
      create: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };

  return {
    prisma,
    verifyPassword: vi.fn(),
    audit: vi.fn(),
    listCodes: vi.fn(),
    createCode: vi.fn(),
  };
});
vi.mock('../src/config/database', () => ({ prisma: mocks.prisma }));
vi.mock('../src/services/password.service', () => ({ PasswordService: { verify: mocks.verifyPassword } }));
vi.mock('../src/services/audit.service', () => ({ AuditService: { log: mocks.audit } }));
vi.mock('../src/services/activation-code.service', () => ({ ActivationCodeService: {
  listCodes: mocks.listCodes, createCode: mocks.createCode,
} }));
import { createApp } from '../src/app';
import { TokenService } from '../src/services/token.service';

// In-memory examples only: no Prisma client, database records or usable codes.
const user = (role = 'SUPER_ADMIN') => ({
  id: 'example-owner-id', companyId: 'example-company-id', email: 'owner@example.test',
  fullName: 'Example Owner', passwordHash: '<mock-only-hash>', status: 'ACTIVE',
  role: { name: role, rolePermissions: [] },
  permissionGrants: [],
  company: { id: 'example-company-id', companyCode: 'JZX-SYS-000000', name: 'Example Platform',
    country: 'INDIA', currency: 'INR', status: 'ACTIVE' },
});
const bearer = () => TokenService.generateAuthTokens('example-owner-id', 'example-company-id', 'SUPER_ADMIN').tokens.accessToken;
const app = createApp();

beforeEach(() => {
  vi.clearAllMocks();

  mocks.prisma.user.findUnique.mockResolvedValue(user());
  mocks.prisma.user.update.mockResolvedValue(user());

  mocks.prisma.$queryRaw.mockResolvedValue([{ pg_advisory_xact_lock: '' }]);

  mocks.prisma.$transaction.mockImplementation(async (callback) => {
    const tx = {
      refreshToken: mocks.prisma.refreshToken,
      $queryRaw: mocks.prisma.$queryRaw,
    };

    return callback(tx);
  });

  mocks.prisma.refreshToken.create.mockResolvedValue({
    id: 'example-refresh-token-id',
  });

  mocks.verifyPassword.mockResolvedValue(true);
  mocks.listCodes.mockResolvedValue([]);
});

describe('Super Admin HTTP wiring (database and issuance mocked)', () => {
  it('fails closed when the required permission-grant hydration is missing', async () => {
    const incomplete: any = user(); delete incomplete.permissionGrants;
    mocks.prisma.user.findUnique.mockResolvedValue(incomplete);
    const response = await request(app).get('/api/v1/super-admin/activation-codes')
      .set('Authorization', `Bearer ${bearer()}`);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('PERMISSION_TENANT_MISMATCH');
    expect(mocks.listCodes).not.toHaveBeenCalled();
  });
  it('logs in via the shared auth endpoint and returns the Super Admin role and JWT session', async () => {
    const response = await request(app).post('/api/v1/auth/login')
      .send({ email: 'owner@example.test', password: randomBytes(24).toString('base64url') });
    expect(response.status).toBe(200);
    expect(response.body.data.user.role).toBe('SUPER_ADMIN');
    expect(TokenService.verifyAccessToken(response.body.data.tokens.accessToken).userId).toBe('example-owner-id');
    expect(mocks.prisma.refreshToken.create).toHaveBeenCalledOnce();
  });
  it('requires sign-in before activation listing or generation', async () => {
    for (const method of ['get', 'post'] as const) {
      const response = await request(app)[method]('/api/v1/super-admin/activation-codes');
      expect(response.status).toBe(401);
    }
    expect(mocks.listCodes).not.toHaveBeenCalled();
    expect(mocks.createCode).not.toHaveBeenCalled();
  });
  it('denies customer admins even when a token claims Super Admin', async () => {
    mocks.prisma.user.findUnique.mockResolvedValue(user('COMPANY_ADMIN'));
    const response = await request(app).post('/api/v1/super-admin/activation-codes')
      .set('Authorization', `Bearer ${bearer()}`).send({ maxUses: 1, expiresInDays: 30 });
    expect(response.status).toBe(403);
    expect(mocks.createCode).not.toHaveBeenCalled();
  });
  it('lists codes through the protected endpoint with the selected status filter', async () => {
    const response = await request(app).get('/api/v1/super-admin/activation-codes?status=ACTIVE')
      .set('Authorization', `Bearer ${bearer()}`);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(mocks.listCodes).toHaveBeenCalledWith({ status: 'ACTIVE' });
  });
  it('passes issuance settings and verified actor to the service and returns its response', async () => {
    mocks.createCode.mockResolvedValue({ id: 'example-code-id', code: '<mock-response-only>', status: 'ACTIVE' });
    const response = await request(app).post('/api/v1/super-admin/activation-codes')
      .set('Authorization', `Bearer ${bearer()}`).send({ maxUses: 1, expiresInDays: 30 });
    expect(response.status).toBe(201);
    expect(mocks.createCode).toHaveBeenCalledWith({ customCode: undefined, maxUses: 1, expiresInDays: 30 }, 'example-owner-id');
    expect(response.body.data.id).toBe('example-code-id');
    expect(response.body.data.code).toBe('<mock-response-only>');
  });
  it('rejects an expired JWT before listing or issuance', async () => {
    const jwt = await import('jsonwebtoken');
    const { env } = await import('../src/config/env');
    const expired = jwt.default.sign({ userId: 'example-owner-id', tokenType: 'access' }, env.JWT_ACCESS_SECRET, { expiresIn: -1 });
    const response = await request(app).post('/api/v1/super-admin/activation-codes')
      .set('Authorization', `Bearer ${expired}`).send({ maxUses: 1 });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_EXPIRED');
    expect(mocks.createCode).not.toHaveBeenCalled();
  });
});
