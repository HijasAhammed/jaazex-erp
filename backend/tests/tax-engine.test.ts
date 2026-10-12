import { createTestPassword } from './helpers/fixtures';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/database';
import { SeedService } from '../src/services/seed.service';
import { TaxEngine } from '../src/services/tax.engine';
import { Decimal } from '@prisma/client/runtime/library';
import { ActivationCodeService } from '../src/services/activation-code.service';
const fixturePassword = createTestPassword();

describe('Phase 4C: India GST + UAE VAT + Tax Engine Suite', () => {
  let adminToken: string;
  let companyId: string;
  let customerIdIndiaLocal: string;
  let customerIdIndiaInter: string;
  let customerIdUAE: string;
  let productId1: string;
  let productId2: string;

  beforeAll(async () => {
    await SeedService.seedAll();



  // Generate activation code for registration
  const activation = await ActivationCodeService.createCode({});

  // Register test company (India) with activation code
  const regRes = await request(app).post('/api/v1/auth/register').send({
    companyName: 'Tax Test Enterprise India',
    country: 'INDIA',
    email: `taxadmin+${Date.now()}@indiatest.com`,
    password: fixturePassword,
    fullName: 'Tax Admin',
    activationCode: activation.code,
  });

    expect(regRes.status).toBe(201);
    adminToken = regRes.body.data.tokens.accessToken;
    companyId = regRes.body.data.company.id;

    // Configure India company tax details (Kerala state)
    await prisma.companyTaxConfig.upsert({
      where: { companyId },
      update: { state: 'Kerala', gstin: '32ABCDE1234F1Z5' },
      create: { companyId, taxRegime: 'GST', state: 'Kerala', gstin: '32ABCDE1234F1Z5' },
    });

    // Create Customers: Local Kerala, Inter-state Tamil Nadu, International UAE
    const cusLocal = await prisma.customer.create({
      data: {
        companyId,
        customerCode: 'CUS-LOCAL-001',
        name: 'Kerala Local Trade Ltd',
        country: 'INDIA',
        state: 'Kerala',
        gstin: '32XYZDE5678F1Z9',
      },
    });
    customerIdIndiaLocal = cusLocal.id;

    const cusInter = await prisma.customer.create({
      data: {
        companyId,
        customerCode: 'CUS-INTER-001',
        name: 'Chennai Trading Co',
        country: 'INDIA',
        state: 'Tamil Nadu',
        gstin: '33ABCDE1234F1Z5',
      },
    });
    customerIdIndiaInter = cusInter.id;

    const cusUAE = await prisma.customer.create({
      data: {
        companyId,
        customerCode: 'CUS-UAE-001',
        name: 'Dubai Global Exports FZE',
        country: 'UAE',
        state: 'Dubai',
        trn: '100123456789003',
      },
    });
    customerIdUAE = cusUAE.id;

    // Create Category & Unit for product
    const cat = await prisma.productCategory.create({
      data: { companyId, code: 'TAX-CAT', name: 'Taxed Goods' },
    });
    const unit = await prisma.unitOfMeasure.create({
      data: { companyId, code: 'PCS', name: 'Pieces', symbol: 'pcs' },
    });

    // Create Products
    const prod1 = await prisma.product.create({
      data: {
        companyId,
        sku: 'SKU-TAX-18',
        name: 'Standard 18% Tax Product',
        categoryId: cat.id,
        unitId: unit.id,
        sellingPrice: new Decimal(1000),
        hsnSac: '84713010',
        taxCategory: 'GST_STANDARD',
        defaultTaxRate: new Decimal(18),
      },
    });
    productId1 = prod1.id;

    const prod2 = await prisma.product.create({
      data: {
        companyId,
        sku: 'SKU-TAX-5',
        name: 'Essential 5% Tax Product',
        categoryId: cat.id,
        unitId: unit.id,
        sellingPrice: new Decimal(500),
        hsnSac: '10011010',
        taxCategory: 'GST_REDUCED_5',
        defaultTaxRate: new Decimal(5),
      },
    });
    productId2 = prod2.id;
  });

  // =============================================
  // 1. Structural Format Validations (GSTIN & TRN)
  // =============================================
  describe('1. GSTIN & TRN Validation Engine', () => {
    it('Validates structural format of Indian GSTIN', () => {
      expect(TaxEngine.validateGSTIN('32ABCDE1234F1Z5')).toBe(true);
      expect(TaxEngine.validateGSTIN('invalid-gstin')).toBe(false);
      expect(TaxEngine.validateGSTIN('')).toBe(false);
    });

    it('Validates structural format of UAE TRN', () => {
      expect(TaxEngine.validateTRN('100123456789003')).toBe(true);
      expect(TaxEngine.validateTRN('12345')).toBe(false);
      expect(TaxEngine.validateTRN('ABC123456789003')).toBe(false);
    });
  });

  // =============================================
  // 2. Tax Determination Engine Rules
  // =============================================
  describe('2. Tax Determination Rules', () => {
    it('Classifies Intra-state Indian transaction as CGST + SGST', () => {
      const res = TaxEngine.determineTaxTreatment({
        sellerCountry: 'INDIA',
        sellerState: 'Kerala',
        customerCountry: 'INDIA',
        customerState: 'Kerala',
      });
      expect(res.regime).toBe('GST');
      expect(res.treatment).toBe('INTRA_STATE');
    });

    it('Classifies Inter-state Indian transaction as IGST', () => {
      const res = TaxEngine.determineTaxTreatment({
        sellerCountry: 'INDIA',
        sellerState: 'Kerala',
        customerCountry: 'INDIA',
        customerState: 'Tamil Nadu',
      });
      expect(res.regime).toBe('GST');
      expect(res.treatment).toBe('INTER_STATE');
    });

    it('Classifies India -> UAE sale as EXPORT (Not UAE VAT)', () => {
      const res = TaxEngine.determineTaxTreatment({
        sellerCountry: 'INDIA',
        sellerState: 'Kerala',
        customerCountry: 'UAE',
      });
      expect(res.regime).toBe('GST');
      expect(res.treatment).toBe('EXPORT');
    });

    it('Classifies Domestic UAE sale as STANDARD_VAT', () => {
      const res = TaxEngine.determineTaxTreatment({
        sellerCountry: 'UAE',
        customerCountry: 'UAE',
      });
      expect(res.regime).toBe('VAT');
      expect(res.treatment).toBe('STANDARD_VAT');
    });
  });

  // =============================================
  // 3. Tax Engine Calculations & Rounding
  // =============================================
  describe('3. Tax Engine Calculations', () => {
    it('Calculates CGST (9%) + SGST (9%) for Intra-State Tax-Exclusive Sale', () => {
      const res = TaxEngine.calculate(
        {
          sellerCountry: 'INDIA',
          sellerState: 'Kerala',
          customerCountry: 'INDIA',
          customerState: 'Kerala',
          pricingMode: 'TAX_EXCLUSIVE',
        },
        [
          { quantity: 2, unitPrice: 1000, discountAmount: 0, taxRate: 18, taxCategory: 'GST_STANDARD' },
        ]
      );

      expect(res.taxRegime).toBe('GST');
      expect(res.taxTreatment).toBe('INTRA_STATE');
      expect(res.taxableAmount.toString()).toBe('2000');
      expect(res.cgstTotal.toString()).toBe('180');
      expect(res.sgstTotal.toString()).toBe('180');
      expect(res.igstTotal.toString()).toBe('0');
      expect(res.totalTax.toString()).toBe('360');
      expect(res.totalAmount.toString()).toBe('2360');
    });

    it('Calculates IGST (18%) for Inter-State Tax-Exclusive Sale', () => {
      const res = TaxEngine.calculate(
        {
          sellerCountry: 'INDIA',
          sellerState: 'Kerala',
          customerCountry: 'INDIA',
          customerState: 'Tamil Nadu',
          pricingMode: 'TAX_EXCLUSIVE',
        },
        [
          { quantity: 1, unitPrice: 1000, discountAmount: 0, taxRate: 18, taxCategory: 'GST_STANDARD' },
        ]
      );

      expect(res.taxTreatment).toBe('INTER_STATE');
      expect(res.cgstTotal.toString()).toBe('0');
      expect(res.sgstTotal.toString()).toBe('0');
      expect(res.igstTotal.toString()).toBe('180');
      expect(res.totalAmount.toString()).toBe('1180');
    });

    it('Calculates Tax-Inclusive pricing correctly (e.g. ₹1180 Gross = ₹1000 Taxable + ₹180 Tax)', () => {
      const res = TaxEngine.calculate(
        {
          sellerCountry: 'INDIA',
          sellerState: 'Kerala',
          customerCountry: 'INDIA',
          customerState: 'Kerala',
          pricingMode: 'TAX_INCLUSIVE',
        },
        [
          { quantity: 1, unitPrice: 1180, discountAmount: 0, taxRate: 18, taxCategory: 'GST_STANDARD' },
        ]
      );

      expect(res.taxableAmount.toString()).toBe('1000');
      expect(res.cgstTotal.toString()).toBe('90');
      expect(res.sgstTotal.toString()).toBe('90');
      expect(res.totalTax.toString()).toBe('180');
      expect(res.totalAmount.toString()).toBe('1180');
    });

    it('Calculates UAE VAT (5%) for Domestic UAE Sale', () => {
      const res = TaxEngine.calculate(
        {
          sellerCountry: 'UAE',
          customerCountry: 'UAE',
          pricingMode: 'TAX_EXCLUSIVE',
        },
        [
          { quantity: 10, unitPrice: 100, discountAmount: 0, taxRate: 5, taxCategory: 'VAT_STANDARD' },
        ]
      );

      expect(res.taxRegime).toBe('VAT');
      expect(res.taxTreatment).toBe('STANDARD_VAT');
      expect(res.taxableAmount.toString()).toBe('1000');
      expect(res.vatTotal.toString()).toBe('50');
      expect(res.totalAmount.toString()).toBe('1050');
    });
  });

  // =============================================
  // 4. API Endpoints & Invoice Integration Tests
  // =============================================
  describe('4. API Endpoints & Invoicing Integration', () => {
    it('GET /api/v1/tax/config returns company tax config', async () => {
      const res = await request(app)
        .get('/api/v1/tax/config')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.taxRegime).toBe('GST');
      expect(res.body.data.state).toBe('Kerala');
    });

    it('PATCH /api/v1/tax/config updates tax settings with validation', async () => {
      const res = await request(app)
        .patch('/api/v1/tax/config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ state: 'Kerala', gstin: '32ABCDE1234F1Z5' });

      expect(res.status).toBe(200);
      expect(res.body.data.gstin).toBe('32ABCDE1234F1Z5');
    });

    it('GET /api/v1/tax/categories lists tax categories', async () => {
      const res = await request(app)
        .get('/api/v1/tax/categories')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('POST /api/v1/tax/calculate performs server-side tax calculation', async () => {
      const res = await request(app)
        .post('/api/v1/tax/calculate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customerId: customerIdIndiaLocal,
          lines: [{ productId: productId1, quantity: 2, unitPrice: 1000 }],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.taxTreatment).toBe('INTRA_STATE');
      expect(Number(res.body.data.totalTax)).toBe(360);
      expect(Number(res.body.data.totalAmount)).toBe(2360);
    });

    it('POST /api/v1/invoices creates tax-aware sales invoice with populated tax breakdown', async () => {
      const res = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customerId: customerIdIndiaLocal,
          dueDate: new Date(Date.now() + 864000000),
          lines: [
            { productId: productId1, quantity: 2, unitPrice: 1000 },
            { productId: productId2, quantity: 1, unitPrice: 500 },
          ],
        });

      expect(res.status).toBe(201);
      const inv = res.body.data;
      expect(inv.taxRegime).toBe('GST');
      expect(inv.taxTreatment).toBe('INTRA_STATE');
      expect(Number(inv.subtotal)).toBe(2500);
      // Line 1: 2000 * 18% = 360 tax (180 CGST + 180 SGST)
      // Line 2: 500 * 5% = 25 tax (12.5 CGST + 12.5 SGST)
      // Total Tax: 385 (CGST: 192.5, SGST: 192.5)
      expect(Number(inv.totalTax)).toBe(385);
      expect(Number(inv.totalAmount)).toBe(2885);
      expect(inv.lines[0].cgstAmount).toBe(180);
      expect(inv.lines[0].sgstAmount).toBe(180);
    });
  });
});

