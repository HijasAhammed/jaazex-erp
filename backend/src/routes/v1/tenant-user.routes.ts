import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission, requireRole } from '../../middleware/auth.middleware';
import { TenantUserService } from '../../services/tenant-user.service';
import { createTenantUserSchema, updateTenantUserSchema, listTenantUsersSchema, tenantUserId } from '../../validators/tenant-user.validator';
import { ResponseFormatter } from '../../utils/api-response';
import { Permissions } from '../../constants/permissions';
import { Roles } from '../../constants/roles';

const router = Router();
router.use(requireAuth, requireTenantAccess, requireModule('users'));
router.get('/', requirePermission(Permissions.USERS_READ), async (req, res, next) => {
  try {
    const result = await TenantUserService.list(req.company!.id, listTenantUsersSchema.parse(req.query));
    ResponseFormatter.success(res, result.users, undefined, 200, result.meta);
  } catch (error) { next(error); }
});
router.get('/roles', requirePermission(Permissions.USERS_READ), async (req, res, next) => {
  try { ResponseFormatter.success(res, await TenantUserService.roles(req.user!)); } catch (error) { next(error); }
});
router.post('/', requireRole(Roles.COMPANY_ADMIN), requirePermission(Permissions.USERS_CREATE), async (req, res, next) => {
  try { ResponseFormatter.success(res, await TenantUserService.create(req.user!, createTenantUserSchema.parse(req.body)), 'User created', 201); }
  catch (error) { next(error); }
});
router.patch('/:id', requireRole(Roles.COMPANY_ADMIN), requirePermission(Permissions.USERS_UPDATE), async (req, res, next) => {
  try { ResponseFormatter.success(res, await TenantUserService.update(req.user!, tenantUserId.parse(req.params.id), updateTenantUserSchema.parse(req.body)), 'User updated'); }
  catch (error) { next(error); }
});
export default router;
