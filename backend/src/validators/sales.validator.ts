import { z } from 'zod';

// =============================================
// Sales Order Validators
// =============================================

export const createSalesOrderLineSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  description: z.string().max(500).optional().nullable(),
  quantity: z
    .number({ error: 'Quantity is required' })
    .positive('Quantity must be positive')
    .max(999999, 'Quantity too large'),
  unitPrice: z
    .number({ error: 'Unit price is required' })
    .min(0, 'Unit price cannot be negative')
    .max(99999999, 'Unit price too large'),
  discountAmount: z.number().min(0, 'Discount cannot be negative').max(99999999).optional().default(0),
});

export const createSalesOrderSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  orderDate: z.coerce.date().optional(),
  warehouseId: z.string().uuid('Invalid warehouse ID').optional().nullable(),
  currency: z.enum(['INR', 'AED']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z
    .array(createSalesOrderLineSchema)
    .min(1, 'At least one line item is required')
    .max(100, 'Maximum 100 line items allowed'),
});

export const updateSalesOrderSchema = z.object({
  customerId: z.string().uuid().optional(),
  orderDate: z.coerce.date().optional(),
  warehouseId: z.string().uuid().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z.array(createSalesOrderLineSchema).min(1).max(100).optional(),
});

export type CreateSalesOrderInput = z.infer<typeof createSalesOrderSchema>;
export type UpdateSalesOrderInput = z.infer<typeof updateSalesOrderSchema>;

// =============================================
// Quotation Validators
// =============================================

export const createQuotationLineSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  description: z.string().max(500).optional().nullable(),
  quantity: z
    .number({ error: 'Quantity is required' })
    .positive('Quantity must be positive')
    .max(999999, 'Quantity too large'),
  unitPrice: z
    .number({ error: 'Unit price is required' })
    .min(0, 'Unit price cannot be negative')
    .max(99999999, 'Unit price too large'),
  discountAmount: z.number().min(0, 'Discount cannot be negative').max(99999999).optional().default(0),
});

export const createQuotationSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  quotationDate: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional().nullable(),
  currency: z.enum(['INR', 'AED']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z
    .array(createQuotationLineSchema)
    .min(1, 'At least one line item is required')
    .max(100, 'Maximum 100 line items allowed'),
});

export const updateQuotationSchema = z.object({
  customerId: z.string().uuid().optional(),
  quotationDate: z.coerce.date().optional(),
  validUntil: z.coerce.date().optional().nullable(),
  status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z.array(createQuotationLineSchema).min(1).max(100).optional(),
});

export const convertQuotationSchema = z.object({
  warehouseId: z.string().uuid('Invalid warehouse ID').optional().nullable(),
  orderDate: z.coerce.date().optional(),
  notes: z.string().max(1000).optional().nullable(),
});

export type CreateQuotationInput = z.infer<typeof createQuotationSchema>;
export type UpdateQuotationInput = z.infer<typeof updateQuotationSchema>;
export type ConvertQuotationInput = z.infer<typeof convertQuotationSchema>;

// =============================================
// Sales Invoice Validators
// =============================================

export const createSalesInvoiceLineSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  description: z.string().max(500).optional().nullable(),
  quantity: z
    .number({ error: 'Quantity is required' })
    .positive('Quantity must be positive')
    .max(999999),
  unitPrice: z
    .number({ error: 'Unit price is required' })
    .min(0)
    .max(99999999),
  discountAmount: z.number().min(0).max(99999999).optional().default(0),
});

export const createSalesInvoiceSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  salesOrderId: z.string().uuid().optional().nullable(),
  invoiceDate: z.coerce.date().optional(),
  // Avoid coercing null / empty input into 1970-01-01; this is a required date.
  dueDate: z.preprocess(
    value => value === null || value === '' ? undefined : value,
    z.coerce.date({ error: 'Due date is required' })
  ),
  warehouseId: z.string().uuid('Invalid warehouse ID').optional().nullable(),
  currency: z.enum(['INR', 'AED']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z
    .array(createSalesInvoiceLineSchema)
    .min(1, 'At least one line item is required')
    .max(100, 'Maximum 100 line items allowed'),
});

export const updateSalesInvoiceSchema = z.object({
  customerId: z.string().uuid().optional(),
  dueDate: z.coerce.date().optional(),
  warehouseId: z.string().uuid().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  lines: z.array(createSalesInvoiceLineSchema).min(1).max(100).optional(),
});

export type CreateSalesInvoiceInput = z.infer<typeof createSalesInvoiceSchema>;
export type UpdateSalesInvoiceInput = z.infer<typeof updateSalesInvoiceSchema>;

// =============================================
// Customer Payment Validators
// =============================================

export const createCustomerPaymentSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  salesInvoiceId: z.string().uuid('Invalid invoice ID'),
  paymentDate: z.coerce.date().optional(),
  amount: z
    .number({ error: 'Payment amount is required' })
    .positive('Payment amount must be positive')
    .max(99999999, 'Payment amount too large'),
  paymentMethod: z
    .enum(['CASH', 'BANK_TRANSFER', 'CHEQUE', 'UPI', 'CARD', 'OTHER'])
    .optional()
    .default('BANK_TRANSFER'),
  referenceNumber: z.string().max(100).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export type CreateCustomerPaymentInput = z.infer<typeof createCustomerPaymentSchema>;

