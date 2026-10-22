import { AppError } from './app-error';

export function assertReportCompanyId(companyId: string): void {
  if (typeof companyId !== 'string' || !companyId.trim() || companyId !== companyId.trim()) {
    throw AppError.forbidden('Report tenant is required', 'REPORT_TENANT_REQUIRED');
  }
}
