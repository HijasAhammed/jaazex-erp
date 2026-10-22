import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import {
  recordPayment,
  listPayments,
  getPayment,
  getCustomerTransactions,
} from '../../controllers/sales.controller';

const router = Router();

// Apply auth and tenant isolation to all routes
router.use(requireAuth, requireTenantAccess);

// =============================================
// Customer Payments: /api/v1/payments
// =============================================

router.get(
  '/',
  requireModule('payments'),
  requirePermission('payments.read'),
  listPayments
);

router.post(
  '/',
  requireModule('payments'),
  requirePermission('payments.create'),
  recordPayment
);

router.get(
  '/customers/:customerId/transactions',
  requireModule('payments'),
  requirePermission('payments.read'),
  getCustomerTransactions
);

router.get(
  '/:id',
  requireModule('payments'),
  requirePermission('payments.read'),
  getPayment
);

export default router;

