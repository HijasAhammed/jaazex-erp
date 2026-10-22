import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { assertAccountingAudit } from './helpers/accounting-audit';
import { accountingMoney } from '../../src/utils/accounting-money';
import { journalLineInputSchema, CreateJournalEntryInput } from '../../src/validators/accounting.validator';
const m = vi.hoisted(() => ({ transaction: vi.fn(), sequence: vi.fn() }));
vi.mock('../../src/config/env', () => { throw new Error('No environment access'); });
vi.mock('../../src/config/database', () => ({ prisma: { $transaction: m.transaction } }));
vi.mock('../../src/services/tenant-sequence.service', () => ({ TenantSequenceService: { generateCode: m.sequence } }));
import { AccountingService as service } from '../../src/services/accounting.service';

let rows: any[], audits: any[], tx: any, auditFails: boolean, writeError: Error | undefined;
const input = (extra: Partial<CreateJournalEntryInput> = {}): CreateJournalEntryInput => ({
  entryDate: '2026-10-21', description: 'Synthetic journal', status: 'POSTED', requestId: 'request-1',
  lines: [{ accountId: 'cash', debit: '0.30', credit: 0 }, { accountId: 'income', debit: 0, credit: '0.30' }], ...extra,
});
beforeEach(() => {
  vi.clearAllMocks(); rows = []; audits = []; auditFails = false; writeError = undefined;
  let queue = Promise.resolve();
  m.sequence.mockImplementation(async () => 'JZX-JRN-' + (rows.length + 1));
  tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: 'tenant-a' }]),
    company: { findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE', currency: 'INR' }) },
    account: { findMany: vi.fn(async ({ where }) => where.id.in.map((id: string) => ({ id, isActive: true, isGroup: false }))) },
    accountingPeriod: { findFirst: vi.fn().mockResolvedValue(null) },
    journalEntry: {
      findFirst: vi.fn(async ({ where }) => rows.find(row => Object.entries(where).every(([key, value]) => row[key] === value)) || null),
      create: vi.fn(async ({ data }) => {
        if (writeError) throw writeError;
        const row = { ...data, id: 'journal-' + (rows.length + 1), lines: data.lines.create };
        rows.push(row); return row;
      }),
      update: vi.fn(async ({ where, data }) => {
        const index = rows.findIndex(row => row.id === where.id);
        rows[index] = { ...rows[index], ...data }; return rows[index];
      }),
    },
    companyAccountMapping: { findUnique: vi.fn().mockResolvedValue({ defaultBankAccountId: 'cash', accountsReceivableId: 'income' }) },
    customerPayment: { findFirst: vi.fn(async ({ where }) => ({ id: where.id, companyId: where.companyId, currency: 'INR', amount: new Prisma.Decimal('0.30'), paymentDate: new Date('2026-10-21'), paymentNumber: 'SYNTHETIC' })) },
    auditLog: { create: vi.fn(async (args: Prisma.AuditLogCreateArgs) => {
      assertAccountingAudit(args); if (auditFails) throw new Error('Audit unavailable'); audits.push(args.data); return args.data;
    }) },
  };
  // A serialized transaction/rollback model, NOT PostgreSQL lock evidence.
  m.transaction.mockImplementation(callback => {
    const run = queue.then(async () => {
      const beforeRows = rows.slice(), beforeAudits = audits.slice();
      try { return await callback(tx); } catch (error) { rows = beforeRows; audits = beforeAudits; throw error; }
    });
    queue = run.then(() => undefined, () => undefined); return run;
  });
});

describe('Accounting replay and exact amounts (offline)', () => {
  it('posts once and replays equivalent amount spellings without sequence or audit writes', async () => {
    const first = await service.createJournalEntry('tenant-a', 'actor', input());
    const replay = await service.createJournalEntry('tenant-a', 'actor', input({ lines: [{ accountId: 'cash', debit: 0.3, credit: '0.00' }, { accountId: 'income', debit: 0, credit: '0.3' }] }));
    expect(replay.id).toBe(first.id); expect(replay.replayed).toBe(true);
    expect(rows).toHaveLength(1); expect(audits).toHaveLength(1); expect(m.sequence).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.journalEntry.findFirst.mock.invocationCallOrder[0]);
    expect(m.transaction.mock.calls[0][1]).toEqual({ isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  });
  it('fails closed for a legacy request without an original payload fingerprint', async () => {
    rows.push({ id: 'legacy', companyId: 'tenant-a', requestId: 'request-1', status: 'POSTED', payloadHash: null });
    await expect(service.createJournalEntry('tenant-a', 'actor', input())).rejects.toMatchObject({ code: 'JOURNAL_REQUEST_CONFLICT' });
    expect(m.sequence).not.toHaveBeenCalled(); expect(audits).toHaveLength(0);
  });
  it.each([{ description: 'Different' }, { status: 'DRAFT' as const }, { reference: 'Different' }])('rejects conflicting request payload %o', async change => {
    await service.createJournalEntry('tenant-a', 'actor', input());
    await expect(service.createJournalEntry('tenant-a', 'actor', input(change))).rejects.toMatchObject({ code: 'JOURNAL_REQUEST_CONFLICT' });
    expect(rows).toHaveLength(1); expect(audits).toHaveLength(1); expect(m.sequence).toHaveBeenCalledTimes(1);
  });
  it('scopes replay to company, including identical request IDs', async () => {
    await service.createJournalEntry('tenant-a', 'actor', input());
    const second = await service.createJournalEntry('tenant-b', 'actor-b', input());
    expect(second.companyId).toBe('tenant-b'); expect(rows).toHaveLength(2);
    expect(tx.journalEntry.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: { companyId: 'tenant-b', requestId: 'request-1' } }));
  });
  it('keeps draft creation replay distinct from posting, and posts the draft only once', async () => {
    const draft = await service.createJournalEntry('tenant-a', 'actor', input({ status: 'DRAFT' }));
    const first = await service.postJournalEntry('tenant-a', 'actor', draft.id);
    const second = await service.postJournalEntry('tenant-a', 'actor', draft.id);
    expect(first.status).toBe('POSTED'); expect(second.replayed).toBe(true);
    expect(tx.journalEntry.update).toHaveBeenCalledTimes(1);
    expect(audits).toHaveLength(2); expect(m.sequence).toHaveBeenCalledTimes(1);
    await expect(service.updateJournalEntry('tenant-a', 'actor', draft.id, { description: 'Changed' })).rejects.toMatchObject({ code: 'POSTED_JOURNAL_IMMUTABLE' });
  });
  it('replays the source document and request without duplicate writes', async () => {
    const first = await service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment', 'source-request');
    const second = await service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment');
    const third = await service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment', 'source-request');
    expect(second.journal.id).toBe(first.journal.id); expect(third.replayed).toBe(true);
    expect(m.sequence).toHaveBeenCalledTimes(1); expect(audits).toHaveLength(1);
  });
  it('rejects a source request ID reused for a different document', async () => {
    await service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment', 'source-request');
    await expect(service.postCustomerPaymentToLedger('tenant-a', 'actor', 'different', 'source-request')).rejects.toMatchObject({ code: 'JOURNAL_REQUEST_CONFLICT' });
  });
  it('does not call an existing draft source a successful posting', async () => {
    rows.push({ companyId: 'tenant-a', sourceType: 'CUSTOMER_PAYMENT', sourceId: 'payment', status: 'DRAFT' });
    await expect(service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment')).rejects.toMatchObject({ code: 'JOURNAL_SOURCE_CONFLICT' });
    expect(m.sequence).not.toHaveBeenCalled();
  });
  it('models simultaneous conflicting requests with exactly one committed result', async () => {
    const results = await Promise.allSettled([
      service.createJournalEntry('tenant-a', 'actor', input()),
      service.createJournalEntry('tenant-a', 'actor', input({ description: 'Conflicting' })),
    ]);
    expect(results.map(result => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(rows).toHaveLength(1); expect(audits).toHaveLength(1);
  });
  it('models simultaneous same-source calls as one posting and one replay', async () => {
    const results = await Promise.all([service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment'), service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment')]);
    expect(results.map(result => result.replayed)).toEqual([false, true]); expect(m.sequence).toHaveBeenCalledTimes(1);
  });
  it('classifies a real-shaped Prisma uniqueness error without claiming replay success', async () => {
    writeError = new Prisma.PrismaClientKnownRequestError('Synthetic uniqueness failure', { code: 'P2002', clientVersion: '6.19.3', meta: { target: ['companyId', 'sourceType', 'sourceId'] } });
    await expect(service.postCustomerPaymentToLedger('tenant-a', 'actor', 'payment')).rejects.toMatchObject({ code: 'JOURNAL_UNIQUE_CONFLICT' });
    expect(rows).toHaveLength(0); expect(audits).toHaveLength(0);
  });
  it('propagates unrelated infrastructure failures', async () => {
    writeError = new Error('Synthetic infrastructure error');
    await expect(service.createJournalEntry('tenant-a', 'actor', input())).rejects.toBe(writeError);
  });
  it('does not reclassify an unrelated unique-constraint error', async () => {
    writeError = new Prisma.PrismaClientKnownRequestError('Synthetic unrelated constraint', {
      code: 'P2002', clientVersion: '6.19.3', meta: { modelName: 'AuditLog', target: ['id'] },
    });
    await expect(service.createJournalEntry('tenant-a', 'actor', input())).rejects.toBe(writeError);
  });
  it('models rollback when mandatory audit fails', async () => {
    auditFails = true;
    await expect(service.createJournalEntry('tenant-a', 'actor', input())).rejects.toThrow('Audit unavailable');
    expect(rows).toHaveLength(0); expect(audits).toHaveLength(0);
  });
  it('preserves the maximum supported amount and exact line/header equality', async () => {
    const value = '9999999999999.99';
    const result = await service.createJournalEntry('tenant-a', 'actor', input({ lines: [{ accountId: 'cash', debit: value, credit: 0 }, { accountId: 'income', debit: 0, credit: value }] }));
    expect(result.totalDebit.toFixed(2)).toBe(value); expect(result.lines[0].debit.eq(result.totalDebit)).toBe(true);
  });
  it('adds decimal split lines exactly without floating-point accumulation', async () => {
    const result = await service.createJournalEntry('tenant-a', 'actor', input({ lines: [
      { accountId: 'cash', debit: '0.10', credit: 0 }, { accountId: 'cash', debit: '0.20', credit: 0 }, { accountId: 'income', debit: 0, credit: '0.30' },
    ] }));
    expect(result.totalDebit.toFixed(2)).toBe('0.30'); expect(result.totalCredit.eq(result.totalDebit)).toBe(true);
  });
  it('rejects aggregate overflow before sequence allocation', async () => {
    await expect(service.createJournalEntry('tenant-a', 'actor', input({ lines: [
      { accountId: 'cash', debit: '9999999999999.99', credit: 0 }, { accountId: 'cash', debit: '0.01', credit: 0 }, { accountId: 'income', debit: 0, credit: 1 },
    ] }))).rejects.toMatchObject({ code: 'INVALID_ACCOUNTING_AMOUNT' });
    expect(m.sequence).not.toHaveBeenCalled();
  });
  it.each(['1.001', '-0.01', 'NaN', 'Infinity', '', '10000000000000.00'])('rejects invalid amount %s without writes', async value => {
    expect(() => accountingMoney(value)).toThrow();
    await expect(service.createJournalEntry('tenant-a', 'actor', input({ lines: [{ accountId: 'cash', debit: value, credit: 0 }, { accountId: 'income', debit: 0, credit: 1 }] }))).rejects.toThrow();
    expect(rows).toHaveLength(0); expect(m.sequence).not.toHaveBeenCalled();
  });
  it('rejects invalid amounts at the request-validator boundary rather than converting to zero', () => {
    expect(journalLineInputSchema.safeParse({ accountId: '11111111-1111-4111-8111-111111111111', debit: 'invalid', credit: 1 }).success).toBe(false);
  });
  it('rejects an unbalanced journal without rounding it into balance', async () => {
    await expect(service.createJournalEntry('tenant-a', 'actor', input({ lines: [{ accountId: 'cash', debit: '0.30', credit: 0 }, { accountId: 'income', debit: 0, credit: '0.29' }] }))).rejects.toMatchObject({ code: 'UNBALANCED_JOURNAL_ENTRY' });
    expect(rows).toHaveLength(0);
  });
  it('rejects manual claims to a reserved source posting identity', async () => {
    await expect(service.createJournalEntry('tenant-a', 'actor', input({ sourceType: 'SALES_INVOICE', sourceId: 'foreign' }))).rejects.toMatchObject({ code: 'RESERVED_JOURNAL_SOURCE' });
  });
});
