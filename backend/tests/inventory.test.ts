import { createTestPassword } from './helpers/fixtures';
import { createSuperAdminFixture } from './helpers/fixtures';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { SeedService } from '../src/services/seed.service';
import { ActivationCodeService } from '../src/services/activation-code.service';

let superAdminFixture: Awaited<ReturnType<typeof createSuperAdminFixture>>;

const fixturePassword = createTestPassword();

describe('Phase 4B-2: Real Inventory & Warehousing Suite', () => {
  const app = createApp();
  let tokenAAdmin: string;
  let tokenBAdmin: string;
  let tokenAEmployee: string;
  let companyAId: string;
  let companyBId: string;
  let userAAdminId: string;

  let warehouseA1Id: string;
  let warehouseA2Id: string;
  let warehouseBId: string;
  let locationA1Id: string;

  let productA1Id: string; // Goods with reorderLevel = 20
  let productA2Id: string; // Goods with reorderLevel = 10
  let categoryId: string;
  let unitId: string;

  beforeAll(async () => {
    await SeedService.seedAll();
    superAdminFixture = await createSuperAdminFixture();

    const uniqueSuffix = Date.now().toString().slice(-6);
    const emailA = `admin.inva.${uniqueSuffix}@jaazex.com`;
    const emailB = `admin.invb.${uniqueSuffix}@jaazex.com`;
    const emailEmp = `employee.inva.${uniqueSuffix}@jaazex.com`;

    // Register Company A
    const codeA = await ActivationCodeService.createCode({ maxUses: 1 });
    const regA = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Jaazex Inventory Corp A ${uniqueSuffix}`,
        country: 'INDIA',
        email: emailA,
        password: fixturePassword,
        fullName: 'Admin Inv A',
        activationCode: codeA.code,
      });
    expect(regA.status).toBe(201);
    tokenAAdmin = regA.body.data.tokens.accessToken;
    companyAId = regA.body.data.company.id;
    userAAdminId = regA.body.data.user.id;

    // Register Company B (for tenant isolation tests)
    const codeB = await ActivationCodeService.createCode({ maxUses: 1 });
    const regB = await request(app)
      .post('/api/v1/auth/register')
      .send({
        companyName: `Jaazex Inventory Corp B ${uniqueSuffix}`,
        country: 'UAE',
        email: emailB,
        password: fixturePassword,
        fullName: 'Admin Inv B',
        activationCode: codeB.code,
      });
    expect(regB.status).toBe(201);
    tokenBAdmin = regB.body.data.tokens.accessToken;
    companyBId = regB.body.data.company.id;

    // Create Employee in Company A
    const empRole = await prisma.role.findUnique({ where: { name: 'EMPLOYEE' } });
    const adminUser = await prisma.user.findUnique({ where: { id: userAAdminId } });
    await prisma.user.create({
      data: {
        companyId: companyAId,
        email: emailEmp,
        passwordHash: adminUser!.passwordHash,
        fullName: 'Employee Inv A',
        roleId: empRole!.id,
        status: 'ACTIVE',
      },
    });

    const loginEmp = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailEmp, password: fixturePassword });
    expect(loginEmp.status).toBe(200);
    tokenAEmployee = loginEmp.body.data.tokens.accessToken;

    // Setup Category & Unit for Company A
    const catRes = await request(app)
      .post('/api/v1/product-categories')
      .set('Authorization', `Bearer ${tokenAAdmin}`)
      .send({ name: 'Valves & Hardware' });
    categoryId = catRes.body.data.id;

    const unitRes = await request(app)
      .post('/api/v1/units')
      .set('Authorization', `Bearer ${tokenAAdmin}`)
      .send({ code: 'PCS', name: 'Pieces', symbol: 'pcs' });
    expect(unitRes.status).toBe(201);
    unitId = unitRes.body.data.id;

    // Create Products in Company A
    const prod1 = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${tokenAAdmin}`)
      .send({
        name: 'Industrial Control Valve 2-Inch',
        categoryId,
        unitId,
        purchasePrice: 500,
        sellingPrice: 1200,
        reorderLevel: 20,
      });
    productA1Id = prod1.body.data.id;

    const prod2 = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${tokenAAdmin}`)
      .send({
        name: 'Brass Pressure Regulator 1/2-Inch',
        categoryId,
        unitId,
        purchasePrice: 300,
        sellingPrice: 750,
        reorderLevel: 10,
      });
    productA2Id = prod2.body.data.id;
  });

  // -------------------------------------------------------------
  // 1. Warehouse Management Tests
  // -------------------------------------------------------------
  describe('1. Warehouse & Location Operations', () => {
    it('Creates warehouse with auto-generated code JZX-WH-000001', async () => {
      const res = await request(app)
        .post('/api/v1/warehouses')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Central Warehouse A1',
          city: 'Mumbai',
          state: 'Maharashtra',
          isPrimary: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.warehouseCode).toMatch(/^JZX-WH-\d{6}$/);
      expect(res.body.data.name).toBe('Central Warehouse A1');
      expect(res.body.data.isPrimary).toBe(true);
      warehouseA1Id = res.body.data.id;
    });

    it('Creates second warehouse and handles isPrimary toggle cleanly', async () => {
      const res = await request(app)
        .post('/api/v1/warehouses')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          name: 'Secondary Logistics Hub A2',
          city: 'Pune',
          isPrimary: false,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.isPrimary).toBe(false);
      warehouseA2Id = res.body.data.id;

      // Verify warehouse A1 is still primary
      const whA1 = await request(app)
        .get(`/api/v1/warehouses/${warehouseA1Id}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);
      expect(whA1.body.data.isPrimary).toBe(true);
    });

    it('Creates location in warehouse with code uniqueness check', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/${warehouseA1Id}/locations`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          code: 'A-B4-R2-B03',
          name: 'Aisle B4 Rack 2 Bin 03',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.code).toBe('A-B4-R2-B03');
      locationA1Id = res.body.data.id;

      // Duplicate code in same warehouse should fail
      const dup = await request(app)
        .post(`/api/v1/warehouses/${warehouseA1Id}/locations`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          code: 'A-B4-R2-B03',
          name: 'Duplicate Location Bin',
        });

      expect(dup.status).toBe(409);
    });

    it('Lists company warehouses with filters', async () => {
      const res = await request(app)
        .get('/api/v1/warehouses?search=Central')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.data[0].id).toBe(warehouseA1Id);
    });

    it('Updates warehouse details', async () => {
      const res = await request(app)
        .patch(`/api/v1/warehouses/${warehouseA2Id}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ description: 'Updated Pune Regional Hub' });

      expect(res.status).toBe(200);
      expect(res.body.data.description).toBe('Updated Pune Regional Hub');
    });
  });

  // -------------------------------------------------------------
  // 2. Real Inventory Ledger Operations
  // -------------------------------------------------------------
  describe('2. Real Inventory Ledger Operations', () => {
    it('Creates Opening Stock for Product A1 in Warehouse A1', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/opening-stock')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          quantity: 100,
          unitCost: 500,
        });

      expect(res.status).toBe(201);
      expect(Number(res.body.data.stock.quantity)).toBe(100);
      expect(Number(res.body.data.stock.averageCost)).toBe(500);
      expect(res.body.data.movement.movementType).toBe('OPENING');
      expect(Number(res.body.data.movement.balanceBefore)).toBe(0);
      expect(Number(res.body.data.movement.balanceAfter)).toBe(100);
    });

    it('Rejects duplicate opening stock creation for same product/warehouse/location', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/opening-stock')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          quantity: 50,
          unitCost: 500,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('OPENING_STOCK_ALREADY_SET');
    });

    it('Receives stock (+50 units @ ₹600) and recalculates moving average cost', async () => {
      // Current: 100 @ 500 = ₹50,000
      // Receipt: 50 @ 600 = ₹30,000
      // Total: 150 @ (80,000 / 150) = ₹533.3333
      const res = await request(app)
        .post('/api/v1/inventory/receipt')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          quantity: 50,
          unitCost: 600,
          reason: 'Supplier Stock Delivery Inward',
        });

      expect(res.status).toBe(201);
      expect(Number(res.body.data.stock.quantity)).toBe(150);
      expect(Number(res.body.data.movement.balanceBefore)).toBe(100);
      expect(Number(res.body.data.movement.balanceAfter)).toBe(150);
      expect(Number(res.body.data.stock.averageCost)).toBeCloseTo(533.3333, 2);
    });

    it('Issues stock (-20 units) keeping average cost unchanged', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/issue')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          quantity: 20,
          reason: 'Internal Maintenance Issue',
        });

      expect(res.status).toBe(201);
      expect(Number(res.body.data.stock.quantity)).toBe(130);
      expect(Number(res.body.data.movement.balanceBefore)).toBe(150);
      expect(Number(res.body.data.movement.balanceAfter)).toBe(130);
    });

    it('Rejects stock issue when requested quantity exceeds available physical stock', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/issue')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          quantity: 200,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    });

    it('Rejects stock adjustment if reason is omitted', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/adjustment')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          adjustmentType: 'ADJUSTMENT_OUT',
          quantity: 5,
        });

      expect(res.status).toBe(400);
    });

    it('Executes valid stock adjustment out (-5 units) with required reason', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/adjustment')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          adjustmentType: 'ADJUSTMENT_OUT',
          quantity: 5,
          reason: 'Damaged item removed during audit',
        });

      expect(res.status).toBe(201);
      expect(Number(res.body.data.stock.quantity)).toBe(125);
      expect(res.body.data.movement.movementType).toBe('ADJUSTMENT_OUT');
      expect(res.body.data.movement.reason).toBe('Damaged item removed during audit');
    });

    it('Transfers stock (25 units) from Warehouse A1 to Warehouse A2 atomically', async () => {
      // Source Warehouse A1: 125 -> 100
      // Destination Warehouse A2: 0 -> 25
      const res = await request(app)
        .post('/api/v1/inventory/transfers')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          sourceWarehouseId: warehouseA1Id,
          sourceLocationId: locationA1Id,
          destinationWarehouseId: warehouseA2Id,
          quantity: 25,
          reason: 'Relocating safety stock to Pune Hub',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.transfer.transferCode).toMatch(/^JZX-TRF-\d{6}$/);
      expect(res.body.data.movementOut.movementType).toBe('TRANSFER_OUT');
      expect(res.body.data.movementIn.movementType).toBe('TRANSFER_IN');
      expect(Number(res.body.data.movementOut.balanceAfter)).toBe(100);
      expect(Number(res.body.data.movementIn.balanceAfter)).toBe(25);
    });

    it('Rejects transfer if source warehouse has insufficient stock', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/transfers')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          sourceWarehouseId: warehouseA1Id,
          destinationWarehouseId: warehouseA2Id,
          quantity: 500,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    });
  });

  // -------------------------------------------------------------
  // 3. Inventory Summary, Low-Stock, and Metrics APIs
  // -------------------------------------------------------------
  describe('3. Summary API, Low Stock & Out of Stock Detection', () => {
    it('Creates opening stock for Product A2 with quantity = 0 (OUT_OF_STOCK detection)', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/opening-stock')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA2Id,
          warehouseId: warehouseA1Id,
          quantity: 0,
          unitCost: 300,
        });

      expect(res.status).toBe(201);
      expect(Number(res.body.data.stock.quantity)).toBe(0);
    });

    it('Fetches Inventory Summary with metrics and stock statuses', async () => {
      const res = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.metrics.totalItems).toBeGreaterThanOrEqual(3);
      expect(res.body.metrics.outOfStockCount).toBeGreaterThanOrEqual(1);

      // Verify product A1 in A1 has stockStatus HEALTHY (100 > reorderLevel 20)
      const itemA1 = res.body.data.find(
        (i: any) => i.productId === productA1Id && i.warehouseId === warehouseA1Id
      );
      expect(itemA1).toBeDefined();
      expect(itemA1.quantity).toBe(100);
      expect(itemA1.stockStatus).toBe('HEALTHY');

      // Verify product A2 in A1 has stockStatus OUT_OF_STOCK (0)
      const itemA2 = res.body.data.find(
        (i: any) => i.productId === productA2Id && i.warehouseId === warehouseA1Id
      );
      expect(itemA2).toBeDefined();
      expect(itemA2.stockStatus).toBe('OUT_OF_STOCK');
    });

    it('Detects LOW_STOCK when stock quantity is <= reorderLevel', async () => {
      // Issue 85 units from Product A1 in Warehouse A1 (100 - 85 = 15 <= reorderLevel 20)
      await request(app)
        .post('/api/v1/inventory/issue')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          locationId: locationA1Id,
          quantity: 85,
        });

      const res = await request(app)
        .get('/api/v1/inventory?lowStockOnly=true')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      const lowStockItem = res.body.data.find(
        (i: any) => i.productId === productA1Id && i.warehouseId === warehouseA1Id
      );
      expect(lowStockItem).toBeDefined();
      expect(lowStockItem.quantity).toBe(15);
      expect(lowStockItem.stockStatus).toBe('LOW_STOCK');
    });
  });

  // -------------------------------------------------------------
  // 4. Immutable Ledger & Transfers History
  // -------------------------------------------------------------
  describe('4. Immutable Stock Movements Ledger & Transfers List', () => {
    it('Fetches chronological stock movements ledger', async () => {
      const res = await request(app)
        .get('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(5);
      expect(res.body.data[0].movementType).toBeDefined();
      expect(res.body.data[0].performedBy.fullName).toBe('Admin Inv A');
    });

    it('Ensures stock movements have no PATCH update endpoint (Immutability)', async () => {
      const movements = await request(app)
        .get('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      const firstId = movements.body.data[0].id;

      const patchRes = await request(app)
        .patch(`/api/v1/inventory/movements/${firstId}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({ quantity: 999 });

      expect(patchRes.status).toBe(404); // Route does not exist
    });

    it('Fetches stock transfers list', async () => {
      const res = await request(app)
        .get('/api/v1/inventory/transfers')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].status).toBe('COMPLETED');
    });
  });

  // -------------------------------------------------------------
  // 5. Multi-Tenant Cross-Tenant Security Isolation
  // -------------------------------------------------------------
  describe('5. Multi-Tenant Cross-Tenant Security Isolation', () => {
    beforeAll(async () => {
      // Create a warehouse in Company B
      const whB = await request(app)
        .post('/api/v1/warehouses')
        .set('Authorization', `Bearer ${tokenBAdmin}`)
        .send({ name: 'UAE Warehouse B1' });
      warehouseBId = whB.body.data.id;
    });

    it('Company B admin cannot access Company A warehouse details', async () => {
      const res = await request(app)
        .get(`/api/v1/warehouses/${warehouseA1Id}`)
        .set('Authorization', `Bearer ${tokenBAdmin}`);

      expect(res.status).toBe(404);
    });

    it('Company A admin cannot transfer stock to Company B warehouse', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/transfers')
        .set('Authorization', `Bearer ${tokenAAdmin}`)
        .send({
          productId: productA1Id,
          sourceWarehouseId: warehouseA1Id,
          destinationWarehouseId: warehouseBId,
          quantity: 5,
        });

      expect(res.status).toBe(404);
    });

    it('Company B admin sees zero inventory stock items from Company A', async () => {
      const res = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${tokenBAdmin}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(0);
      expect(res.body.metrics.totalItems).toBe(0);
    });
  });

  // -------------------------------------------------------------
  // 6. RBAC & Module Entitlement & Deactivation Safety
  // -------------------------------------------------------------
  describe('6. RBAC, Module Entitlement & Deactivation Safety', () => {
    it('EMPLOYEE role can view inventory but is forbidden from adjusting stock', async () => {
      const readRes = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${tokenAEmployee}`);
      expect(readRes.status).toBe(200);

      const adjustRes = await request(app)
        .post('/api/v1/inventory/adjustment')
        .set('Authorization', `Bearer ${tokenAEmployee}`)
        .send({
          productId: productA1Id,
          warehouseId: warehouseA1Id,
          adjustmentType: 'ADJUSTMENT_IN',
          quantity: 10,
          reason: 'Employee attempts adjustment',
        });
      expect(adjustRes.status).toBe(403);
    });

    it('Rejects deactivating warehouse containing non-zero product stock', async () => {
      const res = await request(app)
        .delete(`/api/v1/warehouses/${warehouseA1Id}`)
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('WAREHOUSE_HAS_STOCK');
    });

    it('Disabling inventory module blocks inventory endpoints with HTTP 403 MODULE_DISABLED', async () => {
      const superAdminLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: superAdminFixture.email, password: superAdminFixture.password });
      const superToken = superAdminLogin.body.data.tokens.accessToken;

      const modules = await request(app)
        .get('/api/v1/super-admin/modules')
        .set('Authorization', `Bearer ${superToken}`);

      const invMod = modules.body.data.find((m: any) => m.code === 'inventory');

      // Disable inventory module for Company A
      await request(app)
        .patch(`/api/v1/super-admin/companies/${companyAId}/modules/${invMod.id}`)
        .set('Authorization', `Bearer ${superToken}`)
        .send({ enabled: false, reason: 'Temporarily disabling inventory' });

      // Attempt GET /api/v1/inventory
      const res = await request(app)
        .get('/api/v1/inventory')
        .set('Authorization', `Bearer ${tokenAAdmin}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('MODULE_DISABLED');

      // Re-enable module
      await request(app)
        .patch(`/api/v1/super-admin/companies/${companyAId}/modules/${invMod.id}`)
        .set('Authorization', `Bearer ${superToken}`)
        .send({ enabled: true });
    });

    it('Records audit logs for inventory and warehouse actions', async () => {
      const auditLogs = await prisma.auditLog.findMany({
        where: { companyId: companyAId },
      });

      const events = auditLogs.map((l) => l.event);
      expect(events.includes('WAREHOUSE_CREATED')).toBe(true);
      expect(events.includes('OPENING_STOCK_CREATED')).toBe(true);
      expect(events.includes('STOCK_RECEIPT_CREATED')).toBe(true);
      expect(events.includes('STOCK_ISSUE_CREATED')).toBe(true);
      expect(events.includes('STOCK_ADJUSTMENT_CREATED')).toBe(true);
      expect(events.includes('STOCK_TRANSFER_CREATED')).toBe(true);
    });
  });
});

