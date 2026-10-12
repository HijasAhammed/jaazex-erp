import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import {
  getTaxConfig,
  updateTaxConfig,
  listTaxCategories,
  createTaxCategory,
  calculateTax,
} from '../../controllers/tax.controller';

const router = Router();

// Apply auth and tenant isolation to all routes
router.use(requireAuth, requireTenantAccess);

// =============================================
// Tax Engine API: /api/v1/tax
// =============================================

router.get(
  '/config',
  requireModule('settings'),
  requirePermission('settings.manage'),
  getTaxConfig
);

router.patch(
  '/config',
  requireModule('settings'),
  requirePermission('settings.manage'),
  updateTaxConfig
);

router.get(
  '/categories',
  requireModule('settings'),
  listTaxCategories
);

router.post(
  '/categories',
  requireModule('settings'),
  requirePermission('settings.manage'),
  createTaxCategory
);

router.post(
  '/calculate',
  requireModule('invoices'),
  requirePermission('invoices.read'),
  calculateTax
);

export default router;

