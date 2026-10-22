import { z } from 'zod';
import { businessDate } from './supplier-invoice.validator';

export const reportDateRangeSchema = z.object({
  from: businessDate.optional(),
  to: businessDate.optional(),
  search: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  format: z.enum(['json', 'csv']).optional(),
}).refine(
  (data) => {
    if (data.from && data.to) {
      return data.from <= data.to;
    }
    return true;
  },
  {
    message: 'From date cannot be after To date',
    path: ['from'],
  }
);

export const salesReportQuerySchema = reportDateRangeSchema.and(
  z.object({
    customerId: z.string().uuid().optional(),
    status: z.enum(['DRAFT', 'FINALIZED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED', 'OVERDUE']).optional(),
  })
);

export const purchasingReportQuerySchema = reportDateRangeSchema.and(
  z.object({
    supplierId: z.string().uuid().optional(),
    status: z.string().max(50).optional(),
    type: z.enum(['purchase_orders', 'goods_receipts', 'supplier_bills', 'supplier_payments']).default('purchase_orders'),
  })
);

export const inventoryReportQuerySchema = reportDateRangeSchema.and(
  z.object({
    warehouseId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    lowStockOnly: z.union([z.boolean(), z.enum(['true', 'false']).transform(value => value === 'true')]).optional(),
    type: z.enum(['balances', 'movements']).default('balances'),
  })
);

export const expenseReportQuerySchema = reportDateRangeSchema.and(
  z.object({
    categoryId: z.string().uuid().optional(),
    supplierId: z.string().uuid().optional(),
  })
);

export const taxSummaryReportQuerySchema = reportDateRangeSchema.and(
  z.object({
    status: z.enum(['FINALIZED', 'PAID', 'PARTIALLY_PAID']).optional(),
  })
);

export type SalesReportQuery = z.infer<typeof salesReportQuerySchema>;
export type PurchasingReportQuery = z.infer<typeof purchasingReportQuerySchema>;
export type InventoryReportQuery = z.infer<typeof inventoryReportQuerySchema>;
export type ExpenseReportQuery = z.infer<typeof expenseReportQuerySchema>;
export type TaxSummaryReportQuery = z.infer<typeof taxSummaryReportQuerySchema>;

