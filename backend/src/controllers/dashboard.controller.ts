import { Request, Response, NextFunction } from 'express';
import { FinancialSummaryService } from '../services/financial-summary.service';
import { ResponseFormatter } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import {EntitlementService} from '../services/entitlement.service';
import { Roles } from '../constants/roles';

/**
 * GET /api/v1/dashboard/financial-summary
 * Tenant-scoped read-only financial summary endpoint.
 */
export const getFinancialSummary = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // 1. Accept no query parameters in this version
    if (req.query && Object.keys(req.query).length > 0) {
      throw AppError.badRequest(
        'Query parameters are not permitted on this endpoint',
        'INVALID_PARAMETERS'
      );
    }

    // 2. Explicitly restrict endpoint to customer tenant accounts (Super Admin cannot bypass)
    if (!req.user || req.user.role === Roles.SUPER_ADMIN) {
      throw AppError.forbidden(
        'Financial summary is restricted to customer tenant accounts',
        'TENANT_ACCOUNT_REQUIRED'
      );
    }

    if (!req.company || !req.company.id) {
      throw AppError.unauthorized('Authenticated tenant context is required', 'TENANT_CONTEXT_REQUIRED');
    }

    // 3. Compute summary within single database snapshot
    const summary = await FinancialSummaryService.getFinancialSummary(req.company.id,new Date(),req.user.permissions.includes('supplier_invoices.read')&&req.user.permissions.includes('supplier_payments.read')&&await EntitlementService.isModuleEnabled(req.company.id,'purchases'));

    ResponseFormatter.success(res, summary, 'Financial summary retrieved successfully', 200);
  } catch (err) {
    next(err);
  }
};

