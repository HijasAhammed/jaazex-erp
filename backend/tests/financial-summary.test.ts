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

describe('Phase 3.3C: Financial Summary Backend API Suite', () => {
  const app = createApp();
  let companyIndia: any;
  let companyUae: any;
  let companyEmpty: any;

  let adminIndia: any;
  let adminUae: any;
  let adminEmpty: any;
  let superAdminUser: any;
  let employeeUser: any;

  let tokenIndia: string;
  let tokenUae: string;
  let tokenEmpty: string;
  let tokenSuperAdmin: string;
  let tokenEmployee: string;

  let customerIndia: any;
  let warehouseIndia: any;
  let productIndia: any;

  let customerUae: any;
  let warehouseUae: any;
  let productUae: any;

  beforeAll(async () => {
    // Seed initial roles, permissions, modules, plans
    await SeedService.seedAll();

    const passwordHash = await PasswordService.hash(fixturePassword);
    const companyAdminRole = await prisma.role.findUniqueOrThrow({ where: { name: Roles.COMPANY_ADMIN } });
    const superAdminRole = await prisma.role.findUniqueOrThrow({ where: { name: Roles.SUPER_ADMIN } });
    const employeeRole = await prisma.role.findUniqueOrThrow({ where: { name: Roles.EMPLOYEE } });
    const enterprisePlan = await prisma.plan.findUniqueOrThrow({ where: { code: 'ENTERPRISE' } });

    // 1. Company India (INR, Asia/Kolkata)
    companyIndia = await prisma.company.create({
      data: {
        companyCode: `JZX-IND-${Date.now().toString().slice(-6)}`,
        name: 'India Financial Summary Co',
        country: 'INDIA',
        currency: 'INR',
        status: 'ACTIVE',
      },
    });
    await prisma.companySubscription.create({
      data: { companyId: companyIndia.id, planId: enterprisePlan.id, status: 'ACTIVE' },
    });
    adminIndia = await prisma.user.create({
      data: {
        companyId: companyIndia.id,
        email: `admin.ind.${Date.now()}@test.com`,
        fullName: 'Admin India',
        passwordHash,
        roleId: companyAdminRole.id,
        status: 'ACTIVE',
      },
    });
    tokenIndia = TokenService.generateAuthTokens(adminIndia.id, companyIndia.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    await prisma.companyTaxConfig.create({
      data: {
        companyId: companyIndia.id,
        taxRegime: 'GST',
        state: 'Maharashtra',
        gstin: '27AABCT2345D1Z5',
        taxInclusivePricing: false,
      },
    });

    customerIndia = await prisma.customer.create({
      data: {
        companyId: companyIndia.id,
        customerCode: `CUST-IND-${Date.now().toString().slice(-4)}`,
        name: 'India Customer',
        country: 'INDIA',
        state: 'Maharashtra',
        gstin: '27AABCT9999D1Z9',
      },
    });

    warehouseIndia = await prisma.warehouse.create({
      data: {
        companyId: companyIndia.id,
        warehouseCode: `WH-IND-${Date.now().toString().slice(-4)}`,
        name: 'Mumbai Central WH',
      },
    });

    const catIndia = await prisma.productCategory.create({
      data: { companyId: companyIndia.id, code: `CAT-IND-${Date.now().toString().slice(-4)}`, name: 'Hardware IND' },
    });
    const uomIndia = await prisma.unitOfMeasure.create({
      data: { companyId: companyIndia.id, code: `UNT-IND-${Date.now().toString().slice(-4)}`, name: 'Units IND', symbol: 'u' },
    });

    productIndia = await prisma.product.create({
      data: {
        companyId: companyIndia.id,
        sku: `SKU-IND-${Date.now().toString().slice(-4)}`,
        name: 'Server Rack IND',
        categoryId: catIndia.id,
        unitId: uomIndia.id,
        sellingPrice: 10000,
        purchasePrice: 5000,
        isStockTracked: true,
      },
    });

    await prisma.inventoryStock.create({
      data: {
        companyId: companyIndia.id,
        productId: productIndia.id,
        warehouseId: warehouseIndia.id,
        quantity: 1000,
        averageCost: 5000,
      },
    });

    // 2. Company UAE (AED, Asia/Dubai)
    companyUae = await prisma.company.create({
      data: {
        companyCode: `JZX-UAE-${Date.now().toString().slice(-6)}`,
        name: 'UAE Financial Summary Co',
        country: 'UAE',
        currency: 'AED',
        status: 'ACTIVE',
      },
    });
    await prisma.companySubscription.create({
      data: { companyId: companyUae.id, planId: enterprisePlan.id, status: 'ACTIVE' },
    });
    adminUae = await prisma.user.create({
      data: {
        companyId: companyUae.id,
        email: `admin.uae.${Date.now()}@test.com`,
        fullName: 'Admin UAE',
        passwordHash,
        roleId: companyAdminRole.id,
        status: 'ACTIVE',
      },
    });
    tokenUae = TokenService.generateAuthTokens(adminUae.id, companyUae.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    await prisma.companyTaxConfig.create({
      data: {
        companyId: companyUae.id,
        taxRegime: 'VAT',
        trn: '100000000000003',
        defaultTaxCategory: 'VAT_STANDARD',
        taxInclusivePricing: false,
      },
    });

    customerUae = await prisma.customer.create({
      data: {
        companyId: companyUae.id,
        customerCode: `CUST-UAE-${Date.now().toString().slice(-4)}`,
        name: 'UAE Customer',
        country: 'UAE',
      },
    });

    warehouseUae = await prisma.warehouse.create({
      data: {
        companyId: companyUae.id,
        warehouseCode: `WH-UAE-${Date.now().toString().slice(-4)}`,
        name: 'Dubai Jebel Ali WH',
      },
    });

    const catUae = await prisma.productCategory.create({
      data: { companyId: companyUae.id, code: `CAT-UAE-${Date.now().toString().slice(-4)}`, name: 'Hardware UAE' },
    });
    const uomUae = await prisma.unitOfMeasure.create({
      data: { companyId: companyUae.id, code: `UNT-UAE-${Date.now().toString().slice(-4)}`, name: 'Units UAE', symbol: 'u' },
    });

    productUae = await prisma.product.create({
      data: {
        companyId: companyUae.id,
        sku: `SKU-UAE-${Date.now().toString().slice(-4)}`,
        name: 'Switch Unit UAE',
        categoryId: catUae.id,
        unitId: uomUae.id,
        sellingPrice: 1000,
        purchasePrice: 500,
        currency: 'AED',
        taxCategory: 'VAT_STANDARD',
        defaultTaxRate: 5,
        isStockTracked: true,
      },
    });

    await prisma.inventoryStock.create({
      data: {
        companyId: companyUae.id,
        productId: productUae.id,
        warehouseId: warehouseUae.id,
        quantity: 1000,
        averageCost: 500,
      },
    });

    // 3. Empty Company (INR)
    companyEmpty = await prisma.company.create({
      data: {
        companyCode: `JZX-EMP-${Date.now().toString().slice(-6)}`,
        name: 'Empty Company',
        country: 'INDIA',
        currency: 'INR',
        status: 'ACTIVE',
      },
    });
    await prisma.companySubscription.create({
      data: { companyId: companyEmpty.id, planId: enterprisePlan.id, status: 'ACTIVE' },
    });
    adminEmpty = await prisma.user.create({
      data: {
        companyId: companyEmpty.id,
        email: `admin.emp.${Date.now()}@test.com`,
        fullName: 'Admin Empty',
        passwordHash,
        roleId: companyAdminRole.id,
        status: 'ACTIVE',
      },
    });
    tokenEmpty = TokenService.generateAuthTokens(adminEmpty.id, companyEmpty.id, Roles.COMPANY_ADMIN).tokens.accessToken;

    // 4. Super Admin user (global platform owner)
    superAdminUser = await prisma.user.create({
      data: {
        companyId: companyIndia.id,
        email: `superadmin.${Date.now()}@test.com`,
        fullName: 'Platform Super Admin',
        passwordHash,
        roleId: superAdminRole.id,
        status: 'ACTIVE',
      },
    });
    tokenSuperAdmin = TokenService.generateAuthTokens(superAdminUser.id, companyIndia.id, Roles.SUPER_ADMIN).tokens.accessToken;

    // 5. Restricted user without invoices.read or payments.read permissions
    const restrictedRole = await prisma.role.create({
      data: {
        name: `RESTRICTED_${Date.now()}`,
        description: 'Restricted role with only users.read',
      },
    });
    const usersReadPerm = await prisma.permission.findUniqueOrThrow({ where: { name: 'users.read' } });
    await prisma.rolePermission.create({
      data: { roleId: restrictedRole.id, permissionId: usersReadPerm.id },
    });

    const restrictedUser = await prisma.user.create({
      data: {
        companyId: companyIndia.id,
        email: `restricted.${Date.now()}@test.com`,
        fullName: 'Restricted User',
        passwordHash,
        roleId: restrictedRole.id,
        status: 'ACTIVE',
      },
    });
    tokenEmployee = TokenService.generateAuthTokens(restrictedUser.id, companyIndia.id, restrictedRole.name).tokens.accessToken;
  });

  // =========================================================================
  // 1. Empty Company Baseline
  // =========================================================================
  describe('1. Empty Company Baseline', () => {
    it('Returns HTTP 200 with valid zero totals and 12 zero-value monthly buckets', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenEmpty}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;

      expect(data.currency).toBe('INR');
      expect(data.timezone).toBe('Asia/Kolkata');
      expect(data.asOf).toBeDefined();
      expect(data.reportingPeriod).toBeDefined();
      expect(data.reportingPeriod.year).toBe(new Date().getFullYear());

      // Invoiced sales zero
      expect(data.invoicedSales).toEqual({
        netSales: '0.00',
        tax: '0.00',
        gross: '0.00',
        invoiceCount: 0,
      });

      // Accounts receivable zero
      expect(data.accountsReceivable).toEqual({
        totalOutstanding: '0.00',
        current: '0.00',
        overdue: '0.00',
        invoiceCount: 0,
      });

      // Exactly 12 months with 0.00 values
      expect(data.monthlySales.length).toBe(12);
      for (const m of data.monthlySales) {
        expect(m.netSales).toBe('0.00');
        expect(m.tax).toBe('0.00');
        expect(m.gross).toBe('0.00');
        expect(m.invoiceCount).toBe(0);
        expect(typeof m.monthName).toBe('string');
      }

      // Status distribution zero
      expect(data.invoiceStatusDistribution).toEqual({
        DRAFT: 0,
        FINALIZED: 0,
        PARTIALLY_PAID: 0,
        PAID: 0,
        CANCELLED: 0,
        total: 0,
      });

      expect(data.overdueCount).toBe(0);

      // Accounts payable unavailable
      expect(data.accountsPayable).toEqual({
        available: false,
        amount: null,
      });
    });
  });

  // =========================================================================
  // 2. Comprehensive Financial Calculations & Lifecycle (India GST)
  // =========================================================================
  describe('2. Comprehensive Financial Calculations & Lifecycle (India GST)', () => {
    it('Calculates invoiced sales, AR, overdue, status counts and monthly buckets correctly', async () => {
      const now = new Date();
      const currentYear = now.getFullYear();

      // Invoice 1: FINALIZED, Unpaid, Due in Future (Current AR)
      // Amount: 1 unit @ 10,000 = 10,000 taxable + 18% GST (1,800) = 11,800 gross
      const futureDue = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
      const inv1Res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: new Date(currentYear, 2, 15).toISOString(), // March of current year
          dueDate: futureDue.toISOString(),
          lines: [{ productId: productIndia.id, quantity: 1, unitPrice: 10000 }],
        });
      expect(inv1Res.status).toBe(201);
      const inv1Id = inv1Res.body.data.id;
      await request(app).post(`/api/v1/invoices/${inv1Id}/finalize`).set('Authorization', `Bearer ${tokenIndia}`);

      // Invoice 2: PARTIALLY_PAID, Due in Past (Overdue AR)
      // Amount: 2 units @ 10,000 = 20,000 taxable + 3,600 GST = 23,600 gross. Paid: 10,000. Balance: 13,600
      const pastDue = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000);
      const inv2Res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: new Date(currentYear, 4, 10).toISOString(), // May of current year
          dueDate: pastDue.toISOString(),
          lines: [{ productId: productIndia.id, quantity: 2, unitPrice: 10000 }],
        });
      expect(inv2Res.status).toBe(201);
      const inv2Id = inv2Res.body.data.id;
      await request(app).post(`/api/v1/invoices/${inv2Id}/finalize`).set('Authorization', `Bearer ${tokenIndia}`);
      await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          salesInvoiceId: inv2Id,
          amount: 10000,
          paymentMethod: 'BANK_TRANSFER',
        });

      // Invoice 3: PAID in full
      // Amount: 1 unit @ 10,000 = 10,000 taxable + 1,800 GST = 11,800 gross. Paid: 11,800. Balance: 0
      const inv3Res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: new Date(currentYear, 4, 20).toISOString(), // May of current year
          dueDate: futureDue.toISOString(),
          lines: [{ productId: productIndia.id, quantity: 1, unitPrice: 10000 }],
        });
      const inv3Id = inv3Res.body.data.id;
      await request(app).post(`/api/v1/invoices/${inv3Id}/finalize`).set('Authorization', `Bearer ${tokenIndia}`);
      await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          salesInvoiceId: inv3Id,
          amount: 11800,
          paymentMethod: 'UPI',
        });

      // Invoice 4: DRAFT (Must be excluded from sales and AR, counted only in status distribution)
      const inv4Res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: new Date(currentYear, 6, 1).toISOString(),
          dueDate: futureDue.toISOString(),
          lines: [{ productId: productIndia.id, quantity: 5, unitPrice: 10000 }],
        });
      expect(inv4Res.status).toBe(201);

      // Invoice 5: CANCELLED (Must be excluded from sales and AR, counted only in status distribution)
      const inv5Res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenIndia}`)
        .send({
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: new Date(currentYear, 7, 1).toISOString(),
          dueDate: futureDue.toISOString(),
          lines: [{ productId: productIndia.id, quantity: 1, unitPrice: 10000 }],
        });
      const inv5Id = inv5Res.body.data.id;
      await request(app).post(`/api/v1/invoices/${inv5Id}/cancel`).set('Authorization', `Bearer ${tokenIndia}`);

      // Now query financial summary
      const summaryRes = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenIndia}`);

      expect(summaryRes.status).toBe(200);
      const summary = summaryRes.body.data;

      // Invoiced Sales check:
      // Eligible invoices: Inv 1 (10,000), Inv 2 (20,000), Inv 3 (10,000)
      // Total taxable (net): 40,000.00
      // Total tax: 1,800 + 3,600 + 1,800 = 7,200.00
      // Total gross: 11,800 + 23,600 + 11,800 = 47,200.00
      // Count: 3
      expect(summary.invoicedSales.netSales).toBe('40000.00');
      expect(summary.invoicedSales.tax).toBe('7200.00');
      expect(summary.invoicedSales.gross).toBe('47200.00');
      expect(summary.invoicedSales.invoiceCount).toBe(3);

      // Accounts Receivable check:
      // Inv 1 balance: 11,800 (current, not overdue)
      // Inv 2 balance: 13,600 (overdue)
      // Inv 3 balance: 0.00
      // Total AR = 11,800 + 13,600 = 25,400.00
      // Current = 11,800.00
      // Overdue = 13,600.00
      // AR count = 2
      // Overdue count = 1
      expect(summary.accountsReceivable.totalOutstanding).toBe('25400.00');
      expect(summary.accountsReceivable.current).toBe('11800.00');
      expect(summary.accountsReceivable.overdue).toBe('13600.00');
      expect(summary.accountsReceivable.invoiceCount).toBe(2);
      expect(summary.overdueCount).toBe(1);

      // Status distribution check:
      // DRAFT: 1 (Inv 4)
      // FINALIZED: 1 (Inv 1)
      // PARTIALLY_PAID: 1 (Inv 2)
      // PAID: 1 (Inv 3)
      // CANCELLED: 1 (Inv 5)
      // Total: 5
      expect(summary.invoiceStatusDistribution).toEqual({
        DRAFT: 1,
        FINALIZED: 1,
        PARTIALLY_PAID: 1,
        PAID: 1,
        CANCELLED: 1,
        total: 5,
      });

      // Monthly sales check:
      // Month 3 (March): Inv 1 -> net: 10000.00, tax: 1800.00, gross: 11800.00, count: 1
      const march = summary.monthlySales.find((m: any) => m.month === 3);
      expect(march.netSales).toBe('10000.00');
      expect(march.tax).toBe('1800.00');
      expect(march.gross).toBe('11800.00');
      expect(march.invoiceCount).toBe(1);

      // Month 5 (May): Inv 2 + Inv 3 -> net: 30000.00, tax: 5400.00, gross: 35400.00, count: 2
      const may = summary.monthlySales.find((m: any) => m.month === 5);
      expect(may.netSales).toBe('30000.00');
      expect(may.tax).toBe('5400.00');
      expect(may.gross).toBe('35400.00');
      expect(may.invoiceCount).toBe(2);

      // Other months should be 0.00
      const jan = summary.monthlySales.find((m: any) => m.month === 1);
      expect(jan.netSales).toBe('0.00');
      expect(jan.invoiceCount).toBe(0);
    });
  });

  // =========================================================================
  // 3. UAE VAT & Timezone Handling
  // =========================================================================
  describe('3. UAE VAT & Timezone Handling', () => {
    it('Accurately calculates summary for UAE company in Asia/Dubai with 5% VAT', async () => {
      const now = new Date();
      const futureDue = new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000);

      // Create UAE invoice: 2 units @ 1000 = 2000 taxable + 5% VAT (100) = 2100 gross
      const invRes = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${tokenUae}`)
        .send({
          customerId: customerUae.id,
          warehouseId: warehouseUae.id,
          dueDate: futureDue.toISOString(),
          currency: 'AED',
          lines: [{ productId: productUae.id, quantity: 2, unitPrice: 1000 }],
        });

      expect(invRes.status).toBe(201);
      const invId = invRes.body.data.id;
      await request(app).post(`/api/v1/invoices/${invId}/finalize`).set('Authorization', `Bearer ${tokenUae}`);

      const summaryRes = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenUae}`);

      expect(summaryRes.status).toBe(200);
      const data = summaryRes.body.data;

      expect(data.currency).toBe('AED');
      expect(data.timezone).toBe('Asia/Dubai');
      expect(data.invoicedSales.netSales).toBe('2000.00');
      expect(data.invoicedSales.tax).toBe('100.00');
      expect(data.invoicedSales.gross).toBe('2100.00');
      expect(data.accountsReceivable.totalOutstanding).toBe('2100.00');
      expect(data.accountsReceivable.current).toBe('2100.00');
      expect(data.accountsReceivable.overdue).toBe('0.00');
    });
  });

  // =========================================================================
  // 4. Backdated & Prior-Year Invoices Boundary Handling
  // =========================================================================
  describe('4. Backdated & Multi-Year Invoices Boundary Handling', () => {
    it('Accounts receivable includes outstanding invoices from prior year, while invoiced sales excludes prior year', async () => {
      const now = new Date();
      const priorYearDate = new Date(now.getFullYear() - 1, 5, 15); // June of last year
      const priorYearDueDate = new Date(now.getFullYear() - 1, 6, 15);

      // Create prior-year finalized invoice directly in DB for Company India
      const priorInvoice = await prisma.salesInvoice.create({
        data: {
          companyId: companyIndia.id,
          invoiceNumber: `INV-PRIOR-${Date.now()}`,
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: priorYearDate,
          dueDate: priorYearDueDate,
          status: 'FINALIZED',
          currency: 'INR',
          taxableAmount: new Decimal(5000),
          totalTax: new Decimal(900),
          totalAmount: new Decimal(5900),
          paidAmount: new Decimal(0),
          balanceAmount: new Decimal(5900),
          createdByUserId: adminIndia.id,
        },
      });

      const summaryRes = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenIndia}`);

      expect(summaryRes.status).toBe(200);
      const data = summaryRes.body.data;

      // Prior year invoice must NOT increase current reporting year invoiced sales:
      // It remains at 40000.00 net sales
      expect(data.invoicedSales.netSales).toBe('40000.00');
      expect(data.invoicedSales.invoiceCount).toBe(3);

      // BUT Accounts Receivable MUST include prior year outstanding balance:
      // Previous totalOutstanding was 25400.00 -> now 25400.00 + 5900.00 = 31300.00
      // And since dueDate was last year, it adds to overdue:
      // Previous overdue was 13600.00 -> now 13600.00 + 5900.00 = 19500.00
      expect(data.accountsReceivable.totalOutstanding).toBe('31300.00');
      expect(data.accountsReceivable.overdue).toBe('19500.00');
      expect(data.accountsReceivable.invoiceCount).toBe(3);
    });
  });

  // =========================================================================
  // 5. Financial Integrity Verification (Sanitized Error on Corrupt Record)
  // =========================================================================
  describe('5. Financial Integrity Verification', () => {
    it('Returns sanitized financial integrity error when stored balance is corrupted', async () => {
      // Intentionally corrupt an invoice balance to test integrity check
      const corruptInvoice = await prisma.salesInvoice.create({
        data: {
          companyId: companyIndia.id,
          invoiceNumber: `INV-CORRUPT-${Date.now()}`,
          customerId: customerIndia.id,
          warehouseId: warehouseIndia.id,
          invoiceDate: new Date(),
          dueDate: new Date(),
          status: 'FINALIZED',
          currency: 'INR',
          taxableAmount: new Decimal(1000),
          totalTax: new Decimal(180),
          totalAmount: new Decimal(1180),
          paidAmount: new Decimal(0),
          balanceAmount: new Decimal(500), // Corrupted! total - paid is 1180, but balance says 500
          createdByUserId: adminIndia.id,
        },
      });

      const summaryRes = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenIndia}`);

      expect(summaryRes.status).toBe(500);
      expect(summaryRes.body.success).toBe(false);
      expect(summaryRes.body.error.code).toBe('FINANCIAL_INTEGRITY_ERROR');

      // Cleanup corrupted invoice so following tests proceed cleanly
      await prisma.salesInvoice.delete({ where: { id: corruptInvoice.id } });
    });
  });

  // =========================================================================
  // 6. Security, Permissions, Entitlements & Restrictions
  // =========================================================================
  describe('6. Security & Restriction Enforcement', () => {
    it('Rejects Super Admin token with HTTP 403 (explicit tenant account restriction)', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenSuperAdmin}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('TENANT_ACCOUNT_REQUIRED');
    });

    it('Rejects unauthenticated requests with HTTP 401', async () => {
      const res = await request(app).get('/api/v1/dashboard/financial-summary');
      expect(res.status).toBe(401);
    });

    it('Rejects user lacking invoices.read or payments.read permission with HTTP 403', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenEmployee}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_PERMISSION');
    });

    it('Rejects request with HTTP 403 when invoices module is disabled for company', async () => {
      const invoiceModule = await prisma.module.findUniqueOrThrow({ where: { code: 'invoices' } });
      await prisma.companyModuleOverride.create({
        data: {
          companyId: companyEmpty.id,
          moduleId: invoiceModule.id,
          enabled: false,
          reason: 'Testing module entitlement restriction',
        },
      });

      const res = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenEmpty}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('MODULE_DISABLED');

      // Cleanup override
      await prisma.companyModuleOverride.delete({
        where: {
          companyId_moduleId: {
            companyId: companyEmpty.id,
            moduleId: invoiceModule.id,
          },
        },
      });
    });

    it('Rejects request if query parameters are supplied', async () => {
      const res = await request(app)
        .get('/api/v1/dashboard/financial-summary?year=2026')
        .set('Authorization', `Bearer ${tokenIndia}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PARAMETERS');
    });

    it('Enforces tenant isolation: Company A summary never contains Company B financial data', async () => {
      const resIndia = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenIndia}`);

      const resUae = await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenUae}`);

      expect(resIndia.status).toBe(200);
      expect(resUae.status).toBe(200);

      expect(resIndia.body.data.currency).toBe('INR');
      expect(resUae.body.data.currency).toBe('AED');

      // UAE net sales was 2000.00, India net sales was 40000.00
      expect(resIndia.body.data.invoicedSales.netSales).toBe('40000.00');
      expect(resUae.body.data.invoicedSales.netSales).toBe('2000.00');
    });

    it('Guarantees zero database mutations on GET /financial-summary requests', async () => {
      const invoicesBefore = await prisma.salesInvoice.findMany({ where: { companyId: companyIndia.id } });
      const paymentsBefore = await prisma.customerPayment.findMany({ where: { companyId: companyIndia.id } });

      await request(app)
        .get('/api/v1/dashboard/financial-summary')
        .set('Authorization', `Bearer ${tokenIndia}`);

      const invoicesAfter = await prisma.salesInvoice.findMany({ where: { companyId: companyIndia.id } });
      const paymentsAfter = await prisma.customerPayment.findMany({ where: { companyId: companyIndia.id } });

      expect(invoicesAfter.length).toBe(invoicesBefore.length);
      expect(paymentsAfter.length).toBe(paymentsBefore.length);

      for (let i = 0; i < invoicesBefore.length; i++) {
        expect(invoicesAfter[i].updatedAt.getTime()).toBe(invoicesBefore[i].updatedAt.getTime());
        expect(invoicesAfter[i].paidAmount.toString()).toBe(invoicesBefore[i].paidAmount.toString());
        expect(invoicesAfter[i].balanceAmount.toString()).toBe(invoicesBefore[i].balanceAmount.toString());
      }
    });
  });
});

