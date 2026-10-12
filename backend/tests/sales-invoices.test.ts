import { createTestPassword } from './helpers/fixtures';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { TokenService } from '../src/services/token.service';
import { PasswordService } from '../src/services/password.service';
import { Roles } from '../src/constants/roles';
import { SeedService } from '../src/services/seed.service';

const fixturePassword = createTestPassword();

describe('Phase 4B-3: Sales, Invoices & Customer Payments Suite', () => {
  const app = createApp();
  let companyA: any;
  let companyB: any;
  let userA: any;
  let userB: any;
  let tokenA: string;
  let tokenB: string;

  let customerA: any;
  let customerB: any;
  let warehouseA: any;
  let warehouseB: any;
  let productA: any;
  let productB: any;

  let salesOrderId: string;
  let draftInvoiceId: string;
  let finalizedInvoiceId: string;
  let invoiceA: any;

  beforeAll(async () => {
    // Seed initial roles, permissions, modules, plans
    await SeedService.seedAll();

    const passwordHash = await PasswordService.hash(fixturePassword);
    const companyAdminRole = await prisma.role.findUnique({ where: { name: Roles.COMPANY_ADMIN } });
    const employeeRole = await prisma.role.findUnique({ where: { name: Roles.EMPLOYEE } });
    const enterprisePlan = await prisma.plan.findUnique({ where: { code: 'ENTERPRISE' } });

    // Setup Company A (India, INR)
    companyA = await prisma.company.create({
      data: {
        companyCode: `JZX-IND-${Date.now().toString().slice(-6)}`,
        name: 'Test Sales Company A',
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

    userA = await prisma.user.create({
      data: {
        companyId: companyA.id,
        email: `admin.salesa.${Date.now()}@test.com`,
        fullName: 'Admin Sales A',
        passwordHash,
        roleId: companyAdminRole!.id,
        status: 'ACTIVE',
      },
    });

    tokenA = TokenService.generateAuthTokens(userA.id, companyA.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    // Setup Company B (UAE, AED)
    companyB = await prisma.company.create({
      data: {
        companyCode: `JZX-UAE-${Date.now().toString().slice(-6)}`,
        name: 'Test Sales Company B',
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

    userB = await prisma.user.create({
      data: {
        companyId: companyB.id,
        email: `admin.salesb.${Date.now()}@test.com`,
        fullName: 'Admin Sales B',
        passwordHash,
        roleId: companyAdminRole!.id,
        status: 'ACTIVE',
      },
    });

    tokenB = TokenService.generateAuthTokens(userB.id, companyB.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    // Create Customers
    customerA = await prisma.customer.create({
      data: {
        companyId: companyA.id,
        customerCode: 'JZX-CUS-000001',
        name: 'Acme Traders India',
        country: 'INDIA',
        currency: 'INR',
        paymentTermsDays: 30,
      },
    });

    customerB = await prisma.customer.create({
      data: {
        companyId: companyB.id,
        customerCode: 'JZX-CUS-000001',
        name: 'Apex Logistics Dubai',
        country: 'UAE',
        currency: 'AED',
        paymentTermsDays: 15,
      },
    });

    // Create Warehouses
    warehouseA = await prisma.warehouse.create({
      data: {
        companyId: companyA.id,
        warehouseCode: 'JZX-WH-000001',
        name: 'Mumbai Central Warehouse',
        isPrimary: true,
      },
    });

    warehouseB = await prisma.warehouse.create({
      data: {
        companyId: companyB.id,
        warehouseCode: 'JZX-WH-000001',
        name: 'Jebel Ali Warehouse',
        isPrimary: true,
      },
    });

    // Create Category & Unit for Product creation
    const categoryA = await prisma.productCategory.create({
      data: { companyId: companyA.id, code: 'JZX-CAT-000001', name: 'Electronics A' },
    });
    const unitA = await prisma.unitOfMeasure.create({
      data: { companyId: companyA.id, code: 'JZX-UNT-000001', name: 'Pieces', symbol: 'pcs' },
    });

    const categoryB = await prisma.productCategory.create({
      data: { companyId: companyB.id, code: 'JZX-CAT-000001', name: 'Electronics B' },
    });
    const unitB = await prisma.unitOfMeasure.create({
      data: { companyId: companyB.id, code: 'JZX-UNT-000001', name: 'Pieces', symbol: 'pcs' },
    });

    // Create Products
    productA = await prisma.product.create({
      data: {
        companyId: companyA.id,
        sku: 'JZX-PRD-000001',
        name: 'Enterprise Router X1',
        categoryId: categoryA.id,
        unitId: unitA.id,
        purchasePrice: 5000,
        sellingPrice: 10000,
        isStockTracked: true,
      },
    });

    productB = await prisma.product.create({
      data: {
        companyId: companyB.id,
        sku: 'JZX-PRD-000001',
        name: 'Industrial Switch Y2',
        categoryId: categoryB.id,
        unitId: unitB.id,
        purchasePrice: 1000,
        sellingPrice: 2000,
        currency: 'AED',
        isStockTracked: true,
      },
    });

    // Add opening stock of 100 units for productA in warehouseA
    await request(app)
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        productId: productA.id,
        warehouseId: warehouseA.id,
        quantity: 100,
        unitCost: 5000,
      });

    // Add opening stock of 50 units for productB in warehouseB
    await request(app)
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        productId: productB.id,
        warehouseId: warehouseB.id,
        quantity: 50,
        unitCost: 1000,
      });
  });

  // =========================================================================
  // 1. Sales Orders Workflow
  // =========================================================================
  describe('1. Sales Orders Workflow', () => {

    it('Creates sales order with auto-generated orderNumber JZX-SO-000001', async () => {
      const res = await request(app)
        .post('/api/v1/sales-orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          currency: 'INR',
          lines: [
            {
              productId: productA.id,
              description: 'Router unit order',
              quantity: 5,
              unitPrice: 10000,
              discountAmount: 1000,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.orderNumber).toBe('JZX-SO-000001');
      expect(res.body.data.status).toBe('DRAFT');
      expect(Number(res.body.data.totalAmount)).toBe(49000); // (5 * 10000) - 1000
      salesOrderId = res.body.data.id;
    });

    it('Lists sales orders for tenant with pagination', async () => {
      const res = await request(app)
        .get('/api/v1/sales-orders')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBe(1);
      expect(res.body.meta.totalCount).toBe(1);
    });

    it('Fetches single sales order details by ID', async () => {
      const res = await request(app)
        .get(`/api/v1/sales-orders/${salesOrderId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(salesOrderId);
      expect(res.body.data.customer.name).toBe('Acme Traders India');
    });

    it('Updates a DRAFT sales order', async () => {
      const res = await request(app)
        .patch(`/api/v1/sales-orders/${salesOrderId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          notes: 'Updated order notes',
          lines: [
            {
              productId: productA.id,
              quantity: 10,
              unitPrice: 10000,
              discountAmount: 2000,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(Number(res.body.data.totalAmount)).toBe(98000); // (10 * 10000) - 2000
      expect(res.body.data.notes).toBe('Updated order notes');
    });

    it('Confirms sales order transition from DRAFT to CONFIRMED', async () => {
      const res = await request(app)
        .post(`/api/v1/sales-orders/${salesOrderId}/confirm`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CONFIRMED');
    });

    it('Rejects updates on CONFIRMED sales orders', async () => {
      const res = await request(app)
        .patch(`/api/v1/sales-orders/${salesOrderId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ notes: 'Trying to update confirmed order' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('ORDER_NOT_EDITABLE');
    });
  });

  // =========================================================================
  // 2. Sales Invoices & Finalization Workflow
  // =========================================================================
  describe('2. Sales Invoices & Finalization Workflow', () => {

    it('Creates sales invoice in DRAFT status with JZX-INV-000001', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          currency: 'INR',
          lines: [
            {
              productId: productA.id,
              description: 'Enterprise Router X1 Sale',
              quantity: 10,
              unitPrice: 10000,
              discountAmount: 0,
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.invoiceNumber).toBe('JZX-INV-000001');
      expect(res.body.data.status).toBe('DRAFT');
      expect(Number(res.body.data.totalAmount)).toBe(118000); // 100000 + 18% IGST
      expect(Number(res.body.data.balanceAmount)).toBe(118000);
      expect(Number(res.body.data.paidAmount)).toBe(0);
      expect(res.body.data.taxRegime).toBe('GST'); // Phase 4C tax engine integration
      draftInvoiceId = res.body.data.id;
    });

    it('Finalizes draft invoice: deducts stock atomically & generates ISSUE StockMovement', async () => {
      // Check stock before finalization (100 units)
      const stockBefore = await prisma.inventoryStock.findFirst({
        where: { companyId: companyA.id, productId: productA.id, warehouseId: warehouseA.id },
      });
      expect(Number(stockBefore?.quantity)).toBe(100);

      const res = await request(app)
        .post(`/api/v1/invoices/${draftInvoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('FINALIZED');
      expect(res.body.data.finalizedAt).toBeDefined();

      // Check stock after finalization (100 - 10 = 90 units)
      const stockAfter = await prisma.inventoryStock.findFirst({
        where: { companyId: companyA.id, productId: productA.id, warehouseId: warehouseA.id },
      });
      expect(Number(stockAfter?.quantity)).toBe(90);

      // Verify immutable ISSUE StockMovement was logged
      const movement = await prisma.stockMovement.findFirst({
        where: {
          companyId: companyA.id,
          productId: productA.id,
          movementType: 'ISSUE',
          referenceType: 'SALES_INVOICE',
          referenceId: draftInvoiceId,
        },
      });

      expect(movement).toBeDefined();
      expect(Number(movement?.quantity)).toBe(10);
      expect(Number(movement?.balanceBefore)).toBe(100);
      expect(Number(movement?.balanceAfter)).toBe(90);

      finalizedInvoiceId = draftInvoiceId;
    });

    it('Rejects editing or updating a FINALIZED invoice (immutability)', async () => {
      const res = await request(app)
        .patch(`/api/v1/invoices/${finalizedInvoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ notes: 'Attempt to tamper finalized invoice' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVOICE_NOT_EDITABLE');
    });

    it('Rejects refinalizing an already FINALIZED invoice', async () => {
      const res = await request(app)
        .post(`/api/v1/invoices/${finalizedInvoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVOICE_NOT_FINALIZABLE');
    });

    it('Rejects finalizing an invoice if stock is insufficient', async () => {
      // Create draft invoice requesting 500 units (only 90 available)
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productA.id, quantity: 500, unitPrice: 10000 }],
        });

      const excessInvoiceId = createRes.body.data.id;

      const finalizeRes = await request(app)
        .post(`/api/v1/invoices/${excessInvoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(finalizeRes.status).toBe(400);
      expect(finalizeRes.body.error.code).toBe('INSUFFICIENT_STOCK');

      // Verify stock remained unchanged at 90
      const stock = await prisma.inventoryStock.findFirst({
        where: { companyId: companyA.id, productId: productA.id, warehouseId: warehouseA.id },
      });
      expect(Number(stock?.quantity)).toBe(90);
    });
  });

  // =========================================================================
  // 3. Customer Payments & Balances Workflow
  // =========================================================================
  describe('3. Customer Payments & Balances Workflow', () => {
    let invoiceId: string;

    beforeAll(async () => {
      // Create and finalize a fresh invoice for 50,000 INR
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productA.id, quantity: 5, unitPrice: 10000 }],
        });

      invoiceId = res.body.data.id;
      await request(app)
        .post(`/api/v1/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
    });

    it('Rejects payment exceeding outstanding invoice balance', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: 70000, // Total is 59,000 (50,000 + 18% IGST)
          paymentMethod: 'BANK_TRANSFER',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('OVERPAYMENT_NOT_ALLOWED');
    });

    it('Rejects negative or zero payment amounts', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: -500,
          paymentMethod: 'CASH',
        });

      expect(res.status).toBe(400);
    });

    it('Records partial payment and updates invoice status to PARTIALLY_PAID', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: 20000,
          paymentMethod: 'BANK_TRANSFER',
          referenceNumber: 'TXN-PARTIAL-001',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.paymentNumber).toBe('JZX-PAY-000001');

      // Verify invoice updated
      const invRes = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(invRes.body.data.status).toBe('PARTIALLY_PAID');
      expect(Number(invRes.body.data.paidAmount)).toBe(20000);
      expect(Number(invRes.body.data.balanceAmount)).toBe(39000);
    });

    it('Records remaining payment and updates invoice status to PAID', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: 39000,
          paymentMethod: 'UPI',
          referenceNumber: 'TXN-FULL-002',
        });

      expect(res.status).toBe(201);

      // Verify invoice updated to PAID
      const invRes = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(invRes.body.data.status).toBe('PAID');
      expect(Number(invRes.body.data.paidAmount)).toBe(59000);
      expect(Number(invRes.body.data.balanceAmount)).toBe(0);
    });

    it('Retrieves complete customer transaction history and balances', async () => {
      const res = await request(app)
        .get(`/api/v1/payments/customers/${customerA.id}/transactions`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.customer.id).toBe(customerA.id);
      expect(res.body.data.summary.totalInvoiced).toBeDefined();
      expect(res.body.data.summary.totalPaid).toBeDefined();
      expect(res.body.data.invoices.length).toBeGreaterThan(0);
      expect(res.body.data.payments.length).toBe(2);
    });
  });

  // =========================================================================
  // 4. Overdue Detection & Invoice PDF Foundation
  // =========================================================================
  describe('4. Overdue Detection & Invoice PDF Foundation', () => {
    it('Detects overdue status for invoices with past due date and positive balance', async () => {
      // Create finalized invoice with due date in the past
      const pastDueDate = new Date();
      pastDueDate.setDate(pastDueDate.getDate() - 10);

      const createRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: pastDueDate.toISOString(),
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 10000 }],
        });

      const invId = createRes.body.data.id;
      await request(app)
        .post(`/api/v1/invoices/${invId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      // Query invoice detail
      const res = await request(app)
        .get(`/api/v1/invoices/${invId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.computedStatus).toBe('OVERDUE');
    });

    it('Retrieves invoice PDF data foundation structure', async () => {
      const listRes = await request(app)
        .get('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`);

      const firstInvoiceId = listRes.body.data[0].id;

      const res = await request(app)
        .get(`/api/v1/invoices/${firstInvoiceId}/pdf`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.invoice).toBeDefined();
      expect(res.body.data.company).toBeDefined();
      expect(res.body.data.taxLines.length).toBeGreaterThan(0); // Phase 4C: tax engine populates taxLines
    });
  });

  // =========================================================================
  // 5. Multi-Tenant Isolation & Security Tests
  // =========================================================================
  describe('5. Multi-Tenant Isolation & Security Tests', () => {

    beforeAll(async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 10000 }],
        });
      invoiceA = res.body.data;
    });

    it('Company B user cannot view Company A invoices', async () => {
      const res = await request(app)
        .get(`/api/v1/invoices/${invoiceA.id}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('INVOICE_NOT_FOUND');
    });

    it('Company B user cannot finalize Company A invoices', async () => {
      const res = await request(app)
        .post(`/api/v1/invoices/${invoiceA.id}/finalize`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect(res.status).toBe(404);
    });

    it('Company B user cannot create invoice for Company A customer', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          customerId: customerA.id, // Company A customer
          warehouseId: warehouseB.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productB.id, quantity: 1, unitPrice: 2000 }],
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('CUSTOMER_NOT_FOUND');
    });

    it('Rejects cross-tenant access when companyId is tampered in query parameter', async () => {
      const res = await request(app)
        .get(`/api/v1/invoices?companyId=${companyB.id}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TENANT_ISOLATION_VIOLATION');
    });
  });
});
