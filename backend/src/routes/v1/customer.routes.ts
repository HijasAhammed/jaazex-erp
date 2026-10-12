import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { CustomerController } from '../../controllers/customer.controller';

const router = Router();

// Protect all customer routes: verified auth + active tenant + module entitlement
router.use(requireAuth);
router.use(requireTenantAccess);
router.use(requireModule('customers'));

router.post('/', requirePermission(Permissions.CUSTOMERS_CREATE), CustomerController.createCustomer);
router.get('/', requirePermission(Permissions.CUSTOMERS_READ), CustomerController.listCustomers);
router.get('/:id', requirePermission(Permissions.CUSTOMERS_READ), CustomerController.getCustomerById);
router.patch('/:id', requirePermission(Permissions.CUSTOMERS_UPDATE), CustomerController.updateCustomer);
router.delete('/:id', requirePermission(Permissions.CUSTOMERS_DELETE), CustomerController.deactivateCustomer);

export default router;

