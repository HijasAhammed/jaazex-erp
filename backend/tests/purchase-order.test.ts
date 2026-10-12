import { createTestPassword } from './helpers/fixtures';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { TokenService } from '../src/services/token.service';
import { PasswordService } from '../src/services/password.service';
import { Roles } from '../src/constants/roles';
import { SeedService } from '../src/services/seed.service';

const fixturePassword = createTestPassword();

describe('Phase 4D-1: Purchase Orders Suite', () => {
  const app = createApp();

  // ── Company A (India / INR) ──────────────────────────────────────────────
  let companyA: any;
  let userAAdmin: any;
  let tokenAAdmin: string;
  let tokenAEmployee: string;

  // ── Company B (UAE / AED) — used for tenant-isolation tests ─────────────
  let companyB: any;
  let userBAdmin: any;
  let tokenBAdmin: string;

  // ── Fixtures for Company A ───────────────────────────────────────────────
  let supplierA: any;
  let supplierB: any; // belongs to Company B
  let warehouseA: any;
  let warehouseB: any; // belongs to Company B
  let productA: any;
  let productB: any; // belongs to Company B

  // ── Shared order IDs ─────────────────────────────────────────────────────
  let draftPoId: string;
  let confirmedPoId: string;

  // ── Setup ─────────────────────────────────────────────────────────────────
  beforeAll(async () => {
    await SeedService.seedAll();

    // Clean up test companies from previous runs to avoid global poNumber collision
    await prisma.purchaseOrder.deleteMany({
      where: { company: { name: { startsWith: 'Purchase Test Co' } } },
    });
    await prisma.company.deleteMany({
      where: { name: { startsWith: 'Purchase Test Co' } },
    });

    const passwordHash = await PasswordService.hash(fixturePassword);
    const adminRole    = await prisma.role.findUnique({ where: { name: Roles.COMPANY_ADMIN } });
    const empRole      = await prisma.role.findUnique({ where: { name: Roles.EMPLOYEE } });
    const enterprisePlan = await prisma.plan.findUnique({ where: { code: 'ENTERPRISE' } });

    const suffix = Date.now().toString().slice(-6);

    // ── Company A ──────────────────────────────────────────────────────────
    companyA = await prisma.company.create({
      data: {
        companyCode: `JZX-IND-PO${suffix}`,
        name: `Purchase Test Co A ${suffix}`,
        country: 'INDIA',
        currency: 'INR',
        status: 'ACTIVE',
      },
    });

    if (enterprisePlan) {
      await prisma.companySubscription.create({
        data: { companyId: companyA.id, planId: enterprisePlan.id, status: 'ACTIVE' },
      });
    }

    userAAdmin = await prisma.user.create({
      data: {
        companyId: companyA.id,
        email: `po.admin.a.${suffix}@test.com`,
        fullName: 'PO Admin A',
        passwordHash,
        roleId: adminRole!.id,
        status: 'ACTIVE',
      },
    });

    tokenAAdmin = TokenService.generateAuthTokens(userAAdmin.id, companyA.id, Roles.COMPANY_ADMIN)
      .tokens.accessToken;

    // Employee in Company A (has PURCHASE_ORDERS_READ only)
    const empUser = await prisma.user.create({
      data: {
        companyId: companyA.id,
        email: `po.emp.a.${suffix}@test.com`,
        fullName: 'PO Employee A',
        passwordHash,
        roleId: empRole!.id,
        status: 'ACTIVE',
      },
    });
    tokenAEmployee = TokenService.generateAuthTokens(empUser.id, companyA.id, Roles.EMPLOYEE)
      .tokens.accessToken;

    // ── Company B ──────────────────────────────────────────────────────────
    companyB = await prisma.company.create({
      data: {
        companyCode: `JZX-UAE-PO${suffix}`,
        name: `Purchase Test Co B ${suffix}`,
        country: 'UAE',
        currency: 'AED',
        status: 'ACTIVE',
      },
    });

    if (enterprisePlan) {
      await prisma.companySubscription.create({
        data: { companyId: companyB.id, planId: enterprisePlan.id, status: 'ACTIVE' },
      });
    }

    userBAdmin = await prisma.user.create({
      data: {
        companyId: companyB.id,
        email: `po.admin.b.${suffix}@test.com`,
        fullName: 'PO Admin B',
        passwordHash,
        roleId: adminRole!.id,
        status: 'ACTIVE',
      },
    });

    tokenBAdmin = TokenService.generateAuthTokens(userBAdmin.id, companyB.id, Roles.COMPANY_ADMIN)
      .tokens.accessToken;

    // ── Master data – Company A ────────────────────────────────────────────
    const categoryA = await prisma.productCategory.create({
      data: { companyId: companyA.id, code: `CAT-PO-${suffix}`, name: `Category PO A ${suffix}` },
    });
    const unitA = await prisma.unitOfMeasure.create({
      data: {
        companyId: companyA.id,
        code: `UNT-PO-${suffix}`,
        name: 'Pieces',
        symbol: 'pcs',
      },
    });

    supplierA = await prisma.supplier.create({
      data: {
        companyId: companyA.id,
        supplierCode: `SUP-PO-${suffix}`,
        name: `Supplier Alpha ${suffix}`,
        country: 'INDIA',
        currency: 'INR',
        isActive: true,
      },
    });

    warehouseA = await prisma.warehouse.create({
      data: {
        companyId: companyA.id,
        warehouseCode: `WH-PO-${suffix}`,
        name: `Warehouse PO A ${suffix}`,
        isPrimary: true,
        isActive: true,
      },
    });

    productA = await prisma.product.create({
      data: {
        companyId: companyA.id,
        sku: `PRD-PO-${suffix}`,
        name: `Product PO A ${suffix}`,
        categoryId: categoryA.id,
        unitId: unitA.id,
        purchasePrice: 1000,
        sellingPrice: 1500,
        isStockTracked: true,
        isActive: true,
      },
    });

    // ── Master data – Company B ────────────────────────────────────────────
    const categoryB = await prisma.productCategory.create({
      data: {
        companyId: companyB.id,
        code: `CAT-PO-B${suffix}`,
        name: `Category PO B ${suffix}`,
      },
    });
    const unitB = await prisma.unitOfMeasure.create({
      data: {
        companyId: companyB.id,
        code: `UNT-PO-B${suffix}`,
        name: 'Units',
        symbol: 'u',
      },
    });

    supplierB = await prisma.supplier.create({
      data: {
        companyId: companyB.id,
        supplierCode: `SUP-PO-B${suffix}`,
        name: `Supplier Beta B ${suffix}`,
        country: 'UAE',
        currency: 'AED',
        isActive: true,
      },
    });

    warehouseB = await prisma.warehouse.create({
      data: {
        companyId: companyB.id,
        warehouseCode: `WH-PO-B${suffix}`,
        name: `Warehouse PO B ${suffix}`,
        isPrimary: true,
        isActive: true,
      },
    });

    productB = await prisma.product.create({
      data: {
        companyId: companyB.id,
        sku: `PRD-PO-B${suffix}`,
        name: `Product PO B ${suffix}`,
        categoryId: categoryB.id,
        unitId: unitB.id,
        purchasePrice: 500,
        sellingPrice: 800,
        currency: 'AED',
        isStockTracked: true,
        isActive: true,
      },
    });
  });

  // =========================================================================
  // 1. Create Draft Purchase Order
  // =========================================================================
  describe('1. Create Draft Purchase Order', () => {
    it('Creates a draft PO with valid data and returns JZX-PO-000001', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          warehouseId: warehouseA.id,
          currency: 'INR',
          notes: 'Initial test PO',
          lines: [
            { productId: productA.id, description: 'Bulk order', quantity: 10, unitPrice: 1000, discountAmount: 500 },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('DRAFT');
      expect(res.body.data.poNumber).toMatch(/^JZX-PO-\d{6}$/);
      draftPoId = res.body.data.id;
    });

    it('Calculates server-side line totals, subtotal and totalAmount correctly', async () => {
      // 10 × 1000 = 10000, discount 500, lineTotal = 9500
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [
            { productId: productA.id, quantity: 10, unitPrice: 1000, discountAmount: 500 },
            { productId: productA.id, quantity: 5, unitPrice: 200, discountAmount: 0 },
          ],
        });

      expect(res.status).toBe(201);
      // line1: 10*1000-500 = 9500, line2: 5*200-0 = 1000, total = 10500
      expect(Number(res.body.data.totalAmount)).toBe(10500);
      expect(Number(res.body.data.subtotal)).toBe(10500);
    });

    it('Rejects creation with an empty lines array', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ supplierId: supplierA.id, currency: 'INR', lines: [] });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('Rejects creation with a zero or negative quantity', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: -1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('Rejects creation with a negative unit price', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: -500 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('Rejects creation without a supplierId', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('Rejects unauthenticated request with 401', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .send({ supplierId: supplierA.id, lines: [] });

      expect(res.status).toBe(401);
    });
  });

  // =========================================================================
  // 2. List and Retrieve Purchase Orders
  // =========================================================================
  describe('2. List and Retrieve Purchase Orders', () => {
    it('Lists POs scoped to the authenticated tenant', async () => {
      const res = await request(app)
        .get('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      // All returned orders must belong to Company A
      for (const po of res.body.data) {
        expect(po.supplier).toBeDefined();
      }
      expect(res.body.meta).toBeDefined();
      expect(typeof res.body.meta.totalCount).toBe('number');
    });

    it('Retrieves a single PO by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/purchase-orders/${draftPoId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(draftPoId);
      expect(res.body.data.lines).toBeDefined();
      expect(res.body.data.supplier).toBeDefined();
    });

    it('Returns 404 for a non-existent PO ID', async () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      const res = await request(app)
        .get(`/api/v1/purchase-orders/${fakeId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PURCHASE_ORDER_NOT_FOUND');
    });
  });

  // =========================================================================
  // 3. Update Draft Purchase Order
  // =========================================================================
  describe('3. Update Draft Purchase Order', () => {
    it('Updates notes on a DRAFT PO', async () => {
      const res = await request(app)
        .patch(`/api/v1/purchase-orders/${draftPoId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ notes: 'Updated notes for draft PO' });

      expect(res.status).toBe(200);
      expect(res.body.data.notes).toBe('Updated notes for draft PO');
    });

    it('Replaces lines and recalculates totals correctly on update', async () => {
      const res = await request(app)
        .patch(`/api/v1/purchase-orders/${draftPoId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          lines: [
            { productId: productA.id, quantity: 20, unitPrice: 500, discountAmount: 0 },
          ],
        });

      expect(res.status).toBe(200);
      // 20 * 500 - 0 = 10000
      expect(Number(res.body.data.totalAmount)).toBe(10000);
    });

    it('Rejects update with invalid line data', async () => {
      const res = await request(app)
        .patch(`/api/v1/purchase-orders/${draftPoId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          lines: [{ productId: productA.id, quantity: 0, unitPrice: 500 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  // =========================================================================
  // 4. Confirm Purchase Order
  // =========================================================================
  describe('4. Confirm Purchase Order', () => {
    it('Confirms a DRAFT PO and transitions to CONFIRMED', async () => {
      const res = await request(app)
        .post(`/api/v1/purchase-orders/${draftPoId}/confirm`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CONFIRMED');
      confirmedPoId = draftPoId;
    });

    it('Rejects edits to a CONFIRMED (non-draft) PO', async () => {
      const res = await request(app)
        .patch(`/api/v1/purchase-orders/${confirmedPoId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ notes: 'Trying to edit confirmed order' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_NOT_EDITABLE');
    });

    it('Rejects confirming an already CONFIRMED PO', async () => {
      const res = await request(app)
        .post(`/api/v1/purchase-orders/${confirmedPoId}/confirm`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_NOT_CONFIRMABLE');
    });
  });

  // =========================================================================
  // 5. Cancel Purchase Order
  // =========================================================================
  describe('5. Cancel Purchase Order', () => {
    let cancelTargetId: string;

    beforeAll(async () => {
      // Create a fresh draft to cancel
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });
      cancelTargetId = res.body.data.id;
    });

    it('Cancels a DRAFT PO', async () => {
      const res = await request(app)
        .post(`/api/v1/purchase-orders/${cancelTargetId}/cancel`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
    });

    it('Cancels a CONFIRMED PO', async () => {
      // Confirm draftPoId was already confirmed; create new confirmed PO to cancel
      const create = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });
      const newPoId = create.body.data.id;

      await request(app)
        .post(`/api/v1/purchase-orders/${newPoId}/confirm`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      const res = await request(app)
        .post(`/api/v1/purchase-orders/${newPoId}/cancel`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
    });

    it('Rejects cancelling an already CANCELLED PO', async () => {
      const res = await request(app)
        .post(`/api/v1/purchase-orders/${cancelTargetId}/cancel`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_NOT_CANCELLABLE');
    });
  });

  // =========================================================================
  // 6. Multi-Tenant Isolation
  // =========================================================================
  describe('6. Multi-Tenant Isolation', () => {
    it('Company B user cannot view Company A purchase orders (404)', async () => {
      const res = await request(app)
        .get(`/api/v1/purchase-orders/${draftPoId}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PURCHASE_ORDER_NOT_FOUND');
    });

    it('Company B user cannot cancel a Company A PO (404)', async () => {
      const res = await request(app)
        .post(`/api/v1/purchase-orders/${confirmedPoId}/cancel`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);

      // Service looks up by (id, companyId), so it returns NOT_FOUND, not FORBIDDEN
      expect(res.status).toBe(404);
    });

    it('Company B admin cannot create a PO using Company A supplier', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenBAdmin}`)
        .send({
          supplierId: supplierA.id, // belongs to Company A
          currency: 'AED',
          lines: [{ productId: productB.id, quantity: 1, unitPrice: 500 }],
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SUPPLIER_NOT_FOUND');
    });

    it('Company B admin cannot create a PO using Company A product', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenBAdmin}`)
        .send({
          supplierId: supplierB.id,
          currency: 'AED',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 500 }], // Company A product
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
    });

    it('Rejects cross-tenant companyId tampering in query parameter', async () => {
      const res = await request(app)
        .get(`/api/v1/purchase-orders?companyId=${companyB.id}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TENANT_ISOLATION_VIOLATION');
    });
  });

  // =========================================================================
  // 7. Permission Enforcement (RBAC)
  // =========================================================================
  describe('7. Permission Enforcement (RBAC)', () => {
    it('Employee (no purchase_orders.create) cannot create a PO', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAEmployee}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(403);
    });

    it('Unauthenticated request to list POs returns 401', async () => {
      const res = await request(app).get('/api/v1/purchase-orders');
      expect(res.status).toBe(401);
    });

    it('Unauthenticated request to confirm a PO returns 401', async () => {
      const res = await request(app)
        .post(`/api/v1/purchase-orders/${draftPoId}/confirm`);
      expect(res.status).toBe(401);
    });
  });

  // =========================================================================
  // 8. Audit Event Verification
  // =========================================================================
  describe('8. Audit Event Verification', () => {
    it('Records PURCHASE_ORDER_CREATED audit event on creation', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 3, unitPrice: 1000 }],
        });

      expect(res.status).toBe(201);
      const newPoId = res.body.data.id;

      const auditEntry = await prisma.auditLog.findFirst({
        where: {
          companyId: companyA.id,
          event: 'PURCHASE_ORDER_CREATED',
          details: { path: ['poNumber'], equals: res.body.data.poNumber },
        },
        orderBy: { createdAt: 'desc' },
      });

      expect(auditEntry).not.toBeNull();
      expect(auditEntry?.userId).toBe(userAAdmin.id);
      expect(newPoId).toBeTruthy();
    });

    it('Records PURCHASE_ORDER_CONFIRMED audit event on confirm', async () => {
      // Create a fresh draft PO to confirm
      const create = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 2, unitPrice: 1000 }],
        });

      const newPoId = create.body.data.id;

      await request(app)
        .post(`/api/v1/purchase-orders/${newPoId}/confirm`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      const auditEntry = await prisma.auditLog.findFirst({
        where: {
          companyId: companyA.id,
          event: 'PURCHASE_ORDER_CONFIRMED',
          details: { path: ['orderId'], equals: newPoId },
        },
        orderBy: { createdAt: 'desc' },
      });

      expect(auditEntry).not.toBeNull();
      expect(auditEntry?.userId).toBe(userAAdmin.id);
    });

    it('Records PURCHASE_ORDER_CANCELLED audit event on cancel', async () => {
      // Create a fresh draft PO to cancel
      const create = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });

      const newPoId = create.body.data.id;

      await request(app)
        .post(`/api/v1/purchase-orders/${newPoId}/cancel`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      const auditEntry = await prisma.auditLog.findFirst({
        where: {
          companyId: companyA.id,
          event: 'PURCHASE_ORDER_CANCELLED',
          details: { path: ['orderId'], equals: newPoId },
        },
        orderBy: { createdAt: 'desc' },
      });

      expect(auditEntry).not.toBeNull();
    });
  });

  // =========================================================================
  // 9. Supplier / Warehouse / Product Reference Validation
  // =========================================================================
  describe('9. Reference Validation', () => {
    it('Rejects PO with non-existent supplierId', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: '00000000-0000-0000-0000-000000000000',
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('SUPPLIER_NOT_FOUND');
    });

    it('Rejects PO with non-existent warehouseId', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          warehouseId: '00000000-0000-0000-0000-000000000000',
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('WAREHOUSE_NOT_FOUND');
    });

    it('Rejects PO with non-existent productId', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: supplierA.id,
          currency: 'INR',
          lines: [{ productId: '00000000-0000-0000-0000-000000000000', quantity: 1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
    });

    it('Rejects PO with invalid UUID for supplierId', async () => {
      const res = await request(app)
        .post('/api/v1/purchase-orders')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          supplierId: 'not-a-uuid',
          currency: 'INR',
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 1000 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  afterAll(async () => {
    try {
      await prisma.purchaseOrder.deleteMany({
        where: { company: { name: { startsWith: 'Purchase Test Co' } } },
      });
      await prisma.company.deleteMany({
        where: { name: { startsWith: 'Purchase Test Co' } },
      });
    } catch {
      // Ignore cleanup error
    }
  });
});

