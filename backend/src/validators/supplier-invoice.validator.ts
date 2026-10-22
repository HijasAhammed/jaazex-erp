import { z } from 'zod';

export const supplierInvoiceId = z.string().uuid().transform(value => value.toLowerCase());
export const normalizeSupplierReference = (value: string) => value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '').replace(/[ \t\r\n]+/g, ' ').toUpperCase();
const reference = z.string().min(1).max(100).regex(/^[\x20-\x7e\t\r\n]+$/, 'Use an ASCII supplier invoice reference')
  .transform(normalizeSupplierReference).refine(value => value.length > 0, 'Supplier invoice reference is required');
const quantity = z.string().regex(/^\d{1,11}(\.\d{1,4})?$/).refine(value => /[1-9]/.test(value), 'Quantity must be positive');
const money = z.string().regex(/^\d{1,13}(\.\d{1,2})?$/, 'Use a non-negative decimal string with at most two decimal places');
// Date-only business dates, stored as UTC midnight; no implicit host timezone conversion.
export const businessDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !value.startsWith('0000') && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Use a real calendar date');
export const createSupplierInvoiceSchema = z.object({
  requestId: supplierInvoiceId, supplierInvoiceNumber: reference,
  supplierId: supplierInvoiceId, purchaseOrderId: supplierInvoiceId, goodsReceiptId: supplierInvoiceId,
  invoiceDate: businessDate, dueDate: businessDate, currency: z.enum(['INR', 'AED']),
  taxMode: z.literal('STANDARD_DOMESTIC'),
  pricingMode: z.literal('TAX_EXCLUSIVE').default('TAX_EXCLUSIVE'),
  notes: z.string().trim().max(1000).nullable().optional(),
  lines: z.array(z.object({ goodsReceiptLineId: supplierInvoiceId, productId: supplierInvoiceId,
    quantity, unitPrice: money.optional(), discountAmount: money.default('0') }).strict()).min(1).max(100),
}).strict().refine(input => input.dueDate >= input.invoiceDate, 'Due date cannot precede invoice date')
  .refine(input => new Set(input.lines.map(line => line.goodsReceiptLineId)).size === input.lines.length, 'Duplicate GRN lines are not permitted');
export type CreateSupplierInvoiceInput = z.infer<typeof createSupplierInvoiceSchema>;
export const listSupplierInvoicesSchema = z.object({
  search: z.string().trim().max(100).optional(), from: businessDate.optional(), to: businessDate.optional(),
  supplierId: supplierInvoiceId.optional(), purchaseOrderId: supplierInvoiceId.optional(), goodsReceiptId: supplierInvoiceId.optional(),
  status: z.enum(['DRAFT', 'FINALIZED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED']).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const receivingOptionsSchema = z.object({supplierId:supplierInvoiceId, search:z.string().trim().max(100).optional(),
  page:z.coerce.number().int().min(1).max(1000000).default(1),limit:z.coerce.number().int().min(1).max(50).default(20)}).strict();
