import { z } from 'zod';
import { accountingMoney } from '../utils/accounting-money';

export const AccountTypeEnum = z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']);
export type AccountType = z.infer<typeof AccountTypeEnum>;

export const createAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Account code is required')
    .max(30, 'Account code cannot exceed 30 characters')
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Code can only contain alphanumeric characters, dots, underscores and hyphens')
    .transform((val) => val.toUpperCase()),
  name: z.string().trim().min(2, 'Account name must be at least 2 characters').max(100),
  type: AccountTypeEnum,
  parentId: z.string().uuid('Invalid parent account ID').optional().nullable(),
  isGroup: z.boolean().default(false),
  isActive: z.boolean().default(true),
  description: z.string().trim().max(500).optional().nullable(),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.object({
  name: z.string().trim().min(2, 'Account name must be at least 2 characters').max(100).optional(),
  type: AccountTypeEnum.optional(),
  parentId: z.string().uuid('Invalid parent account ID').optional().nullable(),
  isGroup: z.boolean().optional(),
  isActive: z.boolean().optional(),
  description: z.string().trim().max(500).optional().nullable(),
});
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const accountQuerySchema = z.object({
  search: z.string().optional(),
  type: AccountTypeEnum.optional(),
  isGroup: z
    .string()
    .optional()
    .transform((val) => (val === 'true' ? true : val === 'false' ? false : undefined)),
  isActive: z
    .string()
    .optional()
    .transform((val) => (val === 'true' ? true : val === 'false' ? false : undefined)),
  parentId: z.string().optional(),
});
export type AccountQuery = z.infer<typeof accountQuerySchema>;

const journalAmount = z.union([z.number().finite(), z.string()]).refine(value => {
  try { accountingMoney(value); return true; } catch { return false; }
}, 'Invalid amount or unsupported precision');
export const journalLineInputSchema = z.object({
  accountId: z.string().uuid('Valid account ID is required'),
  debit: journalAmount,
  credit: journalAmount,
  description: z.string().trim().max(500).optional().nullable(),
});
export type JournalLineInput = z.infer<typeof journalLineInputSchema>;

export const createJournalEntrySchema = z.object({
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'entryDate must be in YYYY-MM-DD format'),
  description: z.string().trim().min(2, 'Description must be at least 2 characters').max(1000),
  reference: z.string().trim().max(100).optional().nullable(),
  lines: z.array(journalLineInputSchema).min(2, 'A journal entry must contain at least 2 lines'),
  status: z.enum(['DRAFT', 'POSTED']).default('DRAFT'),
  requestId: z.string().optional(),
  sourceType: z.string().optional().nullable(),
  sourceId: z.string().optional().nullable(),
});
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;

export const updateJournalEntrySchema = z.object({
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'entryDate must be in YYYY-MM-DD format').optional(),
  description: z.string().trim().min(2, 'Description must be at least 2 characters').max(1000).optional(),
  reference: z.string().trim().max(100).optional().nullable(),
  lines: z.array(journalLineInputSchema).min(2, 'A journal entry must contain at least 2 lines').optional(),
});
export type UpdateJournalEntryInput = z.infer<typeof updateJournalEntrySchema>;

export const journalEntryQuerySchema = z.object({
  page: z.string().optional().default('1').transform((val) => Math.max(1, parseInt(val, 10) || 1)),
  limit: z.string().optional().default('20').transform((val) => Math.min(100, Math.max(1, parseInt(val, 10) || 20))),
  status: z.enum(['DRAFT', 'POSTED']).optional(),
  sourceType: z.string().optional(),
  sourceId: z.string().optional(),
  search: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});
export type JournalEntryQuery = z.infer<typeof journalEntryQuerySchema>;

// ==========================================
// TASK 6B-1 & 6B-2: ACCOUNTING PERIODS & MAPPINGS
// ==========================================

export const createAccountingPeriodSchema = z.object({
  name: z.string().trim().min(2, 'Period name must be at least 2 characters').max(100),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'startDate must be in YYYY-MM-DD format'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'endDate must be in YYYY-MM-DD format'),
}).refine((data) => data.startDate <= data.endDate, {
  message: 'startDate must be earlier than or equal to endDate',
  path: ['endDate'],
});
export type CreateAccountingPeriodInput = z.infer<typeof createAccountingPeriodSchema>;

export const updateCompanyAccountMappingsSchema = z.object({
  accountsReceivableId: z.string().uuid('Valid Accounts Receivable account ID required'),
  salesRevenueId: z.string().uuid('Valid Sales Revenue account ID required'),
  outputTaxLiabilityId: z.string().uuid('Valid Output Tax Liability account ID required'),
  defaultBankAccountId: z.string().uuid('Valid Cash/Bank clearing account ID required'),
  accountsPayableId: z.string().uuid('Valid Accounts Payable account ID required').optional().nullable(),
  inputTaxCreditId: z.string().uuid('Valid Input Tax Credit account ID required').optional().nullable(),
  inventoryClearingAccountId: z.string().uuid('Valid Inventory Clearing account ID required').optional().nullable(),
});
export type UpdateCompanyAccountMappingsInput = z.infer<typeof updateCompanyAccountMappingsSchema>;

export const postDocumentToLedgerSchema = z.object({
  requestId: z.string().optional(),
});
export type PostDocumentToLedgerInput = z.infer<typeof postDocumentToLedgerSchema>;

export const updateExpenseCategoryMappingSchema = z.object({
  categoryId: z.string().uuid('Valid category ID required'),
  expenseAccountId: z.string().uuid('Valid expense account ID required'),
});
export type UpdateExpenseCategoryMappingInput = z.infer<typeof updateExpenseCategoryMappingSchema>;
