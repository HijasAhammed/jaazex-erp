import { Router } from 'express';
import {
  requireAuth,
  requireTenantAccess,
  requirePermission,
  requireModule,
} from '../../middleware/auth.middleware';
import { Permissions } from '../../constants/permissions';
import { requireReportTenant } from '../../middleware/report.middleware';
import { AccountingController } from '../../controllers/accounting.controller';
import { FinancialReportController } from '../../controllers/financial-report.controller';

const router = Router();

// Apply base tenant isolation and authentication
router.use(requireAuth);
router.use(requireTenantAccess);
// Accounting is an Enterprise entitlement; permissions alone never bypass it.
router.use(requireModule('accounts'));

// ==========================================
// Chart of Accounts Routes
// ==========================================
router.get(
  '/accounts',
  requirePermission(Permissions.ACCOUNTING_READ),
  AccountingController.listAccounts
);

router.get(
  '/accounts/:id',
  requirePermission(Permissions.ACCOUNTING_READ),
  AccountingController.getAccount
);

router.post(
  '/accounts',
  requirePermission(Permissions.ACCOUNTING_CREATE),
  AccountingController.createAccount
);

router.patch(
  '/accounts/:id',
  requirePermission(Permissions.ACCOUNTING_UPDATE),
  AccountingController.updateAccount
);

// ==========================================
// General Ledger & Journal Entries Routes
// ==========================================
router.get(
  '/journals',
  requirePermission(Permissions.ACCOUNTING_READ),
  AccountingController.listJournalEntries
);

router.get(
  '/journals/:id',
  requirePermission(Permissions.ACCOUNTING_READ),
  AccountingController.getJournalEntry
);

router.post(
  '/journals',
  requirePermission(Permissions.ACCOUNTING_CREATE),
  AccountingController.createJournalEntry
);

router.patch(
  '/journals/:id',
  requirePermission(Permissions.ACCOUNTING_UPDATE),
  AccountingController.updateJournalEntry
);

router.post(
  '/journals/:id/post',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.postJournalEntry
);

// ==========================================
// Task 6B-1: Accounting Periods Routes
// ==========================================
router.get(
  '/periods',
  requirePermission(Permissions.ACCOUNTING_READ),
  AccountingController.listAccountingPeriods
);

router.post(
  '/periods',
  requirePermission(Permissions.ACCOUNTING_CREATE),
  AccountingController.createAccountingPeriod
);

router.post(
  '/periods/:id/close',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.closeAccountingPeriod
);

// ==========================================
// Task 6B-1 & 6B-2: Account Mappings Routes
// ==========================================
router.get(
  '/mappings',
  requirePermission(Permissions.ACCOUNTING_READ),
  AccountingController.getAccountMappings
);

router.put(
  '/mappings',
  requirePermission(Permissions.ACCOUNTING_UPDATE),
  AccountingController.updateAccountMappings
);

// ==========================================
// Task 6B-1 & 6B-2: Subledger Posting Routes
// ==========================================
router.post(
  '/post/sales-invoices/:id',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.postSalesInvoice
);

router.post(
  '/post/customer-payments/:id',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.postCustomerPayment
);

router.post(
  '/post/supplier-bills/:id',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.postSupplierBill
);

router.post(
  '/post/supplier-payments/:id',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.postSupplierPayment
);

router.post(
  '/post/expenses/:id',
  requirePermission(Permissions.ACCOUNTING_POST),
  AccountingController.postExpense
);

// ==========================================
// Task 7: Financial Statements & Reports Routes
// ==========================================
router.get(
  '/reports/trial-balance',
  requireReportTenant,
  requireModule('reports'),
  requirePermission(Permissions.REPORTS_READ, Permissions.ACCOUNTING_READ),
  FinancialReportController.getTrialBalance
);

router.get(
  '/reports/profit-loss',
  requireReportTenant,
  requireModule('reports'),
  requirePermission(Permissions.REPORTS_READ, Permissions.ACCOUNTING_READ),
  FinancialReportController.getProfitAndLoss
);

router.get(
  '/reports/balance-sheet',
  requireReportTenant,
  requireModule('reports'),
  requirePermission(Permissions.REPORTS_READ, Permissions.ACCOUNTING_READ),
  FinancialReportController.getBalanceSheet
);

export default router;
