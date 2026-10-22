import { Prisma } from '@prisma/client';
import { AppError } from './app-error';

// DECIMAL(15,2), INR/AED. Never round user or stored values into validity.
export function accountingMoney(value: unknown): Prisma.Decimal {
  if (!(typeof value === 'string' || typeof value === 'number' || Prisma.Decimal.isDecimal(value))) {
    throw AppError.badRequest('Invalid accounting amount', 'INVALID_ACCOUNTING_AMOUNT');
  }
  const text = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw AppError.badRequest('Amounts require nonnegative values with at most two decimal places', 'INVALID_ACCOUNTING_AMOUNT');
  }
  const amount = new Prisma.Decimal(text);
  if (!amount.isFinite() || amount.gt('9999999999999.99')) {
    throw AppError.badRequest('Accounting amount exceeds DECIMAL(15,2)', 'INVALID_ACCOUNTING_AMOUNT');
  }
  return amount;
}
