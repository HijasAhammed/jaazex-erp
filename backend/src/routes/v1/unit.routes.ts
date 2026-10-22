import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { UnitController } from '../../controllers/unit.controller';

const router = Router();

router.use(requireAuth);
router.use(requireTenantAccess);
router.use(requireModule('products'));

router.post('/', requirePermission(Permissions.UNITS_CREATE), UnitController.createUnit);
router.get('/', requirePermission(Permissions.UNITS_READ), UnitController.listUnits);
router.get('/:id', requirePermission(Permissions.UNITS_READ), UnitController.getUnitById);
router.patch('/:id', requirePermission(Permissions.UNITS_UPDATE), UnitController.updateUnit);
router.delete('/:id', requirePermission(Permissions.UNITS_DELETE), UnitController.deactivateUnit);

export default router;

