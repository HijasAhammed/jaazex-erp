import { Request, Response, NextFunction } from 'express';
import { AccountingService } from '../services/accounting.service';
import {
  createAccountSchema,
  updateAccountSchema,
  accountQuerySchema,
  createJournalEntrySchema,
  updateJournalEntrySchema,
  journalEntryQuerySchema,
  createAccountingPeriodSchema,
  updateCompanyAccountMappingsSchema,
  postDocumentToLedgerSchema,
} from '../validators/accounting.validator';
import { ResponseFormatter } from '../utils/api-response';

export class AccountingController {
  // ==========================================
  // CHART OF ACCOUNTS
  // ==========================================

  static async listAccounts(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const query = accountQuerySchema.parse(req.query);
      const accounts = await AccountingService.listAccounts(companyId, query);
      return ResponseFormatter.success(res, accounts);
    } catch (error) {
      next(error);
    }
  }

  static async getAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const accountId = req.params.id;
      const account = await AccountingService.getAccount(companyId, accountId);
      return ResponseFormatter.success(res, account);
    } catch (error) {
      next(error);
    }
  }

  static async createAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const input = createAccountSchema.parse(req.body);
      const account = await AccountingService.createAccount(companyId, actorId, input);
      return ResponseFormatter.success(res, account, 'Account created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async updateAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const accountId = req.params.id;
      const input = updateAccountSchema.parse(req.body);
      const account = await AccountingService.updateAccount(companyId, actorId, accountId, input);
      return ResponseFormatter.success(res, account, 'Account updated successfully');
    } catch (error) {
      next(error);
    }
  }

  // ==========================================
  // GENERAL LEDGER & JOURNAL ENTRIES
  // ==========================================

  static async listJournalEntries(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const query = journalEntryQuerySchema.parse(req.query);
      const result = await AccountingService.listJournalEntries(companyId, query);
      return ResponseFormatter.success(
        res,
        result.entries,
        'Journal entries retrieved',
        200,
        result.meta
      );
    } catch (error) {
      next(error);
    }
  }

  static async getJournalEntry(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const id = req.params.id;
      const entry = await AccountingService.getJournalEntry(companyId, id);
      return ResponseFormatter.success(res, entry);
    } catch (error) {
      next(error);
    }
  }

  static async createJournalEntry(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const input = createJournalEntrySchema.parse(req.body);
      const entry = await AccountingService.createJournalEntry(companyId, actorId, input);
      const isReplay = (entry as any).replayed;
      return ResponseFormatter.success(
        res,
        entry,
        isReplay ? 'Journal entry retrieved (replayed)' : 'Journal entry created',
        isReplay ? 200 : 201
      );
    } catch (error) {
      next(error);
    }
  }

  static async updateJournalEntry(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const id = req.params.id;
      const input = updateJournalEntrySchema.parse(req.body);
      const entry = await AccountingService.updateJournalEntry(companyId, actorId, id, input);
      return ResponseFormatter.success(res, entry, 'Journal entry updated');
    } catch (error) {
      next(error);
    }
  }

  static async postJournalEntry(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const id = req.params.id;
      const entry = await AccountingService.postJournalEntry(companyId, actorId, id);
      const isReplay = (entry as any).replayed;
      return ResponseFormatter.success(
        res,
        entry,
        isReplay ? 'Journal entry already posted (replayed)' : 'Journal entry posted successfully'
      );
    } catch (error) {
      next(error);
    }
  }

  // ==========================================
  // TASK 6B-1: ACCOUNTING PERIODS
  // ==========================================

  static async listAccountingPeriods(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const periods = await AccountingService.listAccountingPeriods(companyId);
      return ResponseFormatter.success(res, periods);
    } catch (error) {
      next(error);
    }
  }

  static async createAccountingPeriod(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const input = createAccountingPeriodSchema.parse(req.body);
      const period = await AccountingService.createAccountingPeriod(companyId, actorId, input);
      return ResponseFormatter.success(res, period, 'Accounting period created successfully', 201);
    } catch (error) {
      next(error);
    }
  }

  static async closeAccountingPeriod(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const id = req.params.id;
      const period = await AccountingService.closeAccountingPeriod(companyId, actorId, id);
      return ResponseFormatter.success(res, period, 'Accounting period closed successfully');
    } catch (error) {
      next(error);
    }
  }

  // ==========================================
  // TASK 6B-1 & 6B-2: ACCOUNT MAPPINGS
  // ==========================================

  static async getAccountMappings(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const mappings = await AccountingService.getAccountMappings(companyId);
      return ResponseFormatter.success(res, mappings);
    } catch (error) {
      next(error);
    }
  }

  static async updateAccountMappings(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const input = updateCompanyAccountMappingsSchema.parse(req.body);
      const mappings = await AccountingService.updateAccountMappings(companyId, actorId, input);
      return ResponseFormatter.success(res, mappings, 'Account mappings updated successfully');
    } catch (error) {
      next(error);
    }
  }

  // ==========================================
  // TASK 6B-1 & 6B-2: DOCUMENT POSTING
  // ==========================================

  static async postSalesInvoice(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const invoiceId = req.params.id;
      const input = postDocumentToLedgerSchema.parse(req.body || {});
      const result = await AccountingService.postSalesInvoiceToLedger(
        companyId,
        actorId,
        invoiceId,
        input.requestId
      );
      return ResponseFormatter.success(
        res,
        result.journal,
        result.replayed ? 'Sales invoice already posted to ledger' : 'Sales invoice posted to General Ledger successfully',
        result.replayed ? 200 : 201
      );
    } catch (error) {
      next(error);
    }
  }

  static async postCustomerPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const paymentId = req.params.id;
      const input = postDocumentToLedgerSchema.parse(req.body || {});
      const result = await AccountingService.postCustomerPaymentToLedger(
        companyId,
        actorId,
        paymentId,
        input.requestId
      );
      return ResponseFormatter.success(
        res,
        result.journal,
        result.replayed ? 'Customer payment already posted to ledger' : 'Customer payment posted to General Ledger successfully',
        result.replayed ? 200 : 201
      );
    } catch (error) {
      next(error);
    }
  }

  static async postSupplierBill(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const billId = req.params.id;
      const input = postDocumentToLedgerSchema.parse(req.body || {});
      const result = await AccountingService.postSupplierBillToLedger(
        companyId,
        actorId,
        billId,
        input.requestId
      );
      return ResponseFormatter.success(
        res,
        result.journal,
        result.replayed ? 'Supplier bill already posted to ledger' : 'Supplier bill posted to General Ledger successfully',
        result.replayed ? 200 : 201
      );
    } catch (error) {
      next(error);
    }
  }

  static async postSupplierPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const actorId = req.user!.id;
      const paymentId = req.params.id;
      const input = postDocumentToLedgerSchema.parse(req.body || {});
      const result = await AccountingService.postSupplierPaymentToLedger(
        companyId,
        actorId,
        paymentId,
        input.requestId
      );
      return ResponseFormatter.success(
        res,
        result.journal,
        result.replayed ? 'Supplier payment already posted to ledger' : 'Supplier payment posted to General Ledger successfully',
        result.replayed ? 200 : 201
      );
    } catch (error) {
      next(error);
    }
  }

  static async postExpense(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const expenseId = req.params.id;
      await AccountingService.postExpenseToLedger(companyId, expenseId);
      return ResponseFormatter.success(res, null, 'Expense posted to General Ledger');
    } catch (error) {
      next(error);
    }
  }
}
