import { Router } from 'express';
import {
  requireAuth,
  requireTenantAccess,
  requireModule,
  requirePermission,
} from '../../middleware/auth.middleware';
import {AccountsPayableService,accountsPayableQuery} from '../../services/accounts-payable.service';
import {ResponseFormatter} from '../../utils/api-response';
import {AppError} from '../../utils/app-error';
import { getFinancialSummary } from '../../controllers/dashboard.controller';

const router = Router();

// Apply auth and tenant isolation to all routes
router.use(requireAuth, requireTenantAccess);

// =============================================
// Dashboard: /api/v1/dashboard/financial-summary
// =============================================
router.get(
  '/financial-summary',
  requireModule('invoices'),
  requireModule('payments'),
  requirePermission('invoices.read', 'payments.read'),
  getFinancialSummary
);

router.get('/accounts-payable',requireModule('purchases'),requirePermission('supplier_invoices.read','supplier_payments.read'),async(req,res,next)=>{try{if(req.user!.role==='SUPER_ADMIN')throw AppError.forbidden('Payables reports require a customer tenant account','TENANT_ACCOUNT_REQUIRED');ResponseFormatter.success(res,await AccountsPayableService.report(req.company!.id,accountsPayableQuery.parse(req.query)));}catch(e){next(e);}});
export default router;

