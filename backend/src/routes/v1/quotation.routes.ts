import { Router } from 'express';
import {
  requireAuth,
  requireTenantAccess,
  requireModule,
  requirePermission,
} from '../../middleware/auth.middleware';
import { QuotationController } from '../../controllers/quotation.controller';

const router = Router();

// Apply auth and tenant isolation to all quotation routes
router.use(requireAuth, requireTenantAccess);

router.get(
  '/',
  requireModule('sales'),
  requirePermission('sales.read'),
  QuotationController.listQuotations
);

router.post(
  '/',
  requireModule('sales'),
  requirePermission('sales.create'),
  QuotationController.createQuotation
);

router.get(
  '/:id',
  requireModule('sales'),
  requirePermission('sales.read'),
  QuotationController.getQuotation
);

router.patch(
  '/:id',
  requireModule('sales'),
  requirePermission('sales.update'),
  QuotationController.updateQuotation
);

router.post(
  '/:id/convert',
  requireModule('sales'),
  requirePermission('sales.create', 'sales.update'),
  QuotationController.convertToSalesOrder
);

export default router;

