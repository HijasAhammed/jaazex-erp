import { Router } from 'express';
import { InventoryController } from '../../controllers/inventory.controller';
import {
  requireAuth,
  requireTenantAccess,
  requireModule,
  requirePermission,
} from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';

const router = Router();

router.use(requireAuth, requireTenantAccess, requireModule('inventory'));

router.get(
  '/',
  requirePermission(Permissions.INVENTORY_READ),
  InventoryController.getSummary
);

router.post(
  '/opening-stock',
  requirePermission(Permissions.INVENTORY_CREATE),
  InventoryController.createOpeningStock
);

router.post(
  '/receipt',
  requirePermission(Permissions.INVENTORY_CREATE),
  InventoryController.createReceipt
);

router.post(
  '/issue',
  requirePermission(Permissions.INVENTORY_CREATE),
  InventoryController.createIssue
);

router.post(
  '/adjustment',
  requirePermission(Permissions.INVENTORY_ADJUST),
  InventoryController.createAdjustment
);

router.post(
  '/transfers',
  requirePermission(Permissions.INVENTORY_TRANSFER),
  InventoryController.createTransfer
);

router.get(
  '/transfers',
  requirePermission(Permissions.INVENTORY_READ),
  InventoryController.getTransfers
);

router.get(
  '/transfers/:id',
  requirePermission(Permissions.INVENTORY_READ),
  InventoryController.getTransferById
);

router.get(
  '/movements',
  requirePermission(Permissions.STOCK_MOVEMENTS_READ),
  InventoryController.getMovements
);

export default router;
