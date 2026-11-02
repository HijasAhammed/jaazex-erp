import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { SalesOrderService } from './sales-order.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';
import type {
  CreateQuotationInput,
  UpdateQuotationInput,
  ConvertQuotationInput,
} from '../validators/sales.validator';

export class QuotationService {
  /**
   * Validate that customer belongs to tenant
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
   * Validate that all products belong to tenant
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
   * Calculate line totals with precision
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
   * Create a new Quotation
   */
  static async createQuotation(companyId: string, userId: string, input: CreateQuotationInput) {
    await this.validateCustomer(companyId, input.customerId);
    const productIds = [...new Set(input.lines.map((l) => l.productId))];
    await this.validateProducts(companyId, productIds);

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    const currency = input.currency || company?.currency || 'INR';

    const lineTotals = this.calculateLineTotals(input.lines);
    const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    const discountAmount = lineTotals.reduce((sum, l) => sum.add(l.discountAmount), new Decimal(0));
    const totalAmount = subtotal;

    return prisma.$transaction(async (tx) => {
      const quotationNumber = await TenantSequenceService.generateCode(companyId, 'QUOTATION', tx);

      // Offline-safe dynamic client access for Quotation model
      const qClient = (tx as any).quotation;
      if (!qClient) {
        throw AppError.internal('Quotation schema model is pending migration', 'MIGRATION_PENDING');
      }

      const quotation = await qClient.create({
        data: {
          companyId,
          quotationNumber,
          customerId: input.customerId,
          quotationDate: input.quotationDate || new Date(),
          validUntil: input.validUntil || null,
          status: 'DRAFT',
          currency,
          subtotal,
          discountAmount,
          totalAmount,
          notes: input.notes || null,
          createdByUserId: userId,
          lines: {
            create: input.lines.map((line, i) => ({
              productId: line.productId,
              description: line.description || null,
              quantity: new Decimal(line.quantity),
              unitPrice: new Decimal(line.unitPrice),
              discountAmount: new Decimal(line.discountAmount ?? 0),
              lineTotal: lineTotals[i].lineTotal,
            })),
          },
        },
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.QUOTATION_CREATED,
        details: { quotationId: quotation.id, quotationNumber: quotation.quotationNumber },
      }, tx);

      return quotation;
    });
  }

  /**
   * List Quotations with multi-tenant filtering and search
   */
  static async listQuotations(
    companyId: string,
    filter: {
      search?: string;
      customerId?: string;
      status?: string;
      page?: number;
      limit?: number;
    } = {}
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId };
    if (filter.customerId) where.customerId = filter.customerId;
    if (filter.status && filter.status !== 'all') where.status = filter.status;
    if (filter.search) {
      where.OR = [
        { quotationNumber: { contains: filter.search, mode: 'insensitive' } },
        { customer: { name: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }

    const qClient = (prisma as any).quotation;
    if (!qClient) {
      // Graceful fallback if migration not applied
      return {
        data: [],
        meta: { page, limit, totalCount: 0, totalPages: 0 },
      };
    }

    const [quotations, totalCount] = await Promise.all([
      qClient.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      qClient.count({ where }),
    ]);

    return {
      data: quotations,
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Get single Quotation by ID
   */
  static async getQuotationById(companyId: string, id: string) {
    const qClient = (prisma as any).quotation;
    if (!qClient) throw AppError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');

    const quotation = await qClient.findFirst({
      where: { id, companyId },
      include: {
        customer: true,
        lines: { include: { product: true } },
        convertedSalesOrder: { select: { id: true, orderNumber: true, status: true } },
      },
    });

    if (!quotation) {
      throw AppError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
    }

    return quotation;
  }

  /**
   * Update Quotation (only allowed in DRAFT or SENT status)
   */
  static async updateQuotation(companyId: string, userId: string, id: string, input: UpdateQuotationInput) {
    const quotation = await this.getQuotationById(companyId, id);

    if (quotation.status === 'CONVERTED' || quotation.status === 'ACCEPTED') {
      throw AppError.badRequest('Accepted or converted quotations cannot be modified', 'QUOTATION_LOCKED');
    }

    if (input.customerId) {
      await this.validateCustomer(companyId, input.customerId);
    }

    let lineTotals: any[] = [];
    let linesToUse = input.lines;

    if (linesToUse) {
      const productIds = [...new Set(linesToUse.map((l) => l.productId))];
      await this.validateProducts(companyId, productIds);
      lineTotals = this.calculateLineTotals(linesToUse);
    }

    const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    const discountAmount = lineTotals.reduce((sum, l) => sum.add(l.discountAmount), new Decimal(0));

    return prisma.$transaction(async (tx) => {
      const qClient = (tx as any).quotation;
      const qLineClient = (tx as any).quotationLine;

      if (input.lines && qLineClient) {
        await qLineClient.deleteMany({ where: { quotationId: id } });
      }

      const updated = await qClient.update({
        where: { id },
        data: {
          ...(input.customerId && { customerId: input.customerId }),
          ...(input.quotationDate && { quotationDate: input.quotationDate }),
          ...(input.validUntil !== undefined && { validUntil: input.validUntil }),
          ...(input.status && { status: input.status }),
          ...(input.notes !== undefined && { notes: input.notes }),
          ...(input.lines && {
            subtotal,
            discountAmount,
            totalAmount: subtotal,
            lines: {
              create: input.lines.map((line, i) => ({
                productId: line.productId,
                description: line.description || null,
                quantity: new Decimal(line.quantity),
                unitPrice: new Decimal(line.unitPrice),
                discountAmount: new Decimal(line.discountAmount ?? 0),
                lineTotal: lineTotals[i].lineTotal,
              })),
            },
          }),
        },
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.QUOTATION_UPDATED,
        details: { quotationId: id, status: updated.status },
      }, tx);

      return updated;
    });
  }

  /**
   * Convert Quotation to Sales Order
   * Transactional, concurrency-safe, idempotent against retries
   */
  static async convertToSalesOrder(companyId: string, userId: string, id: string, input: ConvertQuotationInput = {}) {
    const qClient = (prisma as any).quotation;
    if (!qClient) {
      throw AppError.internal('Quotation schema model is pending migration', 'MIGRATION_PENDING');
    }

    return prisma.$transaction(async (tx) => {
      // Row lock on quotation to prevent race conditions during conversion
      const lockedRows = await tx.$queryRaw<Array<{ id: string; status: string; convertedSalesOrderId: string | null }>>`
        SELECT "id", "status", "convertedSalesOrderId"
        FROM "quotations"
        WHERE "id" = ${id} AND "companyId" = ${companyId}
        FOR UPDATE
      `;

      if (!lockedRows || lockedRows.length === 0) {
        throw AppError.notFound('Quotation not found', 'QUOTATION_NOT_FOUND');
      }

      const lockedQuotation = lockedRows[0];

      // Idempotency check: If already converted, return existing order
      if (lockedQuotation.status === 'CONVERTED' && lockedQuotation.convertedSalesOrderId) {
        const existingOrder = await tx.salesOrder.findFirst({
          where: { id: lockedQuotation.convertedSalesOrderId, companyId },
          include: {
            customer: true,
            lines: { include: { product: true } },
          },
        });
        if (existingOrder) {
          return { salesOrder: existingOrder, replayed: true };
        }
      }

      // Check conversion eligibility
      if (['REJECTED', 'EXPIRED'].includes(lockedQuotation.status)) {
        throw AppError.badRequest(`Cannot convert quotation with status '${lockedQuotation.status}'`, 'QUOTATION_NOT_CONVERTIBLE');
      }

      // Read full quotation data
      const quotation = await (tx as any).quotation.findFirst({
        where: { id, companyId },
        include: {
          lines: true,
        },
      });

      if (!quotation || quotation.lines.length === 0) {
        throw AppError.badRequest('Quotation has no line items', 'EMPTY_QUOTATION');
      }

      // Prepare Sales Order Input
      const salesOrderInput = {
        customerId: quotation.customerId,
        orderDate: input.orderDate || new Date(),
        warehouseId: input.warehouseId || null,
        currency: quotation.currency,
        notes: input.notes || quotation.notes || `Converted from quotation ${quotation.quotationNumber}`,
        lines: quotation.lines.map((l: any) => ({
          productId: l.productId,
          description: l.description,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          discountAmount: Number(l.discountAmount || 0),
        })),
      };

      // Create Sales Order inside same transaction
      const orderNumber = await TenantSequenceService.generateCode(companyId, 'SALES_ORDER', tx);
      const lineTotals = this.calculateLineTotals(salesOrderInput.lines);
      const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
      const discountAmount = lineTotals.reduce((sum, l) => sum.add(l.discountAmount), new Decimal(0));

      const salesOrder = await tx.salesOrder.create({
        data: {
          companyId,
          orderNumber,
          customerId: salesOrderInput.customerId,
          orderDate: salesOrderInput.orderDate,
          status: 'DRAFT',
          warehouseId: salesOrderInput.warehouseId,
          currency: salesOrderInput.currency,
          subtotal,
          discountAmount,
          totalAmount: subtotal,
          notes: salesOrderInput.notes,
          createdByUserId: userId,
          lines: {
            create: salesOrderInput.lines.map((line: any, i: number) => ({
              productId: line.productId,
              description: line.description || null,
              quantity: new Decimal(line.quantity),
              unitPrice: new Decimal(line.unitPrice),
              discountAmount: new Decimal(line.discountAmount ?? 0),
              lineTotal: lineTotals[i].lineTotal,
            })),
          },
        },
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      // Update Quotation status to CONVERTED and link sales order
      await (tx as any).quotation.update({
        where: { id },
        data: {
          status: 'CONVERTED',
          convertedSalesOrderId: salesOrder.id,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.QUOTATION_CONVERTED_TO_ORDER,
        details: { quotationId: id, salesOrderId: salesOrder.id, orderNumber: salesOrder.orderNumber },
      }, tx);

      return { salesOrder, replayed: false };
    });
  }
}

