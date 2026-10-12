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

describe('Phase 4B-1: Core ERP Master Data Suite', () => {
  const app = createApp();

  const uniqueSuffix = Date.now().toString().slice(-6);
  const companyAAdminEmail = `company.a.admin.${uniqueSuffix}@jaazex-test.com`;
  const companyAEmpEmail = `company.a.emp.${uniqueSuffix}@jaazex-test.com`;
  const companyBAdminEmail = `company.b.admin.${uniqueSuffix}@jaazex-test.com`;
  const password = fixturePassword;

  let tokenAAdmin: string;
  let tokenAEmp: string;
  let tokenBAdmin: string;
  let companyIdA: string;
  let companyIdB: string;

  let createdCustomerId: string;
  let createdSupplierId: string;
  let createdCategoryId: string;
  let createdUnitId: string;
  let createdProductId: string;

  beforeAll(async () => {
    // Seed initial roles, permissions, modules, plans
    await SeedService.seedAll();
    superAdminFixture = await createSuperAdminFixture();

    // Register Company A (India)
    const codeA = await ActivationCodeService.createCode({ maxUses: 1 });
    const regA = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `MasterData Corp A ${uniqueSuffix}`,
        country: 'INDIA',
        fullName: 'Admin A',
        email: companyAAdminEmail,
        password,
        activationCode: codeA.code,
      });

    expect(regA.status).toBe(201);
    tokenAAdmin = regA.body.data.tokens.accessToken;
    companyIdA = regA.body.data.company.id;

    // Create Employee in Company A
    const empRole = await prisma.role.findUnique({ where: { name: Roles.EMPLOYEE } });
    await prisma.user.create({
      data: {
        companyId: companyIdA,
        email: companyAEmpEmail,
        fullName: 'Employee A',
        passwordHash: await prisma.user.findUnique({ where: { email: companyAAdminEmail } }).then((u) => u!.passwordHash),
        roleId: empRole!.id,
        status: 'ACTIVE',
      },
    });

    const empLogin = await request(app).post('/api/v1/auth/login').send({ email: companyAEmpEmail, password });
    expect(empLogin.status).toBe(200);
    tokenAEmp = empLogin.body.data.tokens.accessToken;

    // Register Company B (UAE)
    const codeB = await ActivationCodeService.createCode({ maxUses: 1 });
    const regB = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `MasterData Corp B ${uniqueSuffix}`,
        country: 'UAE',
        fullName: 'Admin B',
        email: companyBAdminEmail,
        password,
        activationCode: codeB.code,
      });

    expect(regB.status).toBe(201);
    tokenBAdmin = regB.body.data.tokens.accessToken;
    companyIdB = regB.body.data.company.id;
  }, 30000);

  afterAll(async () => {
    try {
      if (companyIdA) await prisma.company.delete({ where: { id: companyIdA } });
      if (companyIdB) await prisma.company.delete({ where: { id: companyIdB } });
    } catch {
      // Cleanup fallback
    }
  });

  describe('1. Customers Master Data', () => {
    it('Creates customer with auto-generated customer code JZX-CUS-000001', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Apex Logistics Ltd',
          legalName: 'Apex Logistics Private Limited',
          customerType: 'BUSINESS',
          email: `contact.apex.${uniqueSuffix}@apexlogistics.com`,
          phone: '+91 98765 00001',
          city: 'Mumbai',
          country: 'INDIA',
          taxRegistrationNumber: '27AAAAA1234A1Z5',
          paymentTermsDays: 30,
          creditLimit: 500000,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.customerCode).toMatch(/^JZX-CUS-\d{6}$/);
      expect(res.body.data.name).toBe('Apex Logistics Ltd');
      expect(res.body.data.companyId).toBe(companyIdA);

      createdCustomerId = res.body.data.id;
    });

    it('Rejects customer creation with invalid email or negative credit limit', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Bad Customer',
          email: 'not-an-email',
          creditLimit: -500,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('Lists company customers with pagination and search', async () => {
      const res = await request(app)
        .get('/api/v1/customers?q=Apex')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].name).toBe('Apex Logistics Ltd');
    });

    it('Updates customer record', async () => {
      const res = await request(app)
        .patch(`/api/v1/customers/${createdCustomerId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Apex Logistics International Ltd',
          paymentTermsDays: 45,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Apex Logistics International Ltd');
      expect(res.body.data.paymentTermsDays).toBe(45);
    });

    it('Deactivates customer (soft delete / isActive = false)', async () => {
      const res = await request(app)
        .delete(`/api/v1/customers/${createdCustomerId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(false);
    });
  });

  describe('2. Suppliers Master Data', () => {
    it('Creates supplier with auto-generated code JZX-SUP-000001', async () => {
      const res = await request(app)
        .post('/api/v1/suppliers')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Global Metal Supplies FZE',
          supplierType: 'BUSINESS',
          email: `sales.${uniqueSuffix}@globalmetal.com`,
          phone: '+971 4 800 9000',
          city: 'Dubai',
          country: 'UAE',
          taxRegistrationNumber: '100000000000003',
          paymentTermsDays: 60,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.supplierCode).toMatch(/^JZX-SUP-\d{6}$/);
      expect(res.body.data.name).toBe('Global Metal Supplies FZE');

      createdSupplierId = res.body.data.id;
    });

    it('Updates and deactivates supplier', async () => {
      const updateRes = await request(app)
        .patch(`/api/v1/suppliers/${createdSupplierId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ notes: 'Preferred industrial metal vendor' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.notes).toBe('Preferred industrial metal vendor');

      const deactRes = await request(app)
        .delete(`/api/v1/suppliers/${createdSupplierId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(deactRes.status).toBe(200);
      expect(deactRes.body.data.isActive).toBe(false);
    });
  });

  describe('3. Product Categories & Units of Measure', () => {
    it('Creates product category and unit of measure', async () => {
      const catRes = await request(app)
        .post('/api/v1/product-categories')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Industrial Valves',
          description: 'High pressure control valves and actuators',
        });

      expect(catRes.status).toBe(201);
      expect(catRes.body.data.code).toMatch(/^JZX-CAT-\d{6}$/);
      createdCategoryId = catRes.body.data.id;

      const unitRes = await request(app)
        .post('/api/v1/units')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          code: 'PCS',
          name: 'Pieces',
          symbol: 'pcs',
        });

      expect(unitRes.status).toBe(201);
      expect(unitRes.body.data.code).toBe('PCS');
      createdUnitId = unitRes.body.data.id;
    });

    it('Rejects duplicate category name or unit code in same company', async () => {
      const dupCat = await request(app)
        .post('/api/v1/product-categories')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ name: 'Industrial Valves' });

      expect(dupCat.status).toBe(409);

      const dupUnit = await request(app)
        .post('/api/v1/units')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ code: 'PCS', name: 'Pieces', symbol: 'pcs' });

      expect(dupUnit.status).toBe(409);
    });
  });

  describe('4. Products Catalog Master Data', () => {
    it('Creates product linked to category and unit', async () => {
      const res = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Control Valve 2-inch Stainless Steel',
          categoryId: createdCategoryId,
          unitId: createdUnitId,
          productType: 'GOODS',
          brand: 'Honeywell',
          purchasePrice: 12500.50,
          sellingPrice: 18900.00,
          reorderLevel: 5,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.sku).toMatch(/^JZX-PRD-\d{6}$/);
      expect(res.body.data.name).toBe('Control Valve 2-inch Stainless Steel');
      expect(res.body.data.categoryId).toBe(createdCategoryId);
      expect(res.body.data.unitId).toBe(createdUnitId);

      createdProductId = res.body.data.id;
    });

    it('Rejects product creation with negative price or inactive category', async () => {
      const negPriceRes = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Invalid Product',
          categoryId: createdCategoryId,
          unitId: createdUnitId,
          purchasePrice: -100,
        });

      expect(negPriceRes.status).toBe(400);

      // Deactivate category then try to create product
      const tempCat = await request(app)
        .post('/api/v1/product-categories')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ name: 'Temp Inactive Category' });

      await request(app)
        .delete(`/api/v1/product-categories/${tempCat.body.data.id}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      const inactiveCatRes = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Product under Inactive Category',
          categoryId: tempCat.body.data.id,
          unitId: createdUnitId,
        });

      expect(inactiveCatRes.status).toBe(400);
      expect(inactiveCatRes.body.error.code).toBe('CATEGORY_INACTIVE');
    });

    it('Updates product details and deactivates product', async () => {
      const updateRes = await request(app)
        .patch(`/api/v1/products/${createdProductId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ sellingPrice: 19500.00 });

      expect(updateRes.status).toBe(200);
      expect(Number(updateRes.body.data.sellingPrice)).toBe(19500);

      const deactRes = await request(app)
        .delete(`/api/v1/products/${createdProductId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(deactRes.status).toBe(200);
      expect(deactRes.body.data.isActive).toBe(false);
    });
  });

  describe('5. Multi-Tenant Cross-Tenant Security Isolation', () => {
    it('Company B admin cannot view Company A customer (returns 404)', async () => {
      const res = await request(app)
        .get(`/api/v1/customers/${createdCustomerId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);

      expect(res.status).toBe(404);
    });

    it('Company B admin cannot update or deactivate Company A customer (returns 404)', async () => {
      const updateRes = await request(app)
        .patch(`/api/v1/customers/${createdCustomerId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`)
        .send({ name: 'Hacked Name' });

      expect(updateRes.status).toBe(404);

      const deactRes = await request(app)
        .delete(`/api/v1/customers/${createdCustomerId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);

      expect(deactRes.status).toBe(404);
    });

    it('Company B admin cannot access Company A product, supplier, or category', async () => {
      const prodRes = await request(app)
        .get(`/api/v1/products/${createdProductId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);
      expect(prodRes.status).toBe(404);

      const suppRes = await request(app)
        .get(`/api/v1/suppliers/${createdSupplierId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);
      expect(suppRes.status).toBe(404);

      const catRes = await request(app)
        .get(`/api/v1/product-categories/${createdCategoryId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);
      expect(catRes.status).toBe(404);
    });
  });

  describe('6. RBAC & Module Entitlement Enforcement', () => {
    it('Employee lacking customers.create permission is rejected with 403 INSUFFICIENT_PERMISSION', async () => {
      const res = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${tokenAEmp}`)
        .send({ name: 'Unauthorized Customer Creation' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_PERMISSION');
    });

    it('Disabling customers module for company blocks customer access with HTTP 403 MODULE_DISABLED', async () => {
      // Super admin disables customers module override for Company A
      const superAdminLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: superAdminFixture.email, password: superAdminFixture.password });

      const saToken = superAdminLogin.body.data.tokens.accessToken;

      const custModule = await prisma.module.findUnique({ where: { code: 'customers' } });
      await request(app)
        .patch(`/api/v1/super-admin/companies/${companyIdA}/modules/${custModule!.id}`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ enabled: false, reason: 'Testing module entitlement block' });

      // Now Company A Admin attempts customer access -> blocked 403 MODULE_DISABLED
      const blockedRes = await request(app)
        .get('/api/v1/customers')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(blockedRes.status).toBe(403);
      expect(blockedRes.body.error.code).toBe('MODULE_DISABLED');

      // Re-enable module for Company A
      await request(app)
        .patch(`/api/v1/super-admin/companies/${companyIdA}/modules/${custModule!.id}`)
        .set('Authorization', `Bearer ${saToken}`)
        .send({ resetToPlan: true });

      const restoredRes = await request(app)
        .get('/api/v1/customers')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(restoredRes.status).toBe(200);
    });
  });

  describe('7. Platform Audit Trail for Master Data', () => {
    it('Records audit events for master data operations', async () => {
      const auditLogs = await prisma.auditLog.findMany({
        where: { companyId: companyIdA },
        orderBy: { createdAt: 'desc' },
      });

      const events = auditLogs.map((l) => l.event);
      expect(events.includes('CUSTOMER_CREATED')).toBe(true);
      expect(events.includes('SUPPLIER_CREATED')).toBe(true);
      expect(events.includes('PRODUCT_CREATED')).toBe(true);
      expect(events.includes('CATEGORY_CREATED')).toBe(true);
      expect(events.includes('UNIT_CREATED')).toBe(true);
    });
  });
});

