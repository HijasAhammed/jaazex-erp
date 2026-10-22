import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { AppError } from '../utils/app-error';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export async function transactionLock(tx: Prisma.TransactionClient, key: string) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
}

// All application stock writers acquire this lock before reading balances.
// Tenant-wide ordering also covers absent rows and multi-warehouse transfers.
export function lockInventory(tx: Prisma.TransactionClient, companyId: string) {
  return transactionLock(tx, `jaazex:inventory:${companyId}`);
}

export async function receiveStock(tx: Prisma.TransactionClient, input: {
  companyId: string; userId: string; productId: string; warehouseId: string;
  locationId?: string | null; quantity: Decimal; unitCost: Decimal;
  referenceType?: string | null; referenceId?: string | null; reason?: string | null;
}) {
  if (input.quantity.lte(0) || input.unitCost.lt(0)) throw AppError.badRequest('Receipt quantity must be positive and cost non-negative', 'INVALID_STOCK_RECEIPT');
  await lockInventory(tx, input.companyId);
  const where = { companyId: input.companyId, productId: input.productId,
    warehouseId: input.warehouseId, locationId: input.locationId || null };
  const existing = await tx.inventoryStock.findFirst({ where });
  const oldQty = new D(existing?.quantity || 0);
  const oldCost = new D(existing?.averageCost || 0);
  const quantity = oldQty.add(input.quantity);
  const averageCost = oldQty.mul(oldCost).add(new D(input.quantity).mul(input.unitCost))
    .div(quantity).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  if (quantity.gt('99999999999.9999') || averageCost.gt('99999999999.9999')) {
    throw AppError.badRequest('Stock numeric capacity exceeded', 'STOCK_CAPACITY_EXCEEDED');
  }
  const data = { quantity, averageCost, lastMovementAt: new Date() };
  const stock = existing ? await tx.inventoryStock.update({ where: { id: existing.id }, data })
    : await tx.inventoryStock.create({ data: { ...where, ...data, reservedQuantity: 0 } });
  const movement = await tx.stockMovement.create({ data: { ...where, movementType: 'RECEIPT',
    quantity: input.quantity, unitCost: input.unitCost, referenceType: input.referenceType,
    referenceId: input.referenceId, reason: input.reason, balanceBefore: oldQty, balanceAfter: quantity,
    performedByUserId: input.userId } });
  return { stock, movement };
}
