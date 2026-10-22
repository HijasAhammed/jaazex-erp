import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { lockInventory, receiveStock, transactionLock } from './stock-write.service';
import type { GoodsReceiptInput } from '../validators/goods-receipt.validator';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const receiptInclude = { lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
  warehouse: { select: { id: true, name: true, warehouseCode: true } } } as const;

export class GoodsReceiptService {
  static async create(companyId: string, userId: string, orderId: string, input: GoodsReceiptInput) {
    const lines = input.lines.map(line => ({ ...line, quantity: new D(line.quantity).toFixed(4),
      unitCost: new D(line.unitCost).toFixed(4) })).sort((a, b) => (a.purchaseOrderLineId < b.purchaseOrderLineId ? -1 : 1));
    const payloadHash = createHash('sha256').update(JSON.stringify({ orderId, warehouseId: input.warehouseId,
      notes: input.notes || null, lines })).digest('hex');
    return prisma.$transaction(async tx => {
      await transactionLock(tx, `jaazex:grn-request:${companyId}:${input.requestId}`);
      const replay = await tx.goodsReceipt.findUnique({ where: { companyId_requestId: { companyId, requestId: input.requestId } }, include: receiptInclude });
      if (replay) {
        if (replay.payloadHash !== payloadHash || replay.purchaseOrderId !== orderId) {
          throw AppError.conflict('Receipt request identifier was already used with a different payload', 'RECEIPT_REQUEST_CONFLICT');
        }
        return { receipt: replay, replayed: true };
      }
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${orderId} AND "companyId" = ${companyId} FOR UPDATE`;
      if (!locked.length) throw AppError.notFound('Purchase order not found', 'ORDER_NOT_FOUND');
      await tx.$queryRaw`SELECT p."id" FROM "products" p JOIN "PurchaseOrderLine" l ON l."productId" = p."id"
        WHERE l."purchaseOrderId" = ${orderId} AND p."companyId" = ${companyId} FOR SHARE OF p`;
      const order = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: orderId }, include: { lines: { include: { product: true } }, supplier: true, company: true } });
      if (!['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(order.status)) {
        throw AppError.badRequest('Only confirmed or partially received purchase orders can be received', 'ORDER_NOT_RECEIVABLE');
      }
      if (order.supplier.companyId !== companyId || order.currency !== order.company.currency) {
        throw AppError.badRequest('Purchase order tenant or currency is inconsistent', 'ORDER_INTEGRITY_ERROR');
      }
      const warehouses = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "warehouses" WHERE "id" = ${input.warehouseId} AND "companyId" = ${companyId} AND "isActive" = true FOR SHARE`;
      if (!warehouses.length) throw AppError.notFound('Active receiving warehouse not found', 'WAREHOUSE_NOT_FOUND');
      const completed = await tx.goodsReceiptLine.groupBy({ by: ['purchaseOrderLineId'],
        where: { goodsReceipt: { companyId, purchaseOrderId: orderId, status: 'COMPLETED' } }, _sum: { receivedQuantity: true } });
      const received = new Map(completed.map(line => [line.purchaseOrderLineId, new D(line._sum.receivedQuantity || 0)]));
      for (const line of lines) {
        const poLine = order.lines.find(row => row.id === line.purchaseOrderLineId);
        if (!poLine || poLine.productId !== line.productId || poLine.product.companyId !== companyId || !poLine.product.isActive) {
          throw AppError.badRequest('Receipt lines must match active purchase order products', 'INVALID_RECEIPT_LINE');
        }
        const ordered = new D(poLine.quantity);
        if (ordered.lte(0) || new D(poLine.lineTotal).lt(0)) throw AppError.badRequest('Invalid purchase order cost basis', 'INVALID_COST_BASIS');
        const cost = new D(poLine.lineTotal).div(ordered).toDecimalPlaces(4);
        if (!cost.eq(line.unitCost)) throw AppError.badRequest('Receipt unit cost must equal net PO line total divided by ordered quantity, rounded to four decimals', 'RECEIPT_COST_MISMATCH');
        const cumulative = (received.get(poLine.id) || new D(0)).add(line.quantity);
        if (cumulative.gt(ordered)) throw AppError.badRequest('Receipt quantity exceeds remaining ordered quantity', 'OVER_RECEIPT');
        if (new D(line.quantity).mul(line.unitCost).gt('9999999999999.99')) throw AppError.badRequest('Receipt value exceeds numeric capacity', 'RECEIPT_CAPACITY_EXCEEDED');
        received.set(poLine.id, cumulative);
      }
      await lockInventory(tx, companyId);
      const grnNumber = await TenantSequenceService.generateCode(companyId, 'GOODS_RECEIPT', tx);
      const receipt = await tx.goodsReceipt.create({ data: { companyId, purchaseOrderId: orderId,
        requestId: input.requestId, payloadHash, grnNumber, warehouseId: input.warehouseId, status: 'COMPLETED',
        notes: input.notes || null, receivedByUserId: userId, lines: { create: lines.map(line => ({
          purchaseOrderLineId: line.purchaseOrderLineId, productId: line.productId,
          orderedQuantity: order.lines.find(row => row.id === line.purchaseOrderLineId)!.quantity,
          receivedQuantity: new D(line.quantity), unitCost: new D(line.unitCost),
          lineTotal: new D(line.quantity).mul(line.unitCost).toDecimalPlaces(2),
        })) } }, include: receiptInclude });
      for (const line of lines) {
        const product = order.lines.find(row => row.id === line.purchaseOrderLineId)!.product;
        if (!product.isStockTracked) continue;
        const result = await receiveStock(tx, { companyId, userId, productId: line.productId,
          warehouseId: input.warehouseId, quantity: new D(line.quantity), unitCost: new D(line.unitCost),
          referenceType: 'GOODS_RECEIPT', referenceId: receipt.id, reason: `GRN ${grnNumber}` });
        await tx.auditLog.create({ data: { companyId, userId, event: 'STOCK_RECEIPT_CREATED',
          details: { receiptId: receipt.id, movementId: result.movement.id, purchaseOrderLineId: line.purchaseOrderLineId } } });
      }
      const status = order.lines.every(line => (received.get(line.id) || new D(0)).gte(line.quantity)) ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
      await tx.purchaseOrder.update({ where: { id: orderId }, data: { status } });
      await tx.auditLog.create({ data: { companyId, userId, event: 'GOODS_RECEIPT_COMPLETED',
        details: { receiptId: receipt.id, purchaseOrderId: orderId, requestId: input.requestId, status } } });
      return { receipt, replayed: false };
    }, { maxWait: 10000, timeout: 20000 });
  }

  static async list(companyId: string, orderId: string) {
    return prisma.$transaction(async tx => {
      const order = await tx.purchaseOrder.findFirst({ where: { id: orderId, companyId }, include: {
        lines: { include: { product: { select: { id: true, name: true, sku: true } } } } } });
      if (!order) throw AppError.notFound('Purchase order not found', 'ORDER_NOT_FOUND');
      const receipts = await tx.goodsReceipt.findMany({ where: { companyId, purchaseOrderId: orderId },
        include: receiptInclude, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      return { purchaseOrderId: order.id, poNumber: order.poNumber, status: order.status, currency: order.currency,
        receipts: receipts.map(({ payloadHash: _hash, ...receipt }) => receipt),
        lines: order.lines.map(line => {
          const received = receipts.filter(row => row.status === 'COMPLETED').flatMap(row => row.lines)
            .filter(row => row.purchaseOrderLineId === line.id).reduce((sum, row) => sum.add(row.receivedQuantity), new D(0));
          return { purchaseOrderLineId: line.id, productId: line.productId, product: line.product,
            orderedQuantity: new D(line.quantity).toFixed(4), receivedQuantity: received.toFixed(4),
            remainingQuantity: new D(line.quantity).sub(received).toFixed(4),
            unitCost: new D(line.quantity).gt(0) ? new D(line.lineTotal).div(line.quantity).toFixed(4) : null };
        }) };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
