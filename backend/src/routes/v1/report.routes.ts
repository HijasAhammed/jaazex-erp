import { Router } from 'express';
import {
  requireAuth,
  requireTenantAccess,
  requireModule,
  requirePermission,
} from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { ReportController } from '../../controllers/report.controller';
import { requireReportTenant } from '../../middleware/report.middleware';
import { purchasingReportQuerySchema, inventoryReportQuerySchema } from '../../validators/report.validator';

const router = Router();

// Apply auth, tenant isolation and reports module requirement to all routes
router.use(requireAuth, requireTenantAccess, requireReportTenant, requireModule('reports'), requirePermission(Permissions.REPORTS_READ));

// Sales report: requires reports.read and invoices.read
router.get(
  '/sales',
  requireModule('invoices'),
  requireModule('payments'),
  requirePermission(Permissions.INVOICES_READ, Permissions.PAYMENTS_READ),
  ReportController.getSalesReport
);

// Purchasing report: requires reports.read and purchases module
router.get(
  '/purchasing',
  requireModule('purchases'),
  (req, res, next) => {
    try {
      const { type } = purchasingReportQuerySchema.parse(req.query);
      const permissions = type === 'supplier_bills' ? [Permissions.SUPPLIER_INVOICES_READ]
        : type === 'supplier_payments' ? [Permissions.SUPPLIER_PAYMENTS_READ, Permissions.SUPPLIER_INVOICES_READ]
        : [Permissions.PURCHASE_ORDERS_READ];
      requirePermission(...permissions)(req, res, next);
    } catch (error) { next(error); }
  },
  ReportController.getPurchasingReport
);

// Inventory report: requires reports.read and inventory module
router.get(
  '/inventory',
  requireModule('inventory'),
  requirePermission(Permissions.REPORTS_READ, Permissions.INVENTORY_READ),
  (req, res, next) => {
    try {
      if (inventoryReportQuerySchema.parse(req.query).type === 'movements') {
        requirePermission(Permissions.STOCK_MOVEMENTS_READ)(req, res, next);
      } else next();
    } catch (error) { next(error); }
  },
  ReportController.getInventoryReport
);

// Tax summary report: requires reports.read and invoices module
router.get(
  '/tax-summary',
  requireModule('invoices'),
  requirePermission(Permissions.INVOICES_READ, Permissions.TAX_READ),
  ReportController.getTaxSummaryReport
);

export default router;

