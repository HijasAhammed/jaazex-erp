import { z } from 'zod';

const id = z.string().uuid().transform(value => value.toLowerCase());
const decimal = z.string().regex(/^\d{1,11}(\.\d{1,4})?$/, 'Use a non-negative decimal string with up to four decimal places');
export const goodsReceiptSchema = z.object({
  requestId: id,
  warehouseId: id,
  notes: z.string().trim().max(1000).nullable().optional(),
  lines: z.array(z.object({
    purchaseOrderLineId: id, productId: id,
    quantity: decimal.refine(value => /[1-9]/.test(value), 'Quantity must be positive'),
    unitCost: decimal,
  }).strict()).min(1).max(100),
}).strict().refine(input => new Set(input.lines.map(line => line.purchaseOrderLineId)).size === input.lines.length,
  'Duplicate purchase order line identifiers are not permitted');
export type GoodsReceiptInput = z.infer<typeof goodsReceiptSchema>;
