import { Router } from 'express';
import { createGoodsReceipt, listGoodsReceipts } from '../../controllers/goods-receipt.controller';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import {
  createPurchaseOrder,
  listPurchaseOrders,
  getPurchaseOrder,
  updatePurchaseOrder,
  confirmPurchaseOrder,
  cancelPurchaseOrder,
} from '../../controllers/purchase-order.controller';

const router = Router();

// Apply authentication and strict multi-tenant isolation to all routes
router.use(requireAuth, requireTenantAccess);

router.post('/:id/receipts', requireModule('purchases'), requireModule('inventory'),
  requirePermission('purchase_orders.read', 'purchase_orders.update', 'inventory.create'), createGoodsReceipt);
router.get('/:id/receipts', requireModule('purchases'), requireModule('inventory'),
  requirePermission('purchase_orders.read', 'inventory.read'), listGoodsReceipts);

// =============================================
// Purchase Orders: /api/v1/purchase-orders
// =============================================

router.get(
  '/',
  requireModule('purchases'),
  requirePermission('purchase_orders.read'),
  listPurchaseOrders,
);

router.post(
  '/',
  requireModule('purchases'),
  requirePermission('purchase_orders.create'),
  createPurchaseOrder,
);

router.get(
  '/:id',
  requireModule('purchases'),
  requirePermission('purchase_orders.read'),
  getPurchaseOrder,
);

router.patch(
  '/:id',
  requireModule('purchases'),
  requirePermission('purchase_orders.update'),
  updatePurchaseOrder,
);

router.post(
  '/:id/confirm',
  requireModule('purchases'),
  requirePermission('purchase_orders.confirm'),
  confirmPurchaseOrder,
);

router.post(
  '/:id/cancel',
  requireModule('purchases'),
  requirePermission('purchase_orders.cancel'),
  cancelPurchaseOrder,
);

export default router;

