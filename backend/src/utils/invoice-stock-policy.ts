import { Decimal } from '@prisma/client/runtime/library';
import { AppError } from './app-error';

/**
 * Sales invoices have a warehouse but no bin/location allocation.
 * The caller must explicitly query locationId: null, never an arbitrary bin row.
 * Preserve PostgreSQL decimal precision for fractional stock quantities.
 */
export function debitUnallocatedStock(
  available: Decimal | string | number,
  quantity: Decimal | string | number,
  productName: string
): { before: Decimal; requested: Decimal; after: Decimal } {
  const before = new Decimal(available);
  const requested = new Decimal(quantity);
  if (!before.isFinite() || !requested.isFinite() || before.lt(0) || requested.lte(0)) {
    throw AppError.badRequest('Stock balance or issue quantity is invalid', 'INVALID_STOCK_QUANTITY');
  }
  if (before.lt(requested)) {
    throw AppError.badRequest(
      `Insufficient unallocated stock for "${productName}". Available: ${before.toString()}, Required: ${requested.toString()}. Stock assigned to bin locations must be allocated separately.`,
      'INSUFFICIENT_STOCK'
    );
  }
  return { before, requested, after: before.sub(requested) };
}
