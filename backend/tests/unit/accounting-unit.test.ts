import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AccountingService } from '../../src/services/accounting.service';
import { prisma } from '../../src/config/database';
import { AppError } from '../../src/utils/app-error';
import { assertAccountingAudit } from './helpers/accounting-audit';

// Mock database without touching PostgreSQL
vi.mock('../../src/config/database', () => ({
  prisma: {
    $transaction: vi.fn((callback) => callback(prisma)),
    account: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    journalEntry: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    journalLine: {
      findFirst: vi.fn(),
      deleteMany: vi.fn(),
    },
    accountingPeriod: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    companyAccountMapping: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    salesInvoice: {
      findFirst: vi.fn(),
    },
    customerPayment: {
      findFirst: vi.fn(),
    },
    supplierInvoice: {
      findFirst: vi.fn(),
    },
    supplierPayment: {
      findFirst: vi.fn(),
    },
    company: {
      findUnique: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
}));

vi.mock('../../src/services/tenant-sequence.service', () => ({
  TenantSequenceService: {
    generateCode: vi.fn().mockResolvedValue('JZX-JRN-000001'),
  },
}));

describe('AccountingService (Task 6A, 6B-1 & 6B-2 Offline Unit Tests)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const actorId = '33333333-3333-3333-3333-333333333333';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.company.findUnique).mockResolvedValue({ id: companyId, currency: 'INR', status: 'ACTIVE' } as any);
    vi.mocked(prisma.account.findMany).mockImplementation(async (args: any) =>
      args.where.id.in.map((id: string) => ({ id, companyId, isActive: true, isGroup: false })));
    vi.mocked(prisma.auditLog.create).mockImplementation(async (args) => {
      assertAccountingAudit(args);
      return { id: 'synthetic-audit', ...args.data } as any;
    });
  });

  describe('Chart of Accounts & Journal Basics', () => {
    it('creates a new account successfully', async () => {
      (prisma.account.findFirst as any).mockResolvedValue(null);
      (prisma.account.create as any).mockImplementation(({ data }: any) => ({
        id: 'acc-1',
        ...data,
      }));

      const result = await AccountingService.createAccount(companyId, actorId, {
        code: '1000',
        name: 'Cash on Hand',
        type: 'ASSET',
        isGroup: false,
        isActive: true,
      });

      expect(result.code).toBe('1000');
      expect(result.name).toBe('Cash on Hand');
    });

    it('rejects duplicate account code within same company', async () => {
      (prisma.account.findFirst as any).mockResolvedValue({ id: 'acc-existing', code: '1000' });

      await expect(
        AccountingService.createAccount(companyId, actorId, {
          code: '1000',
          name: 'Petty Cash',
          type: 'ASSET',
          isGroup: false,
          isActive: true,
        })
      ).rejects.toThrow(AppError);
    });

    it('prevents modifying account type if used in posted journal entries', async () => {
      (prisma.account.findFirst as any).mockResolvedValue({
        id: 'acc-1',
        companyId,
        code: '1000',
        name: 'Cash',
        type: 'ASSET',
        isGroup: false,
      });
      (prisma.journalLine.findFirst as any).mockResolvedValue({ id: 'line-1' });

      await expect(
        AccountingService.updateAccount(companyId, actorId, 'acc-1', {
          type: 'LIABILITY',
        })
      ).rejects.toThrow('Cannot change account type because it is already used in posted journal entries');
    });
  });

  describe('Accounting Period Controls', () => {
    it('creates an accounting period without overlap', async () => {
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue(null);
      (prisma.accountingPeriod.create as any).mockImplementation(({ data }: any) => ({
        id: 'p-1',
        ...data,
      }));

      const period = await AccountingService.createAccountingPeriod(companyId, actorId, {
        name: 'October 2026',
        startDate: '2026-10-01',
        endDate: '2026-10-31',
      });

      expect(period.name).toBe('October 2026');
    });

    it('rejects journal posting when entry date falls in a closed period', async () => {
      (prisma.company.findUnique as any).mockResolvedValue({ id: companyId, currency: 'INR', status: 'ACTIVE' });
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue({
        id: 'p-closed',
        name: 'September 2026',
        status: 'CLOSED',
      });

      await expect(
        AccountingService.createJournalEntry(companyId, actorId, {
          entryDate: '2026-09-15',
          description: 'Late adjustment',
          status: 'POSTED',
          lines: [
            { accountId: '11111111-1111-1111-1111-111111111111', debit: 100, credit: 0 },
            { accountId: '22222222-2222-2222-2222-222222222222', debit: 0, credit: 100 },
          ],
        })
      ).rejects.toThrow('falls within closed accounting period');
    });
  });

  describe('Sales Invoice & Customer Payment Posting', () => {
    it('posts finalized sales invoice to General Ledger with tax breakdown', async () => {
      (prisma.journalEntry.findFirst as any).mockResolvedValue(null);
      (prisma.salesInvoice.findFirst as any).mockResolvedValue({
        id: 'inv-123',
        companyId,
        invoiceNumber: 'JZX-INV-000001',
        status: 'FINALIZED',
        currency: 'INR',
        invoiceDate: new Date('2026-10-15'),
        totalAmount: 1180,
        totalTax: 180,
        customer: { name: 'Acme Corp' },
      });
      (prisma.companyAccountMapping.findUnique as any).mockResolvedValue({
        accountsReceivableId: 'ar-acc-id',
        salesRevenueId: 'rev-acc-id',
        outputTaxLiabilityId: 'tax-acc-id',
        defaultBankAccountId: 'bank-acc-id',
      });
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue(null);
      (prisma.journalEntry.create as any).mockImplementation(({ data }: any) => ({
        id: 'jrn-inv-1',
        ...data,
      }));

      const res = await AccountingService.postSalesInvoiceToLedger(companyId, actorId, 'inv-123');

      expect(res.replayed).toBe(false);
      expect(Number(res.journal.totalDebit)).toBe(1180);
      expect(Number(res.journal.totalCredit)).toBe(1180);
      expect(res.journal.sourceType).toBe('SALES_INVOICE');
    });

    it('posts customer payment to General Ledger debiting Bank and crediting Accounts Receivable', async () => {
      (prisma.journalEntry.findFirst as any).mockResolvedValue(null);
      (prisma.customerPayment.findFirst as any).mockResolvedValue({
        id: 'pay-456',
        companyId,
        paymentNumber: 'JZX-PAY-000001',
        paymentDate: new Date('2026-10-16'),
        amount: 1180,
        currency: 'INR',
        paymentMethod: 'BANK_TRANSFER',
        referenceNumber: 'UTR998811',
        customer: { name: 'Acme Corp' },
        salesInvoice: { invoiceNumber: 'JZX-INV-000001' },
      });
      (prisma.companyAccountMapping.findUnique as any).mockResolvedValue({
        accountsReceivableId: 'ar-acc-id',
        salesRevenueId: 'rev-acc-id',
        outputTaxLiabilityId: 'tax-acc-id',
        defaultBankAccountId: 'bank-acc-id',
      });
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue(null);
      (prisma.journalEntry.create as any).mockImplementation(({ data }: any) => ({
        id: 'jrn-pay-1',
        ...data,
      }));

      const res = await AccountingService.postCustomerPaymentToLedger(companyId, actorId, 'pay-456');

      expect(res.replayed).toBe(false);
      expect(Number(res.journal.totalDebit)).toBe(1180);
      expect(Number(res.journal.totalCredit)).toBe(1180);
      expect(res.journal.sourceType).toBe('CUSTOMER_PAYMENT');
    });
  });

  describe('Supplier Bill & Payment Posting (Task 6B-2)', () => {
    const billId = 'sinv-789';
    const supplierPaymentId = 'spay-101';

    it('posts zero-tax supplier bill to ledger correctly', async () => {
      (prisma.journalEntry.findFirst as any).mockResolvedValue(null);
      (prisma.supplierInvoice.findFirst as any).mockResolvedValue({
        id: billId,
        companyId,
        internalRefNumber: 'JZX-SINV-000001',
        supplierInvoiceNumber: 'INV-SUP-998',
        status: 'FINALIZED',
        currency: 'INR',
        invoiceDate: new Date('2026-10-18'),
        totalAmount: 2000,
        totalTax: 0,
        supplier: { name: 'Steel Works Ltd' },
      });
      (prisma.companyAccountMapping.findUnique as any).mockResolvedValue({
        accountsPayableId: 'ap-acc-id',
        inventoryClearingAccountId: 'inv-clear-id',
      });
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue(null);
      (prisma.journalEntry.create as any).mockImplementation(({ data }: any) => ({
        id: 'jrn-bill-1',
        ...data,
      }));

      const res = await AccountingService.postSupplierBillToLedger(companyId, actorId, billId);

      expect(res.replayed).toBe(false);
      expect(Number(res.journal.totalDebit)).toBe(2000);
      expect(Number(res.journal.totalCredit)).toBe(2000);
      expect(res.journal.sourceType).toBe('SUPPLIER_INVOICE');
      expect(res.journal.sourceId).toBe(billId);
      expect(prisma.journalEntry.create).toHaveBeenCalled();
    });

    it('strictly blocks taxed supplier bills from claiming input tax credit without approved eligibility policy', async () => {
      (prisma.journalEntry.findFirst as any).mockResolvedValue(null);
      (prisma.supplierInvoice.findFirst as any).mockResolvedValue({
        id: billId,
        companyId,
        internalRefNumber: 'JZX-SINV-000001',
        supplierInvoiceNumber: 'INV-SUP-998',
        status: 'FINALIZED',
        currency: 'INR',
        invoiceDate: new Date('2026-10-18'),
        totalAmount: 2360,
        totalTax: 360,
        supplier: { name: 'Steel Works Ltd' },
      });
      (prisma.companyAccountMapping.findUnique as any).mockResolvedValue({
        accountsPayableId: 'ap-acc-id',
        inputTaxCreditId: 'itc-acc-id', // Mapping exists, but policy is required!
        inventoryClearingAccountId: 'inv-clear-id',
      });
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue(null);

      await expect(
        AccountingService.postSupplierBillToLedger(companyId, actorId, billId)
      ).rejects.toThrow('automated input tax credit recognition is blocked pending an approved corporate tax eligibility');
    });

    it('rejects posting supplier bill if Accounts Payable or Inventory Clearing is unconfigured', async () => {
      (prisma.journalEntry.findFirst as any).mockResolvedValue(null);
      (prisma.supplierInvoice.findFirst as any).mockResolvedValue({
        id: billId,
        companyId,
        status: 'FINALIZED',
      });
      (prisma.companyAccountMapping.findUnique as any).mockResolvedValue({
        accountsReceivableId: 'ar-id',
        salesRevenueId: 'rev-id',
        outputTaxLiabilityId: 'tax-out-id',
        defaultBankAccountId: 'bank-id',
        accountsPayableId: null, // missing AP!
      });

      await expect(
        AccountingService.postSupplierBillToLedger(companyId, actorId, billId)
      ).rejects.toThrow('Accounts Payable account mapping is not configured');
    });

    it('posts committed supplier payment debiting Accounts Payable and crediting Bank Clearing', async () => {
      (prisma.journalEntry.findFirst as any).mockResolvedValue(null);
      (prisma.supplierPayment.findFirst as any).mockResolvedValue({
        id: supplierPaymentId,
        companyId,
        paymentNumber: 'JZX-SPAY-000001',
        paymentDate: new Date('2026-10-19'),
        amount: 2360,
        currency: 'INR',
        paymentMethod: 'BANK_TRANSFER',
        referenceNumber: 'NEFT990011',
        supplier: { name: 'Steel Works Ltd' },
        supplierInvoice: { internalRefNumber: 'JZX-SINV-000001' },
      });
      (prisma.companyAccountMapping.findUnique as any).mockResolvedValue({
        accountsPayableId: 'ap-acc-id',
        defaultBankAccountId: 'bank-acc-id',
      });
      (prisma.accountingPeriod.findFirst as any).mockResolvedValue(null);
      (prisma.journalEntry.create as any).mockImplementation(({ data }: any) => ({
        id: 'jrn-spay-1',
        ...data,
      }));

      const res = await AccountingService.postSupplierPaymentToLedger(companyId, actorId, supplierPaymentId);

      expect(res.replayed).toBe(false);
      expect(Number(res.journal.totalDebit)).toBe(2360);
      expect(Number(res.journal.totalCredit)).toBe(2360);
      expect(res.journal.sourceType).toBe('SUPPLIER_PAYMENT');
      expect(res.journal.sourceId).toBe(supplierPaymentId);
    });

    it('strictly blocks Expense-to-ledger posting when policy is unresolved', async () => {
      await expect(
        AccountingService.postExpenseToLedger(companyId, 'exp-123')
      ).rejects.toThrow('Expense-to-ledger posting is currently blocked pending an approved corporate recognition policy');
    });
  });
});
