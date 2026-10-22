import { Router, Request, Response } from 'express';
import {
  requireAuth,
  requireRole,
  requirePermission,
  requireTenantAccess,
  requireModule,
} from '../../middleware/auth.middleware';
import { ResponseFormatter } from '../../utils/api-response';
import { EntitlementService } from '../../services/entitlement.service';
import { Roles } from '../../constants/roles';
import { Permissions } from '../../constants/permissions';

const router = Router();
router.get('/purchasing-access',requireAuth,requireTenantAccess,async(req,res,next)=>{try{ResponseFormatter.success(res,{companyId:req.company!.id,enabled:await EntitlementService.isModuleEnabled(req.company!.id,'purchases')});}catch(e){next(e);}});

/**
 * GET /api/v1/tenant/profile
 * Returns authenticated tenant's profile with strict tenant isolation check
 */
router.get(
  '/profile',
  requireAuth,
  requireTenantAccess,
  (req: Request, res: Response) => {
    ResponseFormatter.success(res, {
      company: req.company,
      user: req.user,
    });
  }
);

/**
 * GET /api/v1/tenant/company-data
 * Strictly filtered by req.company.id, verifying cross-tenant isolation
 */
router.get(
  '/company-data',
  requireAuth,
  requireTenantAccess,
  (req: Request, res: Response) => {
    // Return verified company context
    ResponseFormatter.success(res, {
      isolatedCompanyId: req.company!.id,
      companyCode: req.company!.companyCode,
      name: req.company!.name,
      country: req.company!.country,
    });
  }
);

/**
 * GET /api/v1/tenant/admin-only
 * Endpoint verifying role-based authorization
 */
router.get(
  '/admin-only',
  requireAuth,
  requireRole(Roles.COMPANY_ADMIN, Roles.SUPER_ADMIN),
  (_req: Request, res: Response) => {
    ResponseFormatter.success(res, { access: 'granted', scope: 'ADMIN' });
  }
);

/**
 * GET /api/v1/tenant/reports-check
 * Endpoint verifying permission-based authorization
 */
router.get(
  '/reports-check',
  requireAuth,
  requirePermission(Permissions.REPORTS_READ),
  (_req: Request, res: Response) => {
    ResponseFormatter.success(res, { access: 'granted', scope: 'REPORTS_READ' });
  }
);

/**
 * GET /api/v1/tenant/invoices-check
 * Phase 4A: Endpoint verifying both Module Entitlement AND Permission Authorization
 */
router.get(
  '/invoices-check',
  requireAuth,
  requireTenantAccess,
  requireModule('invoices'),
  requirePermission(Permissions.INVOICES_READ),
  (_req: Request, res: Response) => {
    ResponseFormatter.success(res, { access: 'granted', scope: 'INVOICES_AUTHORIZED' });
  }
);

/**
 * GET /api/v1/tenant/inventory-check
 * Phase 4A: Endpoint verifying both Module Entitlement AND Permission Authorization
 */
router.get(
  '/inventory-check',
  requireAuth,
  requireTenantAccess,
  requireModule('inventory'),
  requirePermission(Permissions.INVENTORY_READ),
  (_req: Request, res: Response) => {
    ResponseFormatter.success(res, { access: 'granted', scope: 'INVENTORY_AUTHORIZED' });
  }
);

export default router;

