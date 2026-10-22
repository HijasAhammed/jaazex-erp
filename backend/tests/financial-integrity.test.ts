import { createTestPassword } from './helpers/fixtures';
import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { prisma } from '../src/config/database';
import { TokenService } from '../src/services/token.service';
import { PasswordService } from '../src/services/password.service';
import { Roles } from '../src/constants/roles';
import { SeedService } from '../src/services/seed.service';
import { Decimal } from '@prisma/client/runtime/library';

const fixturePassword = createTestPassword();

describe('Phase 3.3A: Financial Integrity Integration Suite', () => {
  const app = createApp();
  let companyA: any; // India (INR)
  let companyB: any; // UAE (AED)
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

  beforeAll(async () => {
    // Seed initial roles, permissions, modules, plans
    await SeedService.seedAll();

    const passwordHash = await PasswordService.hash(fixturePassword);
    const companyAdminRole = await prisma.role.findUnique({ where: { name: Roles.COMPANY_ADMIN } });
    const enterprisePlan = await prisma.plan.findUnique({ where: { code: 'ENTERPRISE' } });

    // Setup Company A (India, INR)
    companyA = await prisma.company.create({
      data: {
        companyCode: `JZX-FIN-A-${Date.now().toString().slice(-6)}`,
        name: 'Financial Integrity Co A',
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
        email: `admin.fina.${Date.now()}@test.com`,
        fullName: 'Admin Fin A',
        passwordHash,
        roleId: companyAdminRole!.id,
        status: 'ACTIVE',
      },
    });
    tokenA = TokenService.generateAuthTokens(userA.id, companyA.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    // Company A Tax Config
    await prisma.companyTaxConfig.create({
      data: {
        companyId: companyA.id,
        taxRegime: 'GST',
        state: 'Maharashtra',
        gstin: '27AABCT2345D1Z5',
        taxInclusivePricing: false,
      },
    });

    // Customer A (Maharashtra, Intra-state)
    customerA = await prisma.customer.create({
      data: {
        companyId: companyA.id,
        customerCode: `CUST-A-${Date.now().toString().slice(-4)}`,
        name: 'Customer India A',
        email: `customerA.${Date.now()}@test.com`,
        state: 'Maharashtra',
        country: 'INDIA',
        gstin: '27AABCT9999D1Z9',
      },
    });

    // Warehouse A & Stock
    warehouseA = await prisma.warehouse.create({
      data: {
        companyId: companyA.id,
        warehouseCode: `WH-A-${Date.now().toString().slice(-4)}`,
        name: 'Warehouse A',
      },
    });

    // Categories & Units
    const categoryA = await prisma.productCategory.create({
      data: { companyId: companyA.id, code: `CAT-A-${Date.now().toString().slice(-4)}`, name: 'Category A' },
    });
    const unitA = await prisma.unitOfMeasure.create({
      data: { companyId: companyA.id, code: `UNT-A-${Date.now().toString().slice(-4)}`, name: 'Pieces A', symbol: 'pcs' },
    });

    productA = await prisma.product.create({
      data: {
        companyId: companyA.id,
        sku: `SKU-A-${Date.now().toString().slice(-4)}`,
        name: 'Product A India',
        categoryId: categoryA.id,
        unitId: unitA.id,
        sellingPrice: 10000,
        purchasePrice: 5000,
        isStockTracked: true,
      },
    });

    await prisma.inventoryStock.create({
      data: {
        companyId: companyA.id,
        productId: productA.id,
        warehouseId: warehouseA.id,
        quantity: 500,
        averageCost: 5000,
      },
    });

    // Setup Company B (UAE, AED)
    companyB = await prisma.company.create({
      data: {
        companyCode: `JZX-FIN-B-${Date.now().toString().slice(-6)}`,
        name: 'Financial Integrity Co B',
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
        email: `admin.finb.${Date.now()}@test.com`,
        fullName: 'Admin Fin B',
        passwordHash,
        roleId: companyAdminRole!.id,
        status: 'ACTIVE',
      },
    });
    tokenB = TokenService.generateAuthTokens(userB.id, companyB.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    await prisma.companyTaxConfig.create({
      data: {
        companyId: companyB.id,
        taxRegime: 'VAT',
        trn: '100000000000003',
        taxInclusivePricing: false,
      },
    });

    customerB = await prisma.customer.create({
      data: {
        companyId: companyB.id,
        customerCode: `CUST-B-${Date.now().toString().slice(-4)}`,
        name: 'Customer UAE B',
        email: `customerB.${Date.now()}@test.com`,
        country: 'UAE',
      },
    });

    warehouseB = await prisma.warehouse.create({
      data: {
        companyId: companyB.id,
        warehouseCode: `WH-B-${Date.now().toString().slice(-4)}`,
        name: 'Warehouse B',
      },
    });

    const categoryB = await prisma.productCategory.create({
      data: { companyId: companyB.id, code: `CAT-B-${Date.now().toString().slice(-4)}`, name: 'Category B' },
    });
    const unitB = await prisma.unitOfMeasure.create({
      data: { companyId: companyB.id, code: `UNT-B-${Date.now().toString().slice(-4)}`, name: 'Pieces B', symbol: 'pcs' },
    });

    productB = await prisma.product.create({
      data: {
        companyId: companyB.id,
        sku: `SKU-B-${Date.now().toString().slice(-4)}`,
        name: 'Product B UAE',
        categoryId: categoryB.id,
        unitId: unitB.id,
        sellingPrice: 200,
        purchasePrice: 100,
        isStockTracked: true,
      },
    });

    await prisma.inventoryStock.create({
      data: {
        companyId: companyB.id,
        productId: productB.id,
        warehouseId: warehouseB.id,
        quantity: 500,
        averageCost: 100,
      },
    });
  });

  // =========================================================================
  // 1. Currency Integrity: Invoice & Payment vs Company Currency
  // =========================================================================
  describe('1. Currency Integrity Tests', () => {
    it('Requires invoice currency to strictly match company base currency (INR company)', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      // Company A base currency is INR. Attempting to create invoice with currency AED:
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          currency: 'AED', // Mismatched currency
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 10000 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CURRENCY_MISMATCH');
    });

    it('Requires invoice currency to strictly match company base currency (AED company)', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      // Company B base currency is AED. Attempting to create invoice with currency INR:
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          customerId: customerB.id,
          warehouseId: warehouseB.id,
          dueDate: dueDate.toISOString(),
          currency: 'INR', // Mismatched currency
          lines: [{ productId: productB.id, quantity: 1, unitPrice: 200 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CURRENCY_MISMATCH');
    });

    it('Accepts explicitly matching currency for INR company', async () => {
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
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 10000 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.currency).toBe('INR');
    });

    it('Accepts explicitly matching currency for AED company', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          customerId: customerB.id,
          warehouseId: warehouseB.id,
          dueDate: dueDate.toISOString(),
          currency: 'AED',
          lines: [{ productId: productB.id, quantity: 1, unitPrice: 200 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.currency).toBe('AED');
    });

    it('Verifies created invoice inherits company base currency when not specified (INR company)', async () => {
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

      expect(res.status).toBe(201);
      expect(res.body.data.currency).toBe('INR');
    });

    it('Verifies created invoice inherits company base currency when not specified (AED company)', async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          customerId: customerB.id,
          warehouseId: warehouseB.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productB.id, quantity: 1, unitPrice: 200 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.currency).toBe('AED');
    });
  });

  // =========================================================================
  // 2. Partial Payments & Balance Depletion
  // =========================================================================
  describe('2. Partial Payments & Multiple Payments Lifecycle', () => {
    let invoiceId: string;
    let totalAmount: number;

    beforeAll(async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      // Create invoice: 2 units @ 10,000 = 20,000 subtotal + 18% GST (1800 + 1800) = 23,600 total
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productA.id, quantity: 2, unitPrice: 10000 }],
        });

      expect(res.status).toBe(201);
      invoiceId = res.body.data.id;
      totalAmount = Number(res.body.data.totalAmount);

      // Finalize invoice
      const finalRes = await request(app)
        .post(`/api/v1/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(finalRes.status).toBe(200);
      expect(finalRes.body.data.status).toBe('FINALIZED');
      expect(Number(finalRes.body.data.balanceAmount)).toBe(totalAmount);
      expect(Number(finalRes.body.data.paidAmount)).toBe(0);
    });

    it('Applies first partial payment accurately and sets status to PARTIALLY_PAID', async () => {
      const paymentAmount = 10000;
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: paymentAmount,
          paymentMethod: 'BANK_TRANSFER',
          referenceNumber: 'PARTIAL-1',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.currency).toBe('INR');

      // Verify invoice state
      const inv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      expect(Number(inv.paidAmount)).toBe(paymentAmount);
      expect(Number(inv.balanceAmount)).toBe(totalAmount - paymentAmount);
      expect(inv.status).toBe('PARTIALLY_PAID');
    });

    it('Applies second partial payment and calculates remaining balance without drift', async () => {
      const paymentAmount = 5000;
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: paymentAmount,
          paymentMethod: 'BANK_TRANSFER',
          referenceNumber: 'PARTIAL-2',
        });

      expect(res.status).toBe(201);

      const inv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      expect(Number(inv.paidAmount)).toBe(15000);
      expect(Number(inv.balanceAmount)).toBe(totalAmount - 15000);
      expect(inv.status).toBe('PARTIALLY_PAID');
    });

    it('Applies final payment completing the balance and sets status to PAID', async () => {
      const remainingBalance = totalAmount - 15000;
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: remainingBalance,
          paymentMethod: 'UPI',
          referenceNumber: 'FINAL-PAY',
        });

      expect(res.status).toBe(201);

      const inv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      expect(Number(inv.paidAmount)).toBe(totalAmount);
      expect(Number(inv.balanceAmount)).toBe(0);
      expect(inv.status).toBe('PAID');

      // Check sum of payments directly from database
      const payments = await prisma.customerPayment.findMany({ where: { salesInvoiceId: invoiceId } });
      const sumPayments = payments.reduce((acc, p) => acc.add(new Decimal(p.amount)), new Decimal(0));
      expect(sumPayments.toNumber()).toBe(totalAmount);
    });

    it('Rejects subsequent payment once invoice status is PAID', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: 100,
          paymentMethod: 'CASH',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVOICE_NOT_PAYABLE');
    });
  });

  // =========================================================================
  // 3. Overpayment Prevention (Sequential)
  // =========================================================================
  describe('3. Overpayment Prevention', () => {
    let invoiceId: string;
    let totalAmount: number;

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

      invoiceId = res.body.data.id;
      totalAmount = Number(res.body.data.totalAmount);

      await request(app)
        .post(`/api/v1/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
    });

    it('Rejects payment exceeding total outstanding invoice balance', async () => {
      const excessiveAmount = totalAmount + 500;
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: excessiveAmount,
          paymentMethod: 'BANK_TRANSFER',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('OVERPAYMENT_NOT_ALLOWED');

      // Verify invoice balance was untouched
      const inv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      expect(Number(inv.balanceAmount)).toBe(totalAmount);
      expect(Number(inv.paidAmount)).toBe(0);
    });
  });

  // =========================================================================
  // 4. Concurrency Integrity: Concurrent Payments Exceeding Outstanding Balance
  // =========================================================================
  describe('4. Payment Concurrency Integrity', () => {
    let invoiceId: string;
    let totalAmount: number;

    beforeAll(async () => {
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      // Create an invoice with total e.g. 11,800 INR (10,000 + 18% GST)
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          warehouseId: warehouseA.id,
          dueDate: dueDate.toISOString(),
          lines: [{ productId: productA.id, quantity: 1, unitPrice: 10000 }],
        });

      invoiceId = res.body.data.id;
      totalAmount = Number(res.body.data.totalAmount);

      await request(app)
        .post(`/api/v1/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
    });

    it('Guarantees transactional integrity when concurrent payments together exceed balance', async () => {
      // Outstanding balance is totalAmount (e.g., 11,800).
      // Fire two concurrent payment requests of 7,000 each.
      // Combined total = 14,000 > 11,800.
      // In a strict concurrent financial system:
      // Exactly ONE should succeed, and the other MUST fail with OVERPAYMENT_NOT_ALLOWED or race detection.
      const paymentAmount = Math.ceil(totalAmount * 0.6); // 60% of total
      const p1 = request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: paymentAmount,
          paymentMethod: 'BANK_TRANSFER',
          referenceNumber: 'CONCURRENT-TXN-1',
        });

      const p2 = request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: paymentAmount,
          paymentMethod: 'BANK_TRANSFER',
          referenceNumber: 'CONCURRENT-TXN-2',
        });

      const [res1, res2] = await Promise.all([p1, p2]);

      // Check statuses of both responses
      const statuses = [res1.status, res2.status];
      const successCount = statuses.filter((s) => s === 201).length;

      // Check database state
      const inv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      const payments = await prisma.customerPayment.findMany({ where: { salesInvoiceId: invoiceId } });
      const sumRecordedPayments = payments.reduce((acc, p) => acc.add(new Decimal(p.amount)), new Decimal(0)).toNumber();

      // Integrity assertion 1: Sum of payments in DB must not exceed invoice total
      expect(
        sumRecordedPayments,
        `Total payments recorded (${sumRecordedPayments}) must not exceed total amount (${totalAmount})`
      ).toBeLessThanOrEqual(totalAmount);

      // Integrity assertion 2: paidAmount on sales_invoices must exactly equal sum of customer_payments
      expect(
        Number(inv.paidAmount),
        `Invoice paidAmount (${inv.paidAmount}) must strictly match sum of payments (${sumRecordedPayments})`
      ).toBe(sumRecordedPayments);

      // Integrity assertion 3: Exactly one transaction should have succeeded
      expect(
        successCount,
        `Only 1 concurrent payment of ${paymentAmount} against ${totalAmount} balance should succeed`
      ).toBe(1);
    });

    it('Repeatedly verifies concurrent overpayments are prevented across multiple contention rounds', async () => {
      // Repeat across 3 fresh cycles to prove no race conditions or deadlock regressions
      for (let round = 1; round <= 3; round++) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 30);

        const createRes = await request(app)
          .post('/api/v1/invoices')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            customerId: customerA.id,
            warehouseId: warehouseA.id,
            dueDate: dueDate.toISOString(),
            lines: [{ productId: productA.id, quantity: 1, unitPrice: 10000 }],
          });

        const roundInvoiceId = createRes.body.data.id;
        const roundTotal = Number(createRes.body.data.totalAmount);

        await request(app)
          .post(`/api/v1/invoices/${roundInvoiceId}/finalize`)
          .set('Authorization', `Bearer ${tokenA}`);

        // Fire 3 simultaneous payment requests each trying to pay 40% of the total (combined 120% > 100%)
        const paymentAmount = Math.ceil(roundTotal * 0.4);
        const requests = [1, 2, 3].map((idx) =>
          request(app)
            .post('/api/v1/payments')
            .set('Authorization', `Bearer ${tokenA}`)
            .send({
              customerId: customerA.id,
              salesInvoiceId: roundInvoiceId,
              amount: paymentAmount,
              paymentMethod: 'BANK_TRANSFER',
              referenceNumber: `ROUND-${round}-TXN-${idx}`,
            })
        );

        const results = await Promise.all(requests);
        const successes = results.filter((r) => r.status === 201);
        const rejected = results.filter((r) => r.status === 400);

        // At most 2 can succeed (2 * 40% = 80% <= 100%, 3 * 40% = 120% > 100%)
        expect(successes.length, `Round ${round}: At most 2 payments of 40% can fit in 100%`).toBe(2);
        expect(rejected.length, `Round ${round}: The 3rd payment must be rejected`).toBe(1);
        expect(rejected[0].body.error.code).toBe('OVERPAYMENT_NOT_ALLOWED');

        // Check DB state for this round
        const roundInv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: roundInvoiceId } });
        const roundPayments = await prisma.customerPayment.findMany({ where: { salesInvoiceId: roundInvoiceId } });
        const sumPayments = roundPayments.reduce((acc, p) => acc.add(new Decimal(p.amount)), new Decimal(0)).toNumber();

        expect(sumPayments).toBeLessThanOrEqual(roundTotal);
        expect(Number(roundInv.paidAmount)).toBe(sumPayments);
        expect(Number(roundInv.balanceAmount)).toBe(roundTotal - sumPayments);
      }
    });
  });

  // =========================================================================
  // 5. Tenant Isolation for Payment Allocation
  // =========================================================================
  describe('5. Tenant Isolation for Payment Allocation', () => {
    let invoiceAId: string;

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

      invoiceAId = res.body.data.id;
      await request(app)
        .post(`/api/v1/invoices/${invoiceAId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);
    });

    it('Rejects payment when Company B attempts to pay Company A invoice', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenB}`) // Tenant B token
        .send({
          customerId: customerB.id,
          salesInvoiceId: invoiceAId, // Company A invoice
          amount: 500,
          paymentMethod: 'BANK_TRANSFER',
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('INVOICE_NOT_FOUND');
    });

    it('Rejects payment when Company A attempts to record payment using Company B customer', async () => {
      const res = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`) // Tenant A token
        .send({
          customerId: customerB.id, // Company B customer
          salesInvoiceId: invoiceAId,
          amount: 500,
          paymentMethod: 'BANK_TRANSFER',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CUSTOMER_MISMATCH');
    });
  });

  // =========================================================================
  // 6. Immutability of Financial Records During Read-Only Integrity Checks
  // =========================================================================
  describe('6. Read-Only Integrity Checks Immutability', () => {
    let invoiceId: string;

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

      invoiceId = res.body.data.id;
      await request(app)
        .post(`/api/v1/invoices/${invoiceId}/finalize`)
        .set('Authorization', `Bearer ${tokenA}`);

      await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          customerId: customerA.id,
          salesInvoiceId: invoiceId,
          amount: 2000,
          paymentMethod: 'CASH',
        });
    });

    it('Ensures read-only queries do not mutate financial records or timestamps', async () => {
      // Snapshot state before reads
      const beforeInv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      const beforePayments = await prisma.customerPayment.findMany({ where: { salesInvoiceId: invoiceId } });

      // Perform multiple read operations
      const getInvoiceRes = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(getInvoiceRes.status).toBe(200);

      const listInvoicesRes = await request(app)
        .get('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(listInvoicesRes.status).toBe(200);

      const customerTxRes = await request(app)
        .get(`/api/v1/payments/customers/${customerA.id}/transactions`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(customerTxRes.status).toBe(200);

      const listPaymentsRes = await request(app)
        .get('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(listPaymentsRes.status).toBe(200);

      // Snapshot state after reads
      const afterInv = await prisma.salesInvoice.findUniqueOrThrow({ where: { id: invoiceId } });
      const afterPayments = await prisma.customerPayment.findMany({ where: { salesInvoiceId: invoiceId } });

      // Assert complete identity
      expect(afterInv.updatedAt.getTime()).toBe(beforeInv.updatedAt.getTime());
      expect(afterInv.status).toBe(beforeInv.status);
      expect(afterInv.paidAmount.toString()).toBe(beforeInv.paidAmount.toString());
      expect(afterInv.balanceAmount.toString()).toBe(beforeInv.balanceAmount.toString());
      expect(afterPayments.length).toBe(beforePayments.length);
      expect(afterPayments[0].amount.toString()).toBe(beforePayments[0].amount.toString());
    });
  });

  describe('Draft warehouse-only assignment', () => {
    async function draft() {
      const res = await request(app).post('/api/v1/invoices').set('Authorization', `Bearer ${tokenA}`).send({
        customerId: customerA.id, dueDate: '2027-01-01T00:00:00.000Z', notes: 'Keep these notes',
        lines: [{ productId: productA.id, quantity: 1, unitPrice: 100, discountAmount: 3 }],
      });
      expect(res.status).toBe(201);
      return res.body.data.id as string;
    }
    async function snapshot(id: string) {
      const row = await prisma.salesInvoice.findUniqueOrThrow({ where: { id }, include: { lines: true } });
      const { warehouseId: _warehouse, updatedAt: _updated, ...financial } = row;
      return JSON.parse(JSON.stringify(financial));
    }
    it('assigns without recalculating snapshots, altering lines or creating stock movements', async () => {
      const id = await draft();
      const before = await snapshot(id);
      const movementCount = await prisma.stockMovement.count({ where: { companyId: companyA.id } });
      const stocks = await prisma.inventoryStock.findMany({ where: { companyId: companyA.id }, orderBy: { id: 'asc' } });
      const config = await prisma.companyTaxConfig.findUniqueOrThrow({ where: { companyId: companyA.id } });
      await prisma.companyTaxConfig.update({ where: { companyId: companyA.id }, data: { taxInclusivePricing: !config.taxInclusivePricing } });
      try {
        const res = await request(app).patch(`/api/v1/invoices/${id}`).set('Authorization', `Bearer ${tokenA}`).send({ warehouseId: warehouseA.id });
        expect(res.status).toBe(200);
        expect(res.body.data.warehouseId).toBe(warehouseA.id);
        expect(res.body.data.status).toBe('DRAFT');
        expect(await snapshot(id)).toEqual(before);
        expect(await prisma.stockMovement.count({ where: { companyId: companyA.id } })).toBe(movementCount);
        expect(await prisma.inventoryStock.findMany({ where: { companyId: companyA.id }, orderBy: { id: 'asc' } })).toEqual(stocks);
        expect(await prisma.auditLog.count({ where: { companyId: companyA.id, event: 'SALES_INVOICE_UPDATED' } })).toBeGreaterThan(0);
      } finally {
        await prisma.companyTaxConfig.update({ where: { companyId: companyA.id }, data: { taxInclusivePricing: config.taxInclusivePricing } });
      }
    });
    it('rejects cross-tenant warehouses and cross-tenant invoices', async () => {
      const id = await draft();
      const before = await snapshot(id);
      expect((await request(app).patch(`/api/v1/invoices/${id}`).set('Authorization', `Bearer ${tokenA}`).send({ warehouseId: warehouseB.id })).status).toBe(404);
      expect((await request(app).patch(`/api/v1/invoices/${id}`).set('Authorization', `Bearer ${tokenB}`).send({ warehouseId: warehouseB.id })).status).toBe(404);
      expect(await snapshot(id)).toEqual(before);
      expect((await prisma.salesInvoice.findUniqueOrThrow({ where: { id } })).warehouseId).toBeNull();
    });
    it('rejects inactive, nonexistent and invalid warehouse IDs', async () => {
      const id = await draft();
      const inactive = await prisma.warehouse.create({ data: { companyId: companyA.id, warehouseCode: 'TEST-INACTIVE-ASSIGN', name: 'Inactive test', isActive: false } });
      for (const warehouseId of [inactive.id, '00000000-0000-4000-8000-000000000001', 'invalid']) {
        const res = await request(app).patch(`/api/v1/invoices/${id}`).set('Authorization', `Bearer ${tokenA}`).send({ warehouseId });
        expect([400, 404]).toContain(res.status);
      }
      expect((await prisma.salesInvoice.findUniqueOrThrow({ where: { id } })).warehouseId).toBeNull();
    });
    it.each(['FINALIZED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'])('rejects changes to %s invoices', async status => {
      const id = await draft();
      await prisma.salesInvoice.update({ where: { id }, data: { status } });
      const before = await snapshot(id);
      const res = await request(app).patch(`/api/v1/invoices/${id}`).set('Authorization', `Bearer ${tokenA}`).send({ warehouseId: warehouseA.id });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVOICE_NOT_EDITABLE');
      expect(await snapshot(id)).toEqual(before);
    });
    it('requires authentication and invoices.update permission', async () => {
      const id = await draft();
      expect((await request(app).patch(`/api/v1/invoices/${id}`).send({ warehouseId: warehouseA.id })).status).toBe(401);
      const restrictedRole = await prisma.role.create({ data: { name: `WAREHOUSE_READ_ONLY_${Date.now()}`, description: 'Disposable test role' } });
      const readPermission = await prisma.permission.findUniqueOrThrow({ where: { name: 'invoices.read' } });
      await prisma.rolePermission.create({ data: { roleId: restrictedRole.id, permissionId: readPermission.id } });
      const restricted = await prisma.user.create({ data: { companyId: companyA.id, roleId: restrictedRole.id, email: `warehouse-read-${Date.now()}@example.test`, fullName: 'Disposable reader', passwordHash: userA.passwordHash, status: 'ACTIVE' } });
      const token = TokenService.generateAuthTokens(restricted.id, companyA.id, restrictedRole.name).tokens.accessToken;
      expect((await request(app).patch(`/api/v1/invoices/${id}`).set('Authorization', `Bearer ${token}`).send({ warehouseId: warehouseA.id })).status).toBe(403);
    });
  });
});

