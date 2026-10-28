import { lockInventory } from './stock-write.service';
import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';
import type { CreateSalesInvoiceInput, UpdateSalesInvoiceInput } from '../validators/sales.validator';
import { TaxService } from './tax.service';
import { debitUnallocatedStock } from '../utils/invoice-stock-policy';
import { requiresInvoiceTaxRecalculation } from '../utils/draft-invoice-update-policy';

export class SalesInvoiceService {
  /**
   * Validate customer belongs to tenant
   */
  private static async validateCustomer(companyId: string, customerId: string) {
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, companyId, isActive: true },
    });
    if (!customer) {
      throw AppError.notFound('Customer not found or inactive', 'CUSTOMER_NOT_FOUND');
    }
    return customer;
  }

  /**
   * Validate warehouse belongs to tenant (if provided)
   */
  private static async validateWarehouse(companyId: string, warehouseId?: string | null) {
    if (!warehouseId) return null;
    const warehouse = await prisma.warehouse.findFirst({
      where: { id: warehouseId, companyId, isActive: true },
    });
    if (!warehouse) {
      throw AppError.notFound('Warehouse not found or inactive', 'WAREHOUSE_NOT_FOUND');
    }
    return warehouse;
  }

  /**
   * Validate all products belong to tenant
   */
  private static async validateProducts(companyId: string, productIds: string[]) {
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, companyId, isActive: true },
    });
    const foundIds = new Set(products.map((p) => p.id));
    const missing = productIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      throw AppError.notFound(`Products not found or inactive: ${missing.join(', ')}`, 'PRODUCT_NOT_FOUND');
    }
    return products;
  }

  /**
   * Calculate server-side line totals
   */
  private static calculateLineTotals(lines: Array<{ quantity: number; unitPrice: number; discountAmount?: number }>) {
    return lines.map((l) => {
      const qty = new Decimal(l.quantity);
      const price = new Decimal(l.unitPrice);
      const discount = new Decimal(l.discountAmount ?? 0);
      const lineTotal = qty.mul(price).sub(discount);
      return {
        lineTotal: lineTotal.lessThan(0) ? new Decimal(0) : lineTotal,
        discountAmount: discount,
      };
    });
  }

  /**
   * Compute overdue status at read time
   */
  static computeOverdueStatus(invoice: { status: string; dueDate: Date; balanceAmount: Decimal | number }) {
    const bal = new Decimal(invoice.balanceAmount);
    if (invoice.status === 'PAID') return 'PAID';
    if (invoice.status === 'CANCELLED') return 'CANCELLED';
    if (bal.greaterThan(0) && new Date() > new Date(invoice.dueDate)) return 'OVERDUE';
    return invoice.status;
  }

  /**
   * Create a new Sales Invoice (DRAFT) with Tax Engine snapshot
   */
  static async createSalesInvoice(companyId: string, userId: string, input: CreateSalesInvoiceInput) {
    await this.validateCustomer(companyId, input.customerId);
    await this.validateWarehouse(companyId, input.warehouseId);
    const productIds = [...new Set(input.lines.map((l) => l.productId))];
    await this.validateProducts(companyId, productIds);

    // Validate salesOrderId belongs to tenant if provided
    if (input.salesOrderId) {
      const so = await prisma.salesOrder.findFirst({ where: { id: input.salesOrderId, companyId } });
      if (!so) throw AppError.notFound('Sales order not found', 'SALES_ORDER_NOT_FOUND');
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    }

    if (input.currency && input.currency !== company.currency) {
      throw AppError.badRequest('Invoice currency must match company base currency', 'CURRENCY_MISMATCH');
    }

    const currency = company.currency;

    // Server-authoritative Tax Calculation
    const taxRes = await TaxService.calculateTax(companyId, {
      customerId: input.customerId,
      lines: input.lines.map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discountAmount: l.discountAmount ?? 0,
      })),
    });

    return prisma.$transaction(async (tx) => {
      const invoiceNumber = await TenantSequenceService.generateCode(companyId, 'SALES_INVOICE', tx);

      const invoice = await tx.salesInvoice.create({
        data: {
          companyId,
          invoiceNumber,
          customerId: input.customerId,
          salesOrderId: input.salesOrderId || null,
          invoiceDate: input.invoiceDate || new Date(),
          dueDate: input.dueDate,
          status: 'DRAFT',
          warehouseId: input.warehouseId || null,
          currency,
          subtotal: taxRes.subtotal,
          discountAmount: taxRes.discountAmount,
          taxRegime: taxRes.taxRegime,
          taxTreatment: taxRes.taxTreatment,
          pricingMode: taxRes.pricingMode,
          taxableAmount: taxRes.taxableAmount,
          totalTax: taxRes.totalTax,
          cgstTotal: taxRes.cgstTotal,
          sgstTotal: taxRes.sgstTotal,
          igstTotal: taxRes.igstTotal,
          vatTotal: taxRes.vatTotal,
          sellerGstin: taxRes.sellerGstin,
          sellerTrn: taxRes.sellerTrn,
          customerGstin: taxRes.customerGstin,
          customerTrn: taxRes.customerTrn,
          totalAmount: taxRes.totalAmount,
          paidAmount: 0,
          balanceAmount: taxRes.totalAmount,
          notes: input.notes || null,
          createdByUserId: userId,
          lines: {
            create: input.lines.map((line, i) => {
              const calc = taxRes.lines[i];
              return {
                productId: line.productId,
                description: line.description || null,
                quantity: new Decimal(line.quantity),
                unitPrice: new Decimal(line.unitPrice),
                discountAmount: new Decimal(line.discountAmount ?? 0),
                hsnSac: calc?.hsnSac || null,
                taxCategory: calc?.taxCategory || 'GST_STANDARD',
                taxRate: calc?.taxRate || new Decimal(0),
                taxableAmount: calc?.taxableAmount || new Decimal(0),
                cgstRate: calc?.cgstRate || new Decimal(0),
                cgstAmount: calc?.cgstAmount || new Decimal(0),
                sgstRate: calc?.sgstRate || new Decimal(0),
                sgstAmount: calc?.sgstAmount || new Decimal(0),
                igstRate: calc?.igstRate || new Decimal(0),
                igstAmount: calc?.igstAmount || new Decimal(0),
                vatRate: calc?.vatRate || new Decimal(0),
                vatAmount: calc?.vatAmount || new Decimal(0),
                totalTax: calc?.totalTax || new Decimal(0),
                lineTotal: calc?.lineTotal || new Decimal(0),
              };
            }),
          },
        },
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          warehouse: { select: { id: true, name: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
          createdBy: { select: { id: true, fullName: true } },
        },
      });

      // Link sales order to INVOICED if salesOrderId provided
      if (input.salesOrderId) {
        await tx.salesOrder.update({
          where: { id: input.salesOrderId },
          data: { status: 'INVOICED' },
        });
      }

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.SALES_INVOICE_CREATED,
        details: { invoiceNumber, customerId: input.customerId, totalAmount: taxRes.totalAmount.toString() },
      }, tx);

      // Convert Decimal fields in invoice lines to plain numbers for API response
      const invoiceDto = {
        ...invoice,
        lines: invoice.lines.map((line) => ({
          ...line,
          cgstAmount: typeof line.cgstAmount?.toNumber === 'function' ? line.cgstAmount.toNumber() : line.cgstAmount,
          sgstAmount: typeof line.sgstAmount?.toNumber === 'function' ? line.sgstAmount.toNumber() : line.sgstAmount,
          igstAmount: typeof line.igstAmount?.toNumber === 'function' ? line.igstAmount.toNumber() : line.igstAmount,
          vatAmount: typeof line.vatAmount?.toNumber === 'function' ? line.vatAmount.toNumber() : line.vatAmount,
          totalTax: typeof line.totalTax?.toNumber === 'function' ? line.totalTax.toNumber() : line.totalTax,
          lineTotal: typeof line.lineTotal?.toNumber === 'function' ? line.lineTotal.toNumber() : line.lineTotal,
        })),
      };

      return invoiceDto;
    });
  }

  /**
   * List Sales Invoices for tenant with pagination
   */
  static async listSalesInvoices(
    companyId: string,
    filter: {
      search?: string;
      customerId?: string;
      status?: string;
      overdue?: boolean;
      page?: number;
      limit?: number;
    } = {}
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId };
    if (filter.customerId) where.customerId = filter.customerId;
    if (filter.status && filter.status !== 'OVERDUE') where.status = filter.status;
    if (filter.search) {
      where.OR = [
        { invoiceNumber: { contains: filter.search, mode: 'insensitive' } },
        { customer: { name: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }
    if (filter.overdue) {
      where.balanceAmount = { gt: 0 };
      where.dueDate = { lt: new Date() };
      where.status = { notIn: ['PAID', 'CANCELLED'] };
    }

    const [invoices, totalCount] = await Promise.all([
      prisma.salesInvoice.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          warehouse: { select: { id: true, name: true } },
          _count: { select: { lines: true, payments: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.salesInvoice.count({ where }),
    ]);

    const enriched = invoices.map((inv) => ({
      ...inv,
      computedStatus: this.computeOverdueStatus(inv),
    }));

    return {
      data: enriched,
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Get Invoice by ID (tenant-scoped)
   */
  static async getSalesInvoiceById(companyId: string, id: string) {
    const invoice = await prisma.salesInvoice.findFirst({
      where: { id, companyId },
      include: {
        customer: { select: { id: true, name: true, customerCode: true, paymentTermsDays: true } },
        salesOrder: { select: { id: true, orderNumber: true, status: true } },
        warehouse: { select: { id: true, name: true, warehouseCode: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          include: { createdBy: { select: { id: true, fullName: true } } },
        },
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    if (!invoice) {
      throw AppError.notFound('Sales invoice not found', 'INVOICE_NOT_FOUND');
    }

    return {
      ...invoice,
      computedStatus: this.computeOverdueStatus(invoice),
    };
  }

  /**
   * Update Sales Invoice (only DRAFT)
   */
  static async updateSalesInvoice(companyId: string, userId: string, id: string, input: UpdateSalesInvoiceInput) {
    const existing = await this.getSalesInvoiceById(companyId, id);

    if (existing.status !== 'DRAFT') {
      throw AppError.badRequest('Only DRAFT invoices can be updated', 'INVOICE_NOT_EDITABLE');
    }

    // Metadata-only edits retain the original tax, line and issuer snapshots.
    // Recalculating here would corrupt the header/line agreement after tax config changes.
    if (!requiresInvoiceTaxRecalculation(input)) {
      if (input.warehouseId !== undefined) await this.validateWarehouse(companyId, input.warehouseId);
      return prisma.$transaction(async tx => {
        const result = await tx.salesInvoice.updateMany({
          where: { id, companyId, status: 'DRAFT', updatedAt: existing.updatedAt },
          data: {
            ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
            ...(input.warehouseId !== undefined && { warehouseId: input.warehouseId }),
            ...(input.notes !== undefined && { notes: input.notes }),
            updatedAt: new Date(),
          },
        });
        if (result.count !== 1) {
          throw AppError.conflict('Draft invoice changed; reload before updating', 'INVOICE_CHANGED');
        }
        await AuditService.log({ companyId, userId, event: AuditEvents.SALES_INVOICE_UPDATED,
          details: { invoiceId: id, invoiceNumber: existing.invoiceNumber, action: 'METADATA_UPDATED' } }, tx);
        return tx.salesInvoice.findFirstOrThrow({ where: { id, companyId }, include: {
          customer: { select: { id: true, name: true } },
          warehouse: { select: { id: true, name: true, warehouseCode: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        } });
      });
    }

    if (input.customerId) await this.validateCustomer(companyId, input.customerId);
    if (input.warehouseId !== undefined) await this.validateWarehouse(companyId, input.warehouseId);

    if (input.lines) {
      const productIds = [...new Set(input.lines.map((l) => l.productId))];
      await this.validateProducts(companyId, productIds);
    }

    const linesToUse = input.lines || existing.lines.map((l) => ({
      productId: l.productId,
      description: l.description || undefined,
      quantity: Number(l.quantity),
      unitPrice: Number(l.unitPrice),
      discountAmount: Number(l.discountAmount),
    }));

    const customerIdToUse = input.customerId || existing.customerId;

    const taxRes = await TaxService.calculateTax(companyId, {
      customerId: customerIdToUse,
      lines: linesToUse,
    });

    // The full line snapshot must be replaced whenever customer or products change.
    // Guard against a concurrent edit/finalization before deleting any saved lines.
    if (taxRes.lines.length !== linesToUse.length) {
      throw AppError.internal('Tax calculation returned an inconsistent line count', 'INVOICE_TAX_LINE_MISMATCH');
    }

    return prisma.$transaction(async (tx) => {
      const locked = await tx.salesInvoice.updateMany({
        where: { id, companyId, status: 'DRAFT', updatedAt: existing.updatedAt },
        data: { updatedAt: new Date() },
      });
      if (locked.count !== 1) {
        throw AppError.conflict('Draft invoice changed; reload before updating', 'INVOICE_CHANGED');
      }
      await tx.salesInvoiceLine.deleteMany({ where: { salesInvoiceId: id } });

      const invoice = await tx.salesInvoice.update({
        where: { id },
        data: {
          ...(input.customerId && { customerId: input.customerId }),
          ...(input.dueDate && { dueDate: input.dueDate }),
          ...(input.warehouseId !== undefined && { warehouseId: input.warehouseId }),
          ...(input.notes !== undefined && { notes: input.notes }),
          subtotal: taxRes.subtotal,
          discountAmount: taxRes.discountAmount,
          taxRegime: taxRes.taxRegime,
          taxTreatment: taxRes.taxTreatment,
          pricingMode: taxRes.pricingMode,
          taxableAmount: taxRes.taxableAmount,
          totalTax: taxRes.totalTax,
          cgstTotal: taxRes.cgstTotal,
          sgstTotal: taxRes.sgstTotal,
          igstTotal: taxRes.igstTotal,
          vatTotal: taxRes.vatTotal,
          sellerGstin: taxRes.sellerGstin,
          sellerTrn: taxRes.sellerTrn,
          customerGstin: taxRes.customerGstin,
          customerTrn: taxRes.customerTrn,
          totalAmount: taxRes.totalAmount,
          balanceAmount: taxRes.totalAmount,
          lines: {
              create: linesToUse.map((line, i) => {
                const calc = taxRes.lines[i];
                return {
                  productId: line.productId,
                  description: line.description || null,
                  quantity: new Decimal(line.quantity),
                  unitPrice: new Decimal(line.unitPrice),
                  discountAmount: new Decimal(line.discountAmount ?? 0),
                  hsnSac: calc?.hsnSac || null,
                  taxCategory: calc?.taxCategory || 'GST_STANDARD',
                  taxRate: calc?.taxRate || new Decimal(0),
                  taxableAmount: calc?.taxableAmount || new Decimal(0),
                  cgstRate: calc?.cgstRate || new Decimal(0),
                  cgstAmount: calc?.cgstAmount || new Decimal(0),
                  sgstRate: calc?.sgstRate || new Decimal(0),
                  sgstAmount: calc?.sgstAmount || new Decimal(0),
                  igstRate: calc?.igstRate || new Decimal(0),
                  igstAmount: calc?.igstAmount || new Decimal(0),
                  vatRate: calc?.vatRate || new Decimal(0),
                  vatAmount: calc?.vatAmount || new Decimal(0),
                  totalTax: calc?.totalTax || new Decimal(0),
                  lineTotal: calc?.lineTotal || new Decimal(0),
                };
              }),
            },
        },
        include: {
          customer: { select: { id: true, name: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.SALES_INVOICE_UPDATED,
        details: { invoiceId: id, invoiceNumber: existing.invoiceNumber, action: 'TAX_AND_LINES_RECALCULATED' },
      }, tx);

      return invoice;
    });
  }

  /**
   * Finalize Invoice: validate -> deduct stock atomically -> set FINALIZED
   * This is the critical transactional operation.
   */
  static async finalizeInvoice(companyId: string, userId: string, id: string) {
    const invoice = await this.getSalesInvoiceById(companyId, id);

    if (invoice.status !== 'DRAFT') {
      throw AppError.badRequest('Only DRAFT invoices can be finalized', 'INVOICE_NOT_FINALIZABLE');
    }

    if (!invoice.warehouseId) {
      throw AppError.badRequest('A warehouse must be set before finalizing an invoice', 'WAREHOUSE_REQUIRED');
    }

    // Pre-validate: check stock levels for all stock-tracked products BEFORE transaction
    for (const line of invoice.lines) {
      const product = await prisma.product.findFirst({
        where: { id: line.productId, companyId },
      });

      if (!product) {
        throw AppError.notFound(`Product ${line.productId} not found`, 'PRODUCT_NOT_FOUND');
      }

      if (product.isStockTracked) {
        // Invoices do not specify a bin. Do not consume an arbitrary location
        // when multiple inventory-stock rows exist in the same warehouse.
        const stock = await prisma.inventoryStock.findFirst({
          where: {
            companyId,
            productId: line.productId,
            warehouseId: invoice.warehouseId!,
            locationId: null,
          },
        });
        debitUnallocatedStock(stock?.quantity || 0, line.quantity, product.name);
      }
    }

    // Execute the finalization in a single atomic transaction
    return prisma.$transaction(async (tx) => {
      const lockedInvoice = await tx.$queryRaw<{ status: string; updatedAt: Date }[]>`SELECT "status", "updatedAt" FROM "sales_invoices" WHERE "id" = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
      if (lockedInvoice[0]?.status !== 'DRAFT') throw AppError.badRequest('Only DRAFT invoices can be finalized', 'INVOICE_NOT_FINALIZABLE');
      if (lockedInvoice[0].updatedAt.getTime() !== invoice.updatedAt.getTime()) throw AppError.conflict('Invoice changed; reload before finalizing', 'INVOICE_CHANGED');
      await lockInventory(tx, companyId);
      // 1. Deduct stock for each stock-tracked product
      for (const line of invoice.lines) {
        const product = await tx.product.findFirst({ where: { id: line.productId, companyId } });
        if (!product || !product.isStockTracked) continue;

        const stock = await tx.inventoryStock.findFirst({
          where: { companyId, productId: line.productId, warehouseId: invoice.warehouseId!, locationId: null },
        });

        if (!stock) {
          throw AppError.badRequest(
            `No stock record found for product "${product.name}" in specified warehouse`,
            'STOCK_NOT_FOUND'
          );
        }

        const { before: oldQty, requested, after: newQty } =
          debitUnallocatedStock(stock.quantity, line.quantity, product.name);
        const avgCost = stock.averageCost;

        // Update inventory stock
        await tx.inventoryStock.update({
          where: { id: stock.id },
          data: { quantity: newQty, lastMovementAt: new Date() },
        });

        // Create immutable ISSUE StockMovement
        await tx.stockMovement.create({
          data: {
            companyId,
            productId: line.productId,
            warehouseId: invoice.warehouseId!,
            locationId: null,
            movementType: 'ISSUE',
            quantity: requested,
            unitCost: avgCost,
            referenceType: 'SALES_INVOICE',
            referenceId: invoice.id,
            reason: `Invoice ${invoice.invoiceNumber}`,
            balanceBefore: oldQty,
            balanceAfter: newQty,
            performedByUserId: userId,
          },
        });
      }

      // 2. Finalize the invoice
      const finalInvoice = await tx.salesInvoice.update({
        where: { id },
        data: {
          status: 'FINALIZED',
          paidAmount: 0,
          balanceAmount: invoice.totalAmount,
          finalizedAt: new Date(),
        },
        include: {
          customer: { select: { id: true, name: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
          payments: true,
        },
      });

      // 3. Audit log
      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.SALES_INVOICE_FINALIZED,
        details: {
          invoiceId: id,
          invoiceNumber: invoice.invoiceNumber,
          totalAmount: invoice.totalAmount.toString(),
          stockDeducted: true,
        },
      }, tx);

      return {
        ...finalInvoice,
        computedStatus: this.computeOverdueStatus(finalInvoice),
      };
    });
  }

  /**
   * Cancel an invoice (only DRAFT - finalized invoices cannot be deleted)
   */
  static async cancelInvoice(companyId: string, userId: string, id: string) {
    const existing = await this.getSalesInvoiceById(companyId, id);

    if (existing.status !== 'DRAFT') {
      throw AppError.badRequest(
        'Only DRAFT invoices can be cancelled. Finalized invoices are immutable.',
        'INVOICE_NOT_CANCELLABLE'
      );
    }

    return prisma.$transaction(async tx => {
      // The draft check and state transition must be atomic with finalization.
      // If a concurrent finalizer has already changed status, do not cancel it.
      const changed = await tx.salesInvoice.updateMany({
        where: { id, companyId, status: 'DRAFT', updatedAt: existing.updatedAt },
        data: { status: 'CANCELLED' },
      });
      if (changed.count !== 1) {
        throw AppError.conflict('Invoice changed or was finalized; reload before cancelling', 'INVOICE_CHANGED');
      }

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.SALES_INVOICE_CANCELLED,
        details: { invoiceId: id, invoiceNumber: existing.invoiceNumber },
      }, tx);

      return tx.salesInvoice.findFirstOrThrow({ where: { id, companyId } });
    });
  }

  /**
   * Generate simple invoice PDF data (foundation for PDF generation)
   */
  static async getInvoicePdfData(companyId: string, id: string) {
    const invoice = await this.getSalesInvoiceById(companyId, id);

    const company = await prisma.company.findUnique({ where: { id: companyId } });

    return {
      invoice,
      company,
      generatedAt: new Date().toISOString(),
      taxLines: invoice.lines.map((l) => ({
        productId: l.productId,
        productName: l.product?.name || l.description || '',
        hsnSac: l.hsnSac,
        taxCategory: l.taxCategory,
        taxRate: l.taxRate,
        taxableAmount: l.taxableAmount,
        cgstRate: l.cgstRate,
        cgstAmount: l.cgstAmount,
        sgstRate: l.sgstRate,
        sgstAmount: l.sgstAmount,
        igstRate: l.igstRate,
        igstAmount: l.igstAmount,
        vatRate: l.vatRate,
        vatAmount: l.vatAmount,
        totalTax: l.totalTax,
        lineTotal: l.lineTotal,
      })),
      taxTotal: invoice.totalTax,
      taxSummary: {
        taxRegime: invoice.taxRegime,
        taxTreatment: invoice.taxTreatment,
        pricingMode: invoice.pricingMode,
        cgstTotal: invoice.cgstTotal,
        sgstTotal: invoice.sgstTotal,
        igstTotal: invoice.igstTotal,
        vatTotal: invoice.vatTotal,
        sellerGstin: invoice.sellerGstin,
        sellerTrn: invoice.sellerTrn,
        customerGstin: invoice.customerGstin,
        customerTrn: invoice.customerTrn,
      },
    };
  }
}

