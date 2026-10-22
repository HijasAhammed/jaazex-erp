import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/app-error';

// Report-specific boundary; never select a tenant from query parameters or headers.
export function requireReportTenant(req: Request, _res: Response, next: NextFunction): void {
  const id = req.company?.id;
  if (typeof id !== 'string' || !id.trim() || id !== id.trim() || req.user?.companyId !== id) {
    return next(AppError.forbidden('Valid authenticated tenant context required', 'REPORT_TENANT_REQUIRED'));
  }
  const candidates = [req.params.companyId, req.query.companyId, req.body?.companyId, req.headers['x-company-id']];
  if (candidates.some(value => value !== undefined && value !== id)) {
    return next(AppError.forbidden('Cross-tenant report access rejected', 'TENANT_ISOLATION_VIOLATION'));
  }
  next();
}
