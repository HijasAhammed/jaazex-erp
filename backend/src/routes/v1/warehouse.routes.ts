import { Router } from 'express';
import { WarehouseController } from '../../controllers/warehouse.controller';
import {
  requireAuth,
  requireTenantAccess,
  requireModule,
  requirePermission,
} from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';

const router = Router();

router.use(requireAuth, requireTenantAccess, requireModule('inventory'));

router.post(
  '/',
  requirePermission(Permissions.WAREHOUSES_CREATE),
  WarehouseController.createWarehouse
);

router.get(
  '/',
  requirePermission(Permissions.WAREHOUSES_READ),
  WarehouseController.getWarehouses
);

router.get(
  '/:id',
  requirePermission(Permissions.WAREHOUSES_READ),
  WarehouseController.getWarehouseById
);

router.patch(
  '/:id',
  requirePermission(Permissions.WAREHOUSES_UPDATE),
  WarehouseController.updateWarehouse
);

router.delete(
  '/:id',
  requirePermission(Permissions.WAREHOUSES_DELETE),
  WarehouseController.deactivateWarehouse
);

router.post(
  '/:warehouseId/locations',
  requirePermission(Permissions.WAREHOUSES_CREATE),
  WarehouseController.createLocation
);

router.get(
  '/:warehouseId/locations',
  requirePermission(Permissions.WAREHOUSES_READ),
  WarehouseController.getLocations
);

export default router;
