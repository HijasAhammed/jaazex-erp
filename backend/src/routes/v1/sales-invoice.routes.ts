import { Router } from 'express';
import { requireAuth, requireTenantAccess, requireModule, requirePermission } from '../../middleware/auth.middleware';
import {
  createSalesInvoice,
  listSalesInvoices,
  getSalesInvoice,
  updateSalesInvoice,
  finalizeSalesInvoice,
  cancelSalesInvoice,
  getInvoicePdf,
} from '../../controllers/sales.controller';

const router = Router();

// Apply auth and tenant isolation to all routes
router.use(requireAuth, requireTenantAccess);

// =============================================
// Sales Invoices: /api/v1/invoices
// =============================================

router.get(
  '/',
  requireModule('invoices'),
  requirePermission('invoices.read'),
  listSalesInvoices
);

router.post(
  '/',
  requireModule('invoices'),
  requirePermission('invoices.create'),
  createSalesInvoice
);

router.get(
  '/:id',
  requireModule('invoices'),
  requirePermission('invoices.read'),
  getSalesInvoice
);

router.patch(
  '/:id',
  requireModule('invoices'),
  requirePermission('invoices.update'),
  updateSalesInvoice
);

router.post(
  '/:id/finalize',
  requireModule('invoices'),
  requirePermission('invoices.update'),
  finalizeSalesInvoice
);

router.post(
  '/:id/cancel',
  requireModule('invoices'),
  requirePermission('invoices.delete'),
  cancelSalesInvoice
);

router.get(
  '/:id/pdf',
  requireModule('invoices'),
  requirePermission('invoices.read'),
  getInvoicePdf
);

export default router;

