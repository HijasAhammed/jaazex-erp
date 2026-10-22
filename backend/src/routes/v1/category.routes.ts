import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { CategoryController } from '../../controllers/category.controller';

const router = Router();

router.use(requireAuth);
router.use(requireTenantAccess);
router.use(requireModule('products'));

router.post('/', requirePermission(Permissions.CATEGORIES_CREATE), CategoryController.createCategory);
router.get('/', requirePermission(Permissions.CATEGORIES_READ), CategoryController.listCategories);
router.get('/:id', requirePermission(Permissions.CATEGORIES_READ), CategoryController.getCategoryById);
router.patch('/:id', requirePermission(Permissions.CATEGORIES_UPDATE), CategoryController.updateCategory);
router.delete('/:id', requirePermission(Permissions.CATEGORIES_DELETE), CategoryController.deactivateCategory);

export default router;

