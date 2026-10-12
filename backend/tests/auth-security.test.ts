import { createTestPassword } from './helpers/fixtures';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { ActivationCodeService } from '../src/services/activation-code.service';
import { CompanyIdService } from '../src/services/company-id.service';
import { SeedService } from '../src/services/seed.service';
import { Roles } from '../src/constants/roles';

const fixturePassword = createTestPassword();

describe('Phase 2: Authentication, Security & Multi-Tenancy Suite', () => {
  const app = createApp();

  const uniqueSuffix = Date.now().toString().slice(-6);
  const testEmailA = `admin.a.${uniqueSuffix}@jaazex-test.com`;
  const testEmailB = `admin.b.${uniqueSuffix}@jaazex-test.com`;
  const testEmailEmployee = `emp.a.${uniqueSuffix}@jaazex-test.com`;
  const strongPassword = fixturePassword;

  let activationCodeA: string;
  let activationCodeB: string;
  let tokenA: string;
  let refreshTokenA: string;
  let tokenB: string;
  let companyIdA: string;
  let companyIdB: string;
  let employeeTokenA: string;

  beforeAll(async () => {
    // Ensure roles and permissions are initialized
    await SeedService.seedAll();

    // Create fresh activation codes for tests
    const codeA = await ActivationCodeService.createCode({ maxUses: 1 });
    const codeB = await ActivationCodeService.createCode({ maxUses: 1 });
    activationCodeA = codeA.code;
    activationCodeB = codeB.code;
  });

  afterAll(async () => {
    // Clean up test data safely by created emails
    try {
      const testUsers = await prisma.user.findMany({
        where: {
          email: { in: [testEmailA, testEmailB, testEmailEmployee] },
        },
        select: { companyId: true },
      });

      const companyIds = testUsers.map((u) => u.companyId);
      if (companyIds.length > 0) {
        await prisma.company.deleteMany({
          where: { id: { in: companyIds } },
        });
      }
    } catch {
      // Ignore teardown errors
    }
  });

  // 1. Registration
  it('1. POST /api/v1/auth/register should successfully register India company & admin', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Jaazex Logistics India ${uniqueSuffix}`,
        country: 'INDIA',
        fullName: 'Rajesh Sharma',
        email: testEmailA,
        password: strongPassword,
        activationCode: activationCodeA,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('company');
    expect(res.body.data.company.companyCode).toMatch(/^JZX-IND-\d{6}$/);
    expect(res.body.data.company.currency).toBe('INR');
    expect(res.body.data).toHaveProperty('tokens');
    expect(res.body.data.tokens).toHaveProperty('accessToken');
    expect(res.body.data.tokens).toHaveProperty('refreshToken');

    tokenA = res.body.data.tokens.accessToken;
    refreshTokenA = res.body.data.tokens.refreshToken;
    companyIdA = res.body.data.company.id;
  });

  // 2. Duplicate Email Rejection
  it('2. POST /api/v1/auth/register should reject duplicate email', async () => {
    const freshCode = await ActivationCodeService.createCode();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Another Company ${uniqueSuffix}`,
        country: 'INDIA',
        fullName: 'Another Person',
        email: testEmailA, // Duplicate!
        password: strongPassword,
        activationCode: freshCode.code,
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  // 3. Password Hashing (Argon2id)
  it('3. Password in database must be hashed with Argon2id and never plaintext', async () => {
    const userInDb = await prisma.user.findUnique({
      where: { email: testEmailA },
    });

    expect(userInDb).toBeDefined();
    expect(userInDb!.passwordHash).not.toBe(strongPassword);
    expect(userInDb!.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  // 4. Successful Login
  it('4. POST /api/v1/auth/login should authenticate user and issue tokens', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testEmailA,
        password: strongPassword,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(testEmailA);
    expect(res.body.data.user.role).toBe(Roles.COMPANY_ADMIN);
    expect(Array.isArray(res.body.data.user.permissions)).toBe(true);
    expect(res.body.data.tokens).toHaveProperty('accessToken');
    expect(res.body.data.tokens).toHaveProperty('refreshToken');

    // Update tokens
    tokenA = res.body.data.tokens.accessToken;
    refreshTokenA = res.body.data.tokens.refreshToken;
  });

  // 5. Wrong Password Rejection
  it('5. POST /api/v1/auth/login should reject incorrect password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testEmailA,
        password: 'WrongPassword999!',
      });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  // 6. Inactive User Rejection
  it('6. POST /api/v1/auth/login should reject inactive user', async () => {
    await prisma.user.update({
      where: { email: testEmailA },
      data: { status: 'INACTIVE' },
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: testEmailA,
        password: strongPassword,
      });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');

    // Revert user to ACTIVE
    await prisma.user.update({
      where: { email: testEmailA },
      data: { status: 'ACTIVE' },
    });
  });

  // 7. Logout
  it('7. POST /api/v1/auth/logout should revoke refresh token', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ refreshToken: refreshTokenA });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  // 8. Refresh Token Rotation
  it('8. POST /api/v1/auth/refresh should rotate tokens with new valid refresh token', async () => {
    // Re-login to get active refresh token
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmailA, password: strongPassword });

    const activeRefreshToken = loginRes.body.data.tokens.refreshToken;

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: activeRefreshToken });

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.success).toBe(true);
    expect(refreshRes.body.data.tokens).toHaveProperty('accessToken');
    expect(refreshRes.body.data.tokens).toHaveProperty('refreshToken');

    // Save newly rotated access token
    tokenA = refreshRes.body.data.tokens.accessToken;
    const rotatedRefreshToken = refreshRes.body.data.tokens.refreshToken;

    // 9. Reusing old refresh token should be rejected (token reuse prevention)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: activeRefreshToken });

    expect(reuseRes.status).toBe(401);
  });

  // 10. Activation Code Verification Endpoint
  it('10. POST /api/v1/auth/verify-activation-code should validate active code', async () => {
    const testCode = await ActivationCodeService.createCode();
    const res = await request(app)
      .post('/api/v1/auth/verify-activation-code')
      .send({ code: testCode.code });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.valid).toBe(true);
  });

  // 11. Duplicate Activation Code Prevention / Single-Use
  it('11. Already consumed activation code cannot be reused for registration', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Another Company ${uniqueSuffix}`,
        country: 'INDIA',
        fullName: 'Another Admin',
        email: `another.${uniqueSuffix}@jaazex-test.com`,
        password: strongPassword,
        activationCode: activationCodeA, // Already used in test 1!
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ACTIVATION_CODE');
  });

  // 12. UAE Company ID Generation
  it('12. Registration of UAE company generates JZX-UAE- prefix with AED currency', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Jaazex Logistics Dubai ${uniqueSuffix}`,
        country: 'UAE',
        fullName: 'Tariq Mansoor',
        email: testEmailB,
        password: strongPassword,
        activationCode: activationCodeB,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.company.companyCode).toMatch(/^JZX-UAE-\d{6}$/);
    expect(res.body.data.company.currency).toBe('AED');

    tokenB = res.body.data.tokens.accessToken;
    companyIdB = res.body.data.company.id;
  });

  // 13. Concurrent Company ID Uniqueness
  it('13. Concurrent registrations must produce unique, non-colliding Company IDs', async () => {
    const parallelCalls = 5;
    const generatedIds = await Promise.all(
      Array.from({ length: parallelCalls }).map(() =>
        CompanyIdService.generateCompanyId('INDIA')
      )
    );

    expect(generatedIds.length).toBe(parallelCalls);
    const uniqueIds = new Set(generatedIds);
    expect(uniqueIds.size).toBe(parallelCalls); // Zero duplicates!
    generatedIds.forEach((id) => {
      expect(id).toMatch(/^JZX-IND-\d{6}$/);
    });
  });

  // 14. Role Authorization
  it('14. Role authorization: COMPANY_ADMIN allowed, EMPLOYEE forbidden on admin-only route', async () => {
    // 14a: COMPANY_ADMIN can access
    const adminRes = await request(app)
      .get('/api/v1/tenant/admin-only')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(adminRes.status).toBe(200);

    // 14b: Create an EMPLOYEE in Company A
    const empRole = await prisma.role.findUnique({ where: { name: Roles.EMPLOYEE } });
    const empUser = await prisma.user.create({
      data: {
        companyId: companyIdA,
        email: testEmailEmployee,
        fullName: 'Employee One',
        passwordHash: await prisma.user
          .findUnique({ where: { email: testEmailA } })
          .then((u) => u!.passwordHash),
        roleId: empRole!.id,
        status: 'ACTIVE',
      },
    });

    const empLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: testEmailEmployee, password: strongPassword });

    employeeTokenA = empLogin.body.data.tokens.accessToken;

    // 14c: EMPLOYEE forbidden
    const empRes = await request(app)
      .get('/api/v1/tenant/admin-only')
      .set('Authorization', `Bearer ${employeeTokenA}`);

    expect(empRes.status).toBe(403);
    expect(empRes.body.error.code).toBe('INSUFFICIENT_ROLE');
  });

  // 15. Permission Authorization
  it('15. Permission authorization: EMPLOYEE lacks reports.read, COMPANY_ADMIN has it', async () => {
    // EMPLOYEE check -> Forbidden
    const empPermRes = await request(app)
      .get('/api/v1/tenant/reports-check')
      .set('Authorization', `Bearer ${employeeTokenA}`);

    expect(empPermRes.status).toBe(403);
    expect(empPermRes.body.error.code).toBe('INSUFFICIENT_PERMISSION');

    // COMPANY_ADMIN check -> Allowed
    const adminPermRes = await request(app)
      .get('/api/v1/tenant/reports-check')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(adminPermRes.status).toBe(200);
  });

  // 16. Multi-Tenant Data Isolation (CRITICAL)
  it('16. Company A user receives Company A data, never Company B data', async () => {
    const resA = await request(app)
      .get('/api/v1/tenant/company-data')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(resA.status).toBe(200);
    expect(resA.body.data.isolatedCompanyId).toBe(companyIdA);
    expect(resA.body.data.isolatedCompanyId).not.toBe(companyIdB);

    const resB = await request(app)
      .get('/api/v1/tenant/company-data')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(resB.status).toBe(200);
    expect(resB.body.data.isolatedCompanyId).toBe(companyIdB);
  });

  // 17. Tampered Tenant / Company ID is Rejected
  it('17. Request tampering with cross-tenant companyId is rejected with 403', async () => {
    // Company A user passes Company B's ID in query parameter
    const queryTamper = await request(app)
      .get(`/api/v1/tenant/profile?companyId=${companyIdB}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(queryTamper.status).toBe(403);
    expect(queryTamper.body.error.code).toBe('TENANT_ISOLATION_VIOLATION');

    // Company A user passes Company B's ID in headers
    const headerTamper = await request(app)
      .get('/api/v1/tenant/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('X-Company-Id', companyIdB);

    expect(headerTamper.status).toBe(403);
    expect(headerTamper.body.error.code).toBe('TENANT_ISOLATION_VIOLATION');
  });

  // 18. Protected Endpoint Without Authentication Rejected
  it('18. GET /api/v1/auth/me without authentication returns 401', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_MISSING');
  });

  // 19. Expired Activation Code
  it('19. Expired activation code is rejected during verification', async () => {
    const expiredCode = await ActivationCodeService.createCode({
      expiresInDays: 1,
    });

    await prisma.activationCode.update({ where: { id: expiredCode.id }, data: { expiresAt: new Date(Date.now() - 86400000) } });
    const res = await request(app)
      .post('/api/v1/auth/verify-activation-code')
      .send({ code: expiredCode.code });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_ACTIVATION_CODE');
    expect(res.body.error.message).toBe('Activation code is unavailable.');
    expect(res.body.error.details).toBeUndefined();
  });

  // 20. Audit Logging Verification
  it('20. Security audit logs are recorded and contain no raw credentials', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { companyId: companyIdA },
    });

    expect(logs.length).toBeGreaterThan(0);
    const events = logs.map((l) => l.event);
    expect(events).toContain('COMPANY_CREATED');
    expect(events).toContain('ACCOUNT_CREATED');
    expect(events).toContain('LOGIN_SUCCESS');

    // Verify sanitization: no password or secret leaks in JSON details
    logs.forEach((log) => {
      const detailsStr = JSON.stringify(log.details || {});
      expect(detailsStr).not.toContain(strongPassword);
      expect(detailsStr).not.toContain(activationCodeA);
    });
  });
});

