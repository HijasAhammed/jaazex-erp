import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { SupplierController } from '../../controllers/supplier.controller';

const router = Router();

router.use(requireAuth);
router.use(requireTenantAccess);
router.use(requireModule('suppliers'));

router.post('/', requirePermission(Permissions.SUPPLIERS_CREATE), SupplierController.createSupplier);
router.get('/', requirePermission(Permissions.SUPPLIERS_READ), SupplierController.listSuppliers);
router.get('/:id', requirePermission(Permissions.SUPPLIERS_READ), SupplierController.getSupplierById);
router.patch('/:id', requirePermission(Permissions.SUPPLIERS_UPDATE), SupplierController.updateSupplier);
router.delete('/:id', requirePermission(Permissions.SUPPLIERS_DELETE), SupplierController.deactivateSupplier);

export default router;

