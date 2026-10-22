import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';
import type { CreateSalesOrderInput, UpdateSalesOrderInput } from '../validators/sales.validator';

export class SalesOrderService {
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
   * Validate that warehouse belongs to tenant (if provided)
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
   * Calculate line totals and order totals (server-side only)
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
   * Create a new Sales Order (DRAFT)
   */
  static async createSalesOrder(companyId: string, userId: string, input: CreateSalesOrderInput) {
    await this.validateCustomer(companyId, input.customerId);
    await this.validateWarehouse(companyId, input.warehouseId);
    const productIds = [...new Set(input.lines.map((l) => l.productId))];
    await this.validateProducts(companyId, productIds);

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    const currency = input.currency || company?.currency || 'INR';

    const lineTotals = this.calculateLineTotals(input.lines);
    const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    const discountAmount = lineTotals.reduce((sum, l) => sum.add(l.discountAmount), new Decimal(0));
    const totalAmount = subtotal;

    return prisma.$transaction(async (tx) => {
      const orderNumber = await TenantSequenceService.generateCode(companyId, 'SALES_ORDER', tx);

      const order = await tx.salesOrder.create({
        data: {
          companyId,
          orderNumber,
          customerId: input.customerId,
          orderDate: input.orderDate || new Date(),
          status: 'DRAFT',
          warehouseId: input.warehouseId || null,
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
          warehouse: { select: { id: true, name: true, warehouseCode: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
          createdBy: { select: { id: true, fullName: true } },
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.SALES_ORDER_CREATED,
        details: { orderNumber, customerId: input.customerId, totalAmount: totalAmount.toString() },
      });

      return order;
    });
  }

  /**
   * List Sales Orders for tenant with pagination
   */
  static async listSalesOrders(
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
    if (filter.status) where.status = filter.status;
    if (filter.search) {
      where.OR = [
        { orderNumber: { contains: filter.search, mode: 'insensitive' } },
        { customer: { name: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }

    const [orders, totalCount] = await Promise.all([
      prisma.salesOrder.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          warehouse: { select: { id: true, name: true } },
          _count: { select: { lines: true, invoices: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.salesOrder.count({ where }),
    ]);

    return {
      data: orders,
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Get Sales Order by ID (tenant-scoped)
   */
  static async getSalesOrderById(companyId: string, id: string) {
    const order = await prisma.salesOrder.findFirst({
      where: { id, companyId },
      include: {
        customer: { select: { id: true, name: true, customerCode: true, paymentTermsDays: true } },
        warehouse: { select: { id: true, name: true, warehouseCode: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true, sellingPrice: true } },
          },
        },
        invoices: { select: { id: true, invoiceNumber: true, status: true, totalAmount: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    if (!order) {
      throw AppError.notFound('Sales order not found', 'SALES_ORDER_NOT_FOUND');
    }

    return order;
  }

  /**
   * Update Sales Order (only DRAFT orders)
   */
  static async updateSalesOrder(companyId: string, userId: string, id: string, input: UpdateSalesOrderInput) {
    const existing = await this.getSalesOrderById(companyId, id);

    if (existing.status !== 'DRAFT') {
      throw AppError.badRequest('Only DRAFT sales orders can be updated', 'ORDER_NOT_EDITABLE');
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

    const lineTotals = this.calculateLineTotals(linesToUse);
    const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    const discountAmount = lineTotals.reduce((sum, l) => sum.add(l.discountAmount), new Decimal(0));

    return prisma.$transaction(async (tx) => {
      // Delete existing lines and recreate if lines provided
      if (input.lines) {
        await tx.salesOrderLine.deleteMany({ where: { salesOrderId: id } });
      }

      const order = await tx.salesOrder.update({
        where: { id },
        data: {
          ...(input.customerId && { customerId: input.customerId }),
          ...(input.orderDate && { orderDate: input.orderDate }),
          ...(input.warehouseId !== undefined && { warehouseId: input.warehouseId }),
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
          warehouse: { select: { id: true, name: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.SALES_ORDER_UPDATED,
        details: { orderId: id, orderNumber: existing.orderNumber },
      });

      return order;
    });
  }

  /**
   * Confirm Sales Order (DRAFT -> CONFIRMED)
   */
  static async confirmSalesOrder(companyId: string, userId: string, id: string) {
    const existing = await this.getSalesOrderById(companyId, id);

    if (existing.status !== 'DRAFT') {
      throw AppError.badRequest('Only DRAFT sales orders can be confirmed', 'ORDER_NOT_CONFIRMABLE');
    }

    const order = await prisma.salesOrder.update({
      where: { id },
      data: { status: 'CONFIRMED' },
      include: {
        customer: { select: { id: true, name: true } },
        lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.SALES_ORDER_CONFIRMED,
      details: { orderId: id, orderNumber: existing.orderNumber },
    });

    return order;
  }

  /**
   * Cancel Sales Order (only DRAFT or CONFIRMED)
   */
  static async cancelSalesOrder(companyId: string, userId: string, id: string) {
    const existing = await this.getSalesOrderById(companyId, id);

    if (!['DRAFT', 'CONFIRMED'].includes(existing.status)) {
      throw AppError.badRequest('Only DRAFT or CONFIRMED orders can be cancelled', 'ORDER_NOT_CANCELLABLE');
    }

    const order = await prisma.salesOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.SALES_ORDER_CANCELLED,
      details: { orderId: id, orderNumber: existing.orderNumber },
    });

    return order;
  }
}

