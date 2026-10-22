import { AppError } from './app-error';
import { businessDate } from '../validators/supplier-invoice.validator';
export const MAX_EXPORT_ROWS = 10000;
export const MAX_REPORT_SOURCE_ROWS = 50000;
export const MAX_CSV_BYTES = 8 * 1024 * 1024;
export function nextReportDay(value: string): Date {
  businessDate.parse(value);
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}
export function assertReportRows(rows: unknown[], limit: number, count?: number): void {
  if (rows.length > limit || (count !== undefined && count > limit)) {
    throw new AppError(`Report exceeds the ${limit} row limit; narrow the filters`, 413, 'REPORT_TOO_LARGE');
  }
  if (count !== undefined && rows.length !== count) {
    throw AppError.conflict('Report dataset is incomplete; no export was produced', 'REPORT_INCOMPLETE');
  }
}
