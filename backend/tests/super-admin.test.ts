import { createTestPassword } from './helpers/fixtures';
import { createSuperAdminFixture } from './helpers/fixtures';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { ActivationCodeService } from '../src/services/activation-code.service';
import { SeedService } from '../src/services/seed.service';
import { Roles } from '../src/constants/roles';

let superAdminFixture: Awaited<ReturnType<typeof createSuperAdminFixture>>;

const fixturePassword = createTestPassword();

describe('Phase 4A: Super Admin & SaaS Control Center Suite', () => {
  const app = createApp();

  const uniqueSuffix = Date.now().toString().slice(-6);
  const tenantAdminEmail = `tenant.admin.${uniqueSuffix}@jaazex-test.com`;
  const tenantEmployeeEmail = `tenant.emp.${uniqueSuffix}@jaazex-test.com`;
  const password = fixturePassword;

  let superAdminToken: string;
  let tenantAdminToken: string;
  let tenantEmployeeToken: string;
  let tenantCompanyId: string;
  let starterPlanId: string;
  let enterprisePlanId: string;
  let inventoryModuleId: string;

  beforeAll(async () => {
    // 1. Ensure seed data (roles, permissions, modules, plans, superadmin)
    await SeedService.seedAll();
    superAdminFixture = await createSuperAdminFixture();

    // 2. Authenticate Super Admin
    const superAdminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: superAdminFixture.email, password: superAdminFixture.password,
      });

    expect(superAdminLoginRes.status).toBe(200);
    superAdminToken = superAdminLoginRes.body.data.tokens.accessToken;

    // 3. Register a test tenant company with an activation code
    const code = await ActivationCodeService.createCode({ maxUses: 1 });
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Phase4A Test Corp ${uniqueSuffix}`,
        country: 'INDIA',
        fullName: 'Tenant Admin User',
        email: tenantAdminEmail,
        password,
        activationCode: code.code,
      });

    expect(regRes.status).toBe(201);
    tenantAdminToken = regRes.body.data.tokens.accessToken;
    tenantCompanyId = regRes.body.data.company.id;

    // 4. Create an employee in the tenant company
    const employeeRole = await prisma.role.findUnique({
      where: { name: Roles.EMPLOYEE },
    });

    await prisma.user.create({
      data: {
        companyId: tenantCompanyId,
        email: tenantEmployeeEmail,
        fullName: 'Tenant Employee User',
        passwordHash: await prisma.user
          .findUnique({ where: { email: tenantAdminEmail } })
          .then((u) => u!.passwordHash),
        roleId: employeeRole!.id,
        status: 'ACTIVE',
      },
    });

    // Login as employee to get token
    const empLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: tenantEmployeeEmail,
        password,
      });

    expect(empLoginRes.status).toBe(200);
    tenantEmployeeToken = empLoginRes.body.data.tokens.accessToken;

    // 5. Look up plans and modules
    const starterPlan = await prisma.plan.findUnique({ where: { code: 'STARTER' } });
    const enterprisePlan = await prisma.plan.findUnique({ where: { code: 'ENTERPRISE' } });
    const invModule = await prisma.module.findUnique({ where: { code: 'inventory' } });

    starterPlanId = starterPlan!.id;
    enterprisePlanId = enterprisePlan!.id;
    inventoryModuleId = invModule!.id;
  });

  afterAll(async () => {
    // Clean up test tenant company
    try {
      if (tenantCompanyId) {
        await prisma.company.delete({
          where: { id: tenantCompanyId },
        });
      }
    } catch {
      // Ignore cleanup error
    }
  });

  describe('1. Super Admin Role & Access Control', () => {
    it('Super Admin can access platform overview statistics', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/stats')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.metrics).toBeDefined();
      expect(res.body.data.metrics.totalCompanies).toBeGreaterThanOrEqual(1);
      expect(res.body.data.planDistribution).toBeDefined();
    });

    it('Tenant Company Admin is rejected from Super Admin routes with HTTP 403 INSUFFICIENT_ROLE', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/stats')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INSUFFICIENT_ROLE');
    });

    it('Tenant Employee is rejected from Super Admin routes with HTTP 403 INSUFFICIENT_ROLE', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/companies')
        .set('Authorization', `Bearer ${tenantEmployeeToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INSUFFICIENT_ROLE');
    });

    it('Unauthenticated requests are rejected with HTTP 401', async () => {
      const res = await request(app).get('/api/v1/super-admin/stats');
      expect(res.status).toBe(401);
    });
  });

  describe('2. Company Directory & Management', () => {
    it('Super Admin can list tenant companies with plan and user metadata', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/companies')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const target = res.body.data.find((c: any) => c.id === tenantCompanyId);
      expect(target).toBeDefined();
      expect(target.userCount).toBe(2); // admin + employee
      expect(target.status).toBe('ACTIVE');
    });

    it('Super Admin can view detailed company profile with entitlement matrix', async () => {
      const res = await request(app)
        .get(`/api/v1/super-admin/companies/${tenantCompanyId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.company.id).toBe(tenantCompanyId);
      expect(res.body.data.users.length).toBe(2);
      expect(Array.isArray(res.body.data.entitlements)).toBe(true);
      expect(res.body.data.entitlements.length).toBe(16);
    });
  });

  describe('3. Company Deactivation & Suspension Security', () => {
    it('Super Admin deactivates tenant company', async () => {
      const res = await request(app)
        .patch(`/api/v1/super-admin/companies/${tenantCompanyId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'INACTIVE' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('INACTIVE');
    });

    it('Tenant user is blocked with HTTP 403 COMPANY_INACTIVE when company is suspended', async () => {
      const res = await request(app)
        .get('/api/v1/tenant/profile')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('COMPANY_INACTIVE');
    });

    it('Super Admin is NOT locked out when managing an inactive company', async () => {
      const res = await request(app)
        .get(`/api/v1/super-admin/companies/${tenantCompanyId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.company.status).toBe('INACTIVE');
    });

    it('Super Admin reactivates tenant company, restoring tenant access', async () => {
      const activateRes = await request(app)
        .patch(`/api/v1/super-admin/companies/${tenantCompanyId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'ACTIVE' });

      expect(activateRes.status).toBe(200);
      expect(activateRes.body.data.status).toBe('ACTIVE');

      const tenantRes = await request(app)
        .get('/api/v1/tenant/profile')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(tenantRes.status).toBe(200);
      expect(tenantRes.body.data.company.id).toBe(tenantCompanyId);
    });
  });

  describe('4. Plan Assignment & Module Entitlements', () => {
    it('Super Admin assigns STARTER plan to tenant company', async () => {
      const res = await request(app)
        .post(`/api/v1/super-admin/companies/${tenantCompanyId}/plan`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ planId: starterPlanId });

      expect(res.status).toBe(200);
      expect(res.body.data.plan.code).toBe('STARTER');
    });

    it('Company Admin has access to enabled module (invoices) on STARTER plan', async () => {
      const res = await request(app)
        .get('/api/v1/tenant/invoices-check')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.scope).toBe('INVOICES_AUTHORIZED');
    });

    it('Company Admin is blocked with HTTP 403 MODULE_DISABLED for inventory on STARTER plan despite having permission', async () => {
      const res = await request(app)
        .get('/api/v1/tenant/inventory-check')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('MODULE_DISABLED');
      expect(res.body.error.message).toContain('inventory');
    });
  });

  describe('5. Company-Level Module Overrides', () => {
    it('Super Admin enables inventory via company override on STARTER company', async () => {
      const res = await request(app)
        .patch(`/api/v1/super-admin/companies/${tenantCompanyId}/modules/${inventoryModuleId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ enabled: true, reason: 'Trial promotional override' });

      expect(res.status).toBe(200);
      expect(res.body.data.enabled).toBe(true);
    });

    it('Company Admin now succeeds accessing inventory due to module override', async () => {
      const res = await request(app)
        .get('/api/v1/tenant/inventory-check')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.scope).toBe('INVENTORY_AUTHORIZED');
    });

    it('Super Admin resets module override back to plan default', async () => {
      const res = await request(app)
        .patch(`/api/v1/super-admin/companies/${tenantCompanyId}/modules/${inventoryModuleId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resetToPlan: true });

      expect(res.status).toBe(200);
      expect(res.body.data.reset).toBe(true);
    });

    it('Company Admin is immediately blocked again with HTTP 403 MODULE_DISABLED after override removal', async () => {
      const res = await request(app)
        .get('/api/v1/tenant/inventory-check')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('MODULE_DISABLED');
    });
  });

  describe('6. Plan & Module Catalog Management', () => {
    let createdPlanId: string;

    it('Super Admin can list all 16 platform ERP modules', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/modules')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(16);
      expect(res.body.data.some((m: any) => m.code === 'inventory')).toBe(true);
      expect(res.body.data.some((m: any) => m.code === 'invoices')).toBe(true);
    });

    it('Super Admin can list subscription plans', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/plans')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(3);
    });

    it('Super Admin can create a new subscription plan', async () => {
      const newPlanCode = `TEST_PLAN_${uniqueSuffix}`;
      const res = await request(app)
        .post('/api/v1/super-admin/plans')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          code: newPlanCode,
          name: 'Custom Enterprise Test Plan',
          description: 'Special tier for large operations',
          moduleCodes: ['dashboard', 'invoices', 'customers', 'sales'],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe(newPlanCode);
      createdPlanId = res.body.data.id;
    });

    it('Super Admin can update an existing plan', async () => {
      const res = await request(app)
        .patch(`/api/v1/super-admin/plans/${createdPlanId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Updated Enterprise Test Plan',
          description: 'Updated tier description',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Updated Enterprise Test Plan');

      // Clean up test plan
      await prisma.planModule.deleteMany({ where: { planId: createdPlanId } });
      await prisma.plan.delete({ where: { id: createdPlanId } });
    });
  });

  describe('7. Platform Security Audit Trail', () => {
    it('Super Admin actions are captured in platform audit logs', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/audit-logs')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);

      // Verify that events like COMPANY_ACTIVATED or MODULE_OVERRIDE are present
      const events = res.body.data.map((l: any) => l.event);
      expect(
        events.includes('COMPANY_DEACTIVATED') ||
        events.includes('COMPANY_ACTIVATED') ||
        events.includes('MODULE_OVERRIDE_SET') ||
        events.includes('PLAN_ASSIGNED')
      ).toBe(true);
    });
  });

  describe('8. Customer Activation Codes Management', () => {
    let generatedCodeString: string;
    let generatedCodeId: string;

    it('Super Admin can generate a customer activation code', async () => {
      const res = await request(app)
        .post('/api/v1/super-admin/activation-codes')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          maxUses: 1,
          expiresInDays: 30,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toMatch(/^JZX-ERP-(?:[0-9A-F]{8}-){3}[0-9A-F]{8}$/);
      expect(res.body.data.status).toBe('ACTIVE');

      generatedCodeString = res.body.data.code;
    });

    it('Super Admin can list activation codes and find the generated code', async () => {
      const res = await request(app)
        .get('/api/v1/super-admin/activation-codes')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      const found = res.body.data.find((c: any) => c.status === 'ACTIVE');
      expect(found).toBeDefined();
      generatedCodeId = found.id;
    });

    it('Tenant Admin (non-super-admin) cannot manage activation codes (403)', async () => {
      const listRes = await request(app)
        .get('/api/v1/super-admin/activation-codes')
        .set('Authorization', `Bearer ${tenantAdminToken}`);

      expect(listRes.status).toBe(403);

      const createRes = await request(app)
        .post('/api/v1/super-admin/activation-codes')
        .set('Authorization', `Bearer ${tenantAdminToken}`)
        .send({ maxUses: 1 });

      expect(createRes.status).toBe(403);
    });

    it('Customer company can register using the generated activation code', async () => {
      const companySuffix = Date.now().toString().slice(-6);
      const regRes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          companyName: `Onboarded Co ${companySuffix}`,
          country: 'INDIA',
          fullName: 'Onboarded Admin',
          email: `onboarded.admin.${companySuffix}@test.com`,
          password: fixturePassword,
          activationCode: generatedCodeString,
        });

      expect(regRes.status).toBe(201);
      expect(regRes.body.success).toBe(true);

      // Clean up newly registered company
      await prisma.company.delete({ where: { id: regRes.body.data.company.id } });
    });

    it('Super Admin can revoke an activation code', async () => {
      // Create another code to revoke
      const createRes = await request(app)
        .post('/api/v1/super-admin/activation-codes')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ maxUses: 1 });

      expect(createRes.status).toBe(201);
      const codeHash = createRes.body.data.codeHash;

      const codeRecord = await prisma.activationCode.findUnique({
        where: { codeHash },
      });
      expect(codeRecord).toBeDefined();

      const revokeRes = await request(app)
        .patch(`/api/v1/super-admin/activation-codes/${codeRecord!.id}/revoke`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(revokeRes.status).toBe(200);
      expect(revokeRes.body.data.status).toBe('REVOKED');

      // Verify that revoked code cannot be used for registration
      const failedReg = await request(app)
        .post('/api/v1/auth/register')
        .send({
          companyName: 'Revoked Attempt Co',
          country: 'INDIA',
          fullName: 'Revoked Admin',
          email: `revoked.${Date.now()}@test.com`,
          password: fixturePassword,
          activationCode: createRes.body.data.code,
        });

      expect(failedReg.status).toBe(400);
      expect(failedReg.body.error.code).toBe('INVALID_ACTIVATION_CODE');

      // Clean up test code
      await prisma.activationCode.delete({ where: { id: codeRecord!.id } });
    });
  });
});
