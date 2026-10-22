import { businessDate } from './supplier-invoice.validator';
import { z } from 'zod';

export const trialBalanceQuerySchema = z.object({
  asOfDate: businessDate,
  format: z.enum(['json', 'csv']).optional().default('json'),
});
export type TrialBalanceQuery = z.infer<typeof trialBalanceQuerySchema>;

export const profitAndLossQuerySchema = z.object({
  startDate: businessDate,
  endDate: businessDate,
  format: z.enum(['json', 'csv']).optional().default('json'),
}).refine(
  (data) => {
    if (data.startDate && data.endDate) {
      return data.startDate <= data.endDate;
    }
    return true;
  },
  {
    message: 'startDate must be less than or equal to endDate',
    path: ['endDate'],
  }
);
export type ProfitAndLossQuery = z.infer<typeof profitAndLossQuerySchema>;

export const balanceSheetQuerySchema = z.object({
  asOfDate: businessDate,
  format: z.enum(['json', 'csv']).optional().default('json'),
});
export type BalanceSheetQuery = z.infer<typeof balanceSheetQuerySchema>;

