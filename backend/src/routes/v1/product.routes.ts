import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { ProductController } from '../../controllers/product.controller';

const router = Router();

router.use(requireAuth);
router.use(requireTenantAccess);
router.use(requireModule('products'));

router.post('/', requirePermission(Permissions.PRODUCTS_CREATE), ProductController.createProduct);
router.get('/', requirePermission(Permissions.PRODUCTS_READ), ProductController.listProducts);
router.get('/:id', requirePermission(Permissions.PRODUCTS_READ), ProductController.getProductById);
router.patch('/:id', requirePermission(Permissions.PRODUCTS_UPDATE), ProductController.updateProduct);
router.delete('/:id', requirePermission(Permissions.PRODUCTS_DELETE), ProductController.deactivateProduct);

export default router;

