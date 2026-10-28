import { prisma } from '../config/database';
import { TaxEngine, TaxContextInput, TaxLineInput, TaxCalculationResult } from './tax.engine';
import { AppError } from '../utils/app-error';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';
import { Decimal } from '@prisma/client/runtime/library';
import { resolveProductTax } from '../utils/product-tax-policy';
import { indianGstStateCode } from '../utils/indian-gst-state';
import { gstReviewAdvice, indianFinancialYear } from '../utils/gst-review';

export class TaxService {
  /**
   * Read-only, company-scoped fiscal-year sales signal.
   * This is NOT statutory PAN-wide aggregate turnover and is not a tax filing.
   */
  static async getGstReview(companyId: string) {
    const company = await prisma.company.findUnique({
      where: { id: companyId }, select: { country: true, gstin: true },
    });
    if (!company) throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');

    const period = indianFinancialYear(new Date());
    if (company.country !== 'INDIA') {
      return gstReviewAdvice({
        country: company.country, registered: false, recordedNetSales: 0,
        fiscalYearStart: period.fiscalYearStart, fiscalYearEnd: period.fiscalYearEnd,
      });
    }

    const config = await prisma.companyTaxConfig.findUnique({
      where: { companyId }, select: { gstin: true, isRegistered: true, taxRegistrationStatus: true },
    });
    const registered = config
      ? Boolean(config.isRegistered && config.taxRegistrationStatus === 'ACTIVE' && (config.gstin || company.gstin))
      : Boolean(company.gstin);
    const sum = await prisma.salesInvoice.aggregate({
      where: {
        companyId,
        status: { in: ['FINALIZED', 'PARTIALLY_PAID', 'PAID'] },
        invoiceDate: { gte: period.startAt, lt: period.endExclusive },
      },
      _sum: { totalAmount: true, totalTax: true },
    });
    const netSales = (sum._sum.totalAmount || new Decimal(0))
      .minus(sum._sum.totalTax || new Decimal(0));
    return gstReviewAdvice({
      country: company.country, registered, recordedNetSales: netSales,
      fiscalYearStart: period.fiscalYearStart, fiscalYearEnd: period.fiscalYearEnd,
    });
  }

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
          taxRegistrationType: isIndia && !company.gstin ? 'UNREGISTERED' : 'REGULAR',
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
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    const previous = await this.getTaxConfig(companyId);

    if (data.taxRegime && data.taxRegime !== (company.country === 'INDIA' ? 'GST' : 'VAT')) {
      throw AppError.badRequest('Tax regime cannot be changed across jurisdictions.', 'TAX_JURISDICTION_MISMATCH');
    }
    const finalState = data.state !== undefined ? data.state : previous.state || company.state;
    const finalGstin = data.gstin !== undefined
      ? data.gstin?.trim().toUpperCase() || null : previous.gstin || company.gstin;
    const finalActive = data.isRegistered !== undefined
      ? data.isRegistered : Boolean(previous.isRegistered && finalGstin);
    // Turning GST registration off must also disable the billing-active status.
    // Turning it back on with a GSTIN should default to ACTIVE unless the
    // caller explicitly requests PENDING or INACTIVE.
    const finalStatus = company.country === 'INDIA'
      ? !finalActive ? 'INACTIVE'
        : data.taxRegistrationStatus || (data.isRegistered === true && !previous.isRegistered ? 'ACTIVE' : previous.taxRegistrationStatus)
      : data.taxRegistrationStatus || previous.taxRegistrationStatus;

    if (company.country === 'INDIA') {
      const stateCode = indianGstStateCode(finalState, 'company');
      if (finalGstin && !TaxEngine.validateGSTIN(finalGstin)) {
        throw AppError.badRequest('Invalid GSTIN format.', 'INVALID_GSTIN');
      }
      if (finalGstin && finalGstin.slice(0, 2) !== stateCode) {
        throw AppError.badRequest('GSTIN state code must match the company state.', 'GSTIN_STATE_MISMATCH');
      }
      if (finalActive && !finalGstin) {
        throw AppError.badRequest('Enter a GSTIN before enabling GST billing.', 'GSTIN_REQUIRED');
      }
      if (finalActive && (data.taxRegistrationType || previous.taxRegistrationType) === 'COMPOSITION') {
        throw AppError.badRequest('Composition-scheme invoices are not supported yet.', 'GST_COMPOSITION_UNSUPPORTED');
      }
    }

    if (data.gstin && !TaxEngine.validateGSTIN(data.gstin)) {
      throw AppError.badRequest('Invalid GSTIN format. Expected 15 characters (e.g. 32ABCDE1234F1Z5)', 'INVALID_GSTIN');
    }

    if (data.trn && !TaxEngine.validateTRN(data.trn)) {
      throw AppError.badRequest('Invalid TRN format. Expected 15 numeric digits (e.g. 100123456789003)', 'INVALID_TRN');
    }

    // Update both sources of company identity together. Never leave a changed
    // registration state or GSTIN in only one table after a partial failure.
    const config = await prisma.$transaction(async tx => {
      const updated = await tx.companyTaxConfig.upsert({
      where: { companyId },
      update: {
        ...(data.taxRegime && { taxRegime: data.taxRegime }),
        ...(data.state !== undefined && { state: data.state }),
        ...(company.country === 'INDIA' && { gstin: finalGstin }),
        ...(data.trn !== undefined && { trn: data.trn }),
        ...(data.taxRegistrationType !== undefined && { taxRegistrationType: data.taxRegistrationType }),
        taxRegistrationStatus: finalStatus,
        ...(data.taxInclusivePricing !== undefined && { taxInclusivePricing: data.taxInclusivePricing }),
        ...(data.defaultTaxCategory !== undefined && { defaultTaxCategory: data.defaultTaxCategory }),
        ...(company.country === 'INDIA' ? { isRegistered: finalActive, taxRegistrationType: finalActive ? 'REGULAR' : 'UNREGISTERED' } : data.isRegistered !== undefined ? { isRegistered: data.isRegistered } : {}),
      },
      create: {
        companyId,
        taxRegime: company.country === 'INDIA' ? 'GST' : 'VAT',
        state: company.country === 'INDIA' ? finalState : null,
        gstin: company.country === 'INDIA' ? finalGstin : null,
        trn: data.trn || null,
        taxRegistrationType: company.country === 'INDIA' && !finalActive ? 'UNREGISTERED' : data.taxRegistrationType || 'REGULAR',
        taxRegistrationStatus: finalStatus,
        taxInclusivePricing: data.taxInclusivePricing || false,
        defaultTaxCategory: data.defaultTaxCategory || (company.country === 'INDIA' ? 'GST_STANDARD' : 'VAT_STANDARD'),
        isRegistered: company.country === 'INDIA' ? finalActive : data.isRegistered !== undefined ? data.isRegistered : true,
      },
    });

      // Update the tenant identity inside the same transaction.
      await tx.company.update({
      where: { id: companyId },
      data: {
        ...(data.state !== undefined && { state: data.state }),
        ...(company.country === 'INDIA' && { gstin: finalGstin }),
        ...(data.trn !== undefined && { trn: data.trn }),
        ...(data.taxRegistrationType !== undefined && { taxRegistrationType: data.taxRegistrationType }),
      },
    });

      // Audited atomically; do not persist full tax IDs in the audit details.
      await tx.auditLog.create({
        data: {
          companyId,
          userId,
          event: AuditEvents.TAX_CONFIG_UPDATED,
          details: {
            action: 'UPDATE_TAX_CONFIG',
            taxRegime: updated.taxRegime,
            registrationEnabled: updated.isRegistered,
            registrationStatus: updated.taxRegistrationStatus,
            stateCode: company.country === 'INDIA' ? indianGstStateCode(finalState, 'company') : null,
            gstinPresent: Boolean(updated.gstin),
            trnPresent: Boolean(updated.trn),
          },
        },
      });
      return updated;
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
      sellerState: taxConfig.state || company.state || null,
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

