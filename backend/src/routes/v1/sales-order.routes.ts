import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import {
  createSalesOrder,
  listSalesOrders,
  getSalesOrder,
  updateSalesOrder,
  confirmSalesOrder,
  cancelSalesOrder,
} from '../../controllers/sales.controller';

const router = Router();

// Apply auth and tenant isolation to all routes
router.use(requireAuth, requireTenantAccess);

// =============================================
// Sales Orders: /api/v1/sales-orders
// =============================================

router.get(
  '/',
  requireModule('sales'),
  requirePermission('sales.read'),
  listSalesOrders
);

router.post(
  '/',
  requireModule('sales'),
  requirePermission('sales.create'),
  createSalesOrder
);

router.get(
  '/:id',
  requireModule('sales'),
  requirePermission('sales.read'),
  getSalesOrder
);

router.patch(
  '/:id',
  requireModule('sales'),
  requirePermission('sales.update'),
  updateSalesOrder
);

router.post(
  '/:id/confirm',
  requireModule('sales'),
  requirePermission('sales.update'),
  confirmSalesOrder
);

router.post(
  '/:id/cancel',
  requireModule('sales'),
  requirePermission('sales.delete'),
  cancelSalesOrder
);

export default router;

