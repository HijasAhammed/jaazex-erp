import { z } from 'zod';

// =============================================
// Purchase Order Line Schema
// =============================================

export const createPurchaseOrderLineSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  description: z.string().max(500).optional().nullable(),
  quantity: z
    .number({ required_error: 'Quantity is required' })
    .positive('Quantity must be positive')
    .max(999999, 'Quantity too large'),
  unitPrice: z
    .number({ required_error: 'Unit price is required' })
    .min(0, 'Unit price cannot be negative')
    .max(99999999, 'Unit price too large'),
  // Client-supplied per-line discount only; totals are calculated server-side
  discountAmount: z
    .number()
    .min(0, 'Discount cannot be negative')
    .max(99999999)
    .optional()
    .default(0),
});

export type CreatePurchaseOrderLineInput = z.infer<typeof createPurchaseOrderLineSchema>;

// =============================================
// Create Purchase Order (draft) Schema
// =============================================

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid('Invalid supplier ID'),
  warehouseId: z.string().uuid('Invalid warehouse ID').optional().nullable(),
  orderDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().optional().nullable(),
  currency: z.enum(['INR', 'AED']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z
    .array(createPurchaseOrderLineSchema)
    .min(1, 'At least one line item is required')
    .max(100, 'Maximum 100 line items allowed'),
});

export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

// =============================================
// Update Purchase Order (draft) Schema
// Only fields that are safe to change while the order is still DRAFT
// are permitted. totals, status, poNumber, companyId are excluded.
// =============================================

export const updatePurchaseOrderSchema = z.object({
  supplierId: z.string().uuid('Invalid supplier ID').optional(),
  warehouseId: z.string().uuid('Invalid warehouse ID').optional().nullable(),
  orderDate: z.coerce.date().optional(),
  expectedDeliveryDate: z.coerce.date().optional().nullable(),
  currency: z.enum(['INR', 'AED']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z
    .array(createPurchaseOrderLineSchema)
    .min(1, 'At least one line item is required')
    .max(100, 'Maximum 100 line items allowed')
    .optional(),
});

export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

