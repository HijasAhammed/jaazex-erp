import { z } from 'zod';
import { businessDate } from './supplier-invoice.validator';

export const expenseId = z.string().uuid().transform(value => value.toLowerCase());
export const expenseAmount = z.string().regex(/^\d{1,13}(\.\d{1,2})?$/, 'Use a decimal string with at most two decimal places')
  .refine(value => /[1-9]/.test(value), 'Amount must be positive');
const fields = {
  categoryId: expenseId,
  supplierId: expenseId.nullable().optional(),
  amount: expenseAmount,
  expenseDate: businessDate,
  description: z.string().trim().min(2).max(1000),
  reference: z.string().trim().max(100).nullable().optional(),
};
export const createExpenseSchema = z.object({ ...fields, requestId: expenseId }).strict();
// Full replacement of editable fields plus optimistic version; no financial state transitions.
export const updateExpenseSchema = z.object({ ...fields, version: z.number().int().positive().max(2147483646) }).strict();
export const expenseQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  categoryId: expenseId.optional(), supplierId: expenseId.optional(),
  from: businessDate.optional(), to: businessDate.optional(), search: z.string().trim().max(100).optional(),
}).strict().refine(q => !q.from || !q.to || q.from <= q.to, 'Invalid date range');
export const createExpenseCategorySchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{0,29}$/),
  name: z.string().trim().min(2).max(100),
}).strict();
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;
