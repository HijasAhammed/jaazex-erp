import { prisma } from '../config/database';
import { TaxEngine, TaxContextInput, TaxLineInput, TaxCalculationResult } from './tax.engine';
import { AppError } from '../utils/app-error';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';
import { Decimal } from '@prisma/client/runtime/library';
import { resolveProductTax } from '../utils/product-tax-policy';
import { indianGstStateCode } from '../utils/indian-gst-state';

export class TaxService {
  /**
   * Get or initialize Company Tax Configuration
   */
  static async getTaxConfig(companyId: string) {
    let config = await prisma.companyTaxConfig.findUnique({
      where: { companyId },
    });

    if (!config) {
      const company = await prisma.company.findUnique({ where: { id: companyId } });
      if (!company) throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');

      const isIndia = company.country === 'INDIA';
      config = await prisma.companyTaxConfig.create({
        data: {
          companyId,
          taxRegime: isIndia ? 'GST' : 'VAT',
          state: isIndia ? company.state || null : null,
          gstin: isIndia ? company.gstin || null : null,
          trn: !isIndia ? company.trn || null : null,
          taxRegistrationType: 'REGULAR',
          taxRegistrationStatus: isIndia && !company.gstin ? 'INACTIVE' : 'ACTIVE',
          taxInclusivePricing: false,
          defaultTaxCategory: isIndia ? 'GST_STANDARD' : 'VAT_STANDARD',
          isRegistered: !isIndia || Boolean(company.gstin),
        },
      });
    }

    return config;
  }

  /**
   * Update Company Tax Configuration
   */
  static async updateTaxConfig(
    companyId: string,
    userId: string,
    data: {
      taxRegime?: string;
      state?: string | null;
      gstin?: string | null;
      trn?: string | null;
      taxRegistrationType?: string | null;
      taxRegistrationStatus?: string;
      taxInclusivePricing?: boolean;
      defaultTaxCategory?: string | null;
      isRegistered?: boolean;
    }
  ) {
    if (data.gstin && !TaxEngine.validateGSTIN(data.gstin)) {
      throw AppError.badRequest('Invalid GSTIN format. Expected 15 characters (e.g. 32ABCDE1234F1Z5)', 'INVALID_GSTIN');
    }

    if (data.trn && !TaxEngine.validateTRN(data.trn)) {
      throw AppError.badRequest('Invalid TRN format. Expected 15 numeric digits (e.g. 100123456789003)', 'INVALID_TRN');
    }

    const config = await prisma.companyTaxConfig.upsert({
      where: { companyId },
      update: {
        ...(data.taxRegime && { taxRegime: data.taxRegime }),
        ...(data.state !== undefined && { state: data.state }),
        ...(data.gstin !== undefined && { gstin: data.gstin }),
        ...(data.trn !== undefined && { trn: data.trn }),
        ...(data.taxRegistrationType !== undefined && { taxRegistrationType: data.taxRegistrationType }),
        ...(data.taxRegistrationStatus && { taxRegistrationStatus: data.taxRegistrationStatus }),
        ...(data.taxInclusivePricing !== undefined && { taxInclusivePricing: data.taxInclusivePricing }),
        ...(data.defaultTaxCategory !== undefined && { defaultTaxCategory: data.defaultTaxCategory }),
        ...(data.isRegistered !== undefined && { isRegistered: data.isRegistered }),
      },
      create: {
        companyId,
        taxRegime: data.taxRegime || 'GST',
        state: data.state || null,
        gstin: data.gstin || null,
        trn: data.trn || null,
        taxRegistrationType: data.taxRegistrationType || 'REGULAR',
        taxRegistrationStatus: data.taxRegistrationStatus || 'ACTIVE',
        taxInclusivePricing: data.taxInclusivePricing || false,
        defaultTaxCategory: data.defaultTaxCategory || 'GST_STANDARD',
        isRegistered: data.isRegistered !== undefined ? data.isRegistered : true,
      },
    });

    // Also update company fields if provided
    await prisma.company.update({
      where: { id: companyId },
      data: {
        ...(data.state !== undefined && { state: data.state }),
        ...(data.gstin !== undefined && { gstin: data.gstin }),
        ...(data.trn !== undefined && { trn: data.trn }),
        ...(data.taxRegistrationType !== undefined && { taxRegistrationType: data.taxRegistrationType }),
      },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.TAX_CONFIG_UPDATED,
      details: { action: 'UPDATE_TAX_CONFIG', taxRegime: config.taxRegime, gstin: config.gstin, trn: config.trn },
    });

    return config;
  }

  /**
   * List or seed Tax Categories for tenant
   */
  static async listTaxCategories(companyId: string) {
    let categories = await prisma.taxCategory.findMany({
      where: { companyId, isActive: true },
      orderBy: { code: 'asc' },
    });

    if (categories.length === 0) {
      const company = await prisma.company.findUnique({ where: { id: companyId } });
      const isIndia = company?.country === 'INDIA';

      const initialCategories = isIndia
        ? [
            { code: 'GST_STANDARD', name: 'GST Standard (18%)', taxRegime: 'GST', rate: 18.0, isSystem: true },
            { code: 'GST_REDUCED_12', name: 'GST Reduced (12%)', taxRegime: 'GST', rate: 12.0, isSystem: true },
            { code: 'GST_REDUCED_5', name: 'GST Essential (5%)', taxRegime: 'GST', rate: 5.0, isSystem: true },
            { code: 'GST_HIGH_28', name: 'GST Luxury (28%)', taxRegime: 'GST', rate: 28.0, isSystem: true },
            { code: 'GST_ZERO_RATED', name: 'GST Zero Rated (0%)', taxRegime: 'GST', rate: 0.0, isSystem: true },
            { code: 'GST_EXEMPT', name: 'GST Exempt (0%)', taxRegime: 'GST', rate: 0.0, isSystem: true },
          ]
        : [
            { code: 'VAT_STANDARD', name: 'VAT Standard (5%)', taxRegime: 'VAT', rate: 5.0, isSystem: true },
            { code: 'VAT_ZERO_RATED', name: 'VAT Zero Rated (0%)', taxRegime: 'VAT', rate: 0.0, isSystem: true },
            { code: 'VAT_EXEMPT', name: 'VAT Exempt (0%)', taxRegime: 'VAT', rate: 0.0, isSystem: true },
          ];

      for (const cat of initialCategories) {
        await prisma.taxCategory.upsert({
          where: { companyId_code: { companyId, code: cat.code } },
          update: {},
          create: {
            companyId,
            code: cat.code,
            name: cat.name,
            taxRegime: cat.taxRegime,
            rate: new Decimal(cat.rate),
            isSystem: cat.isSystem,
            isActive: true,
          },
        });
      }

      categories = await prisma.taxCategory.findMany({
        where: { companyId, isActive: true },
        orderBy: { code: 'asc' },
      });
    }

    return categories;
  }

  /**
   * Create custom Tax Category
   */
  static async createTaxCategory(
    companyId: string,
    userId: string,
    data: {
      code: string;
      name: string;
      taxRegime: string;
      rate: number;
      description?: string | null;
    }
  ) {
    const existing = await prisma.taxCategory.findUnique({
      where: { companyId_code: { companyId, code: data.code.toUpperCase() } },
    });

    if (existing) {
      throw AppError.conflict(`Tax category with code '${data.code}' already exists`, 'CATEGORY_EXISTS');
    }

    const category = await prisma.taxCategory.create({
      data: {
        companyId,
        code: data.code.toUpperCase(),
        name: data.name,
        taxRegime: data.taxRegime.toUpperCase(),
        rate: new Decimal(data.rate),
        description: data.description || null,
        isSystem: false,
        isActive: true,
      },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.TAX_CATEGORY_CREATED,
      details: { categoryCode: category.code, rate: data.rate },
    });

    return category;
  }

  /**
   * Perform server-side tax calculation for API or invoice pre-calculation
   */
  static async calculateTax(
    companyId: string,
    input: {
      customerId: string;
      pricingMode?: 'TAX_EXCLUSIVE' | 'TAX_INCLUSIVE';
      lines: Array<{
        productId: string;
        quantity: number;
        unitPrice: number;
        discountAmount?: number;
      }>;
    }
  ): Promise<TaxCalculationResult> {
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');

    const taxConfig = await this.getTaxConfig(companyId);

    const customer = await prisma.customer.findFirst({
      where: { id: input.customerId, companyId, isActive: true },
    });

    if (!customer) {
      throw AppError.notFound('Customer not found', 'CUSTOMER_NOT_FOUND');
    }

    const productIds = [...new Set(input.lines.map((l) => l.productId))];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, companyId },
    });

    const productMap = new Map(products.map((p) => [p.id, p]));

    const context: TaxContextInput = {
      sellerCountry: company.country,
      gstRegistered: company.country === 'INDIA'
        ? Boolean(taxConfig.isRegistered && taxConfig.taxRegistrationStatus === 'ACTIVE' && (taxConfig.gstin || company.gstin))
        : undefined,
      sellerState: company.state || taxConfig.state || null,
      sellerGstin: company.country === 'INDIA' && taxConfig.isRegistered && taxConfig.taxRegistrationStatus === 'ACTIVE'
        ? taxConfig.gstin || company.gstin || null : null,
      sellerTrn: taxConfig.trn || company.trn || null,
      customerCountry: customer.country || 'INDIA',
      customerState: customer.state || null,
      customerGstin: customer.gstin || customer.taxRegistrationNumber || null,
      customerTrn: customer.trn || customer.taxRegistrationNumber || null,
      pricingMode: input.pricingMode || (taxConfig.taxInclusivePricing ? 'TAX_INCLUSIVE' : 'TAX_EXCLUSIVE'),
    };

    const taxLines: TaxLineInput[] = input.lines.map((line) => {
      const prod = productMap.get(line.productId);
      if (!prod) throw AppError.badRequest('Invoice product is unavailable.', 'PRODUCT_NOT_FOUND');
      const tax = resolveProductTax(company.country, prod.taxCategory, prod.defaultTaxRate);
      return {
        productId: line.productId,
        hsnSac: prod?.hsnSac || null,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discountAmount: line.discountAmount || 0,
        taxCategory: tax.category,
        taxRate: tax.rate,
      };
    });

    return TaxEngine.calculate(context, taxLines);
  }
}

