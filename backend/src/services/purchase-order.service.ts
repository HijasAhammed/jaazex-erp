import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';
import type {
  CreatePurchaseOrderInput,
  UpdatePurchaseOrderInput,
} from '../validators/purchase-order.validator';

// Statuses from which a purchase order may be cancelled
const CANCELLABLE_STATUSES = ['DRAFT', 'CONFIRMED'] as const;

export class PurchaseOrderService {
  // ──────────────────────────────────────────────
  // Private helpers – tenant validation
  // ──────────────────────────────────────────────

  private static async validateSupplier(companyId: string, supplierId: string) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, companyId, isActive: true },
    });
    if (!supplier) {
      throw AppError.notFound('Supplier not found or inactive', 'SUPPLIER_NOT_FOUND');
    }
    return supplier;
  }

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

  private static async validateProducts(companyId: string, productIds: string[]) {
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, companyId, isActive: true },
    });
    const foundIds = new Set(products.map((p) => p.id));
    const missing = productIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      throw AppError.notFound(
        `Products not found or inactive: ${missing.join(', ')}`,
        'PRODUCT_NOT_FOUND',
      );
    }
    return products;
  }

  // ──────────────────────────────────────────────
  // Server-side calculations (no client totals)
  // ──────────────────────────────────────────────

  private static calculateLineTotals(
    lines: Array<{ quantity: number; unitPrice: number; discountAmount?: number }>,
  ) {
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

  // ──────────────────────────────────────────────
  // Public methods
  // ──────────────────────────────────────────────

  /**
   * List purchase orders for a tenant with optional filters and pagination.
   */
  static async listPurchaseOrders(
    companyId: string,
    filter: {
      search?: string;
      supplierId?: string;
      status?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { companyId };
    if (filter.supplierId) where.supplierId = filter.supplierId;
    if (filter.status) where.status = filter.status;
    if (filter.search) {
      where.OR = [
        { poNumber: { contains: filter.search, mode: 'insensitive' } },
        { supplier: { name: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }

    const [orders, totalCount] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, supplierCode: true } },
          warehouse: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    return {
      data: orders,
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Fetch a single purchase order by ID, scoped to the authenticated tenant.
   */
  static async getPurchaseOrderById(companyId: string, id: string) {
    const order = await prisma.purchaseOrder.findFirst({
      where: { id, companyId },
      include: {
        supplier: { select: { id: true, name: true, supplierCode: true, paymentTermsDays: true } },
        warehouse: { select: { id: true, name: true, warehouseCode: true } },
        lines: {
          include: {
            product: { select: { id: true, name: true, sku: true, purchasePrice: true } },
          },
        },
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    if (!order) {
      throw AppError.notFound('Purchase order not found', 'PURCHASE_ORDER_NOT_FOUND');
    }

    return order;
  }

  /**
   * Create a new purchase order as a DRAFT.
   * Totals are calculated server-side; no client-supplied totals are accepted.
   */
  static async createPurchaseOrder(
    companyId: string,
    userId: string,
    input: CreatePurchaseOrderInput,
  ) {
    await this.validateSupplier(companyId, input.supplierId);
    await this.validateWarehouse(companyId, input.warehouseId);

    const productIds = [...new Set(input.lines.map((l) => l.productId))];
    await this.validateProducts(companyId, productIds);

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    const currency = input.currency || company?.currency || 'INR';

    const lineTotals = this.calculateLineTotals(input.lines);
    const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    const discountAmount = lineTotals.reduce(
      (sum, l) => sum.add(l.discountAmount),
      new Decimal(0),
    );
    const totalAmount = subtotal;

    return prisma.$transaction(async (tx) => {
      const poNumber = await TenantSequenceService.generateCode(companyId, 'PURCHASE_ORDER', tx);

      const order = await tx.purchaseOrder.create({
        data: {
          companyId,
          poNumber,
          supplierId: input.supplierId,
          warehouseId: input.warehouseId || null,
          orderDate: input.orderDate || new Date(),
          expectedDeliveryDate: input.expectedDeliveryDate || null,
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
          supplier: { select: { id: true, name: true, supplierCode: true } },
          warehouse: { select: { id: true, name: true, warehouseCode: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
          createdBy: { select: { id: true, fullName: true } },
        },
      });

      await AuditService.log(
        {
          companyId,
          userId,
          event: AuditEvents.PURCHASE_ORDER_CREATED,
          details: {
            poNumber,
            supplierId: input.supplierId,
            totalAmount: totalAmount.toString(),
          },
        },
        tx,
      );

      return order;
    });
  }

  /**
   * Update a purchase order. Only allowed while the order is in DRAFT status.
   * If lines are supplied, the existing lines are replaced entirely (delete-and-recreate).
   */
  static async updatePurchaseOrder(
    companyId: string,
    userId: string,
    id: string,
    input: UpdatePurchaseOrderInput,
  ) {
    const existing = await this.getPurchaseOrderById(companyId, id);

    if (existing.status !== 'DRAFT') {
      throw AppError.badRequest(
        'Only DRAFT purchase orders can be updated',
        'ORDER_NOT_EDITABLE',
      );
    }

    if (input.supplierId) await this.validateSupplier(companyId, input.supplierId);
    if (input.warehouseId !== undefined) await this.validateWarehouse(companyId, input.warehouseId);

    if (input.lines) {
      const productIds = [...new Set(input.lines.map((l) => l.productId))];
      await this.validateProducts(companyId, productIds);
    }

    // Recalculate only if lines are being replaced; otherwise keep current totals
    const linesToUse = input.lines
      ? input.lines
      : existing.lines.map((l) => ({
          productId: l.productId,
          description: l.description ?? undefined,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          discountAmount: Number(l.discountAmount),
        }));

    const lineTotals = this.calculateLineTotals(linesToUse);
    const subtotal = lineTotals.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    const discountAmount = lineTotals.reduce(
      (sum, l) => sum.add(l.discountAmount),
      new Decimal(0),
    );

    return prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`SELECT "status" FROM "PurchaseOrder" WHERE "id" = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
      if (locked[0]?.status !== 'DRAFT') throw AppError.badRequest('Only DRAFT purchase orders can be updated', 'ORDER_NOT_EDITABLE');
      if (input.lines) {
        await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: id } });
      }

      const order = await tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(input.supplierId && { supplierId: input.supplierId }),
          ...(input.warehouseId !== undefined && { warehouseId: input.warehouseId }),
          ...(input.orderDate && { orderDate: input.orderDate }),
          ...(input.expectedDeliveryDate !== undefined && {
            expectedDeliveryDate: input.expectedDeliveryDate,
          }),
          ...(input.currency && { currency: input.currency }),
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
          supplier: { select: { id: true, name: true, supplierCode: true } },
          warehouse: { select: { id: true, name: true } },
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });

      await AuditService.log(
        {
          companyId,
          userId,
          event: AuditEvents.PURCHASE_ORDER_UPDATED,
          details: { orderId: id, poNumber: existing.poNumber },
        },
        tx,
      );

      return order;
    });
  }

  /**
   * Confirm a purchase order (DRAFT → CONFIRMED).
   */
  static async confirmPurchaseOrder(companyId: string, userId: string, id: string) {
    const existing = await this.getPurchaseOrderById(companyId, id);

    if (existing.status !== 'DRAFT') {
      throw AppError.badRequest(
        'Only DRAFT purchase orders can be confirmed',
        'ORDER_NOT_CONFIRMABLE',
      );
    }

    const changed = await prisma.purchaseOrder.updateMany({
      where: { id, companyId, status: 'DRAFT' },
      data: { status: 'CONFIRMED' },
    });
    if (changed.count !== 1) throw AppError.badRequest('Purchase order can no longer be confirmed', 'ORDER_NOT_CONFIRMABLE');
    const order = await prisma.purchaseOrder.findUniqueOrThrow({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true } },
        lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.PURCHASE_ORDER_CONFIRMED,
      details: { orderId: id, poNumber: existing.poNumber },
    });

    return order;
  }

  /**
   * Cancel a purchase order (allowed from DRAFT or CONFIRMED).
   */
  static async cancelPurchaseOrder(companyId: string, userId: string, id: string) {
    const existing = await this.getPurchaseOrderById(companyId, id);

    if (!(CANCELLABLE_STATUSES as readonly string[]).includes(existing.status)) {
      throw AppError.badRequest(
        'Only DRAFT or CONFIRMED purchase orders can be cancelled',
        'ORDER_NOT_CANCELLABLE',
      );
    }

    const changed = await prisma.purchaseOrder.updateMany({
      where: { id, companyId, status: { in: [...CANCELLABLE_STATUSES] } }, data: { status: 'CANCELLED' },
    });
    if (changed.count !== 1) throw AppError.badRequest('Purchase order can no longer be cancelled', 'ORDER_NOT_CANCELLABLE');
    const order = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id } });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.PURCHASE_ORDER_CANCELLED,
      details: { orderId: id, poNumber: existing.poNumber },
    });

    return order;
  }
}

