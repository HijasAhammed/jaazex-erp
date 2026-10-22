import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { assertAccountingAudit } from './helpers/accounting-audit';
import { AuditEvents } from '../../src/constants/audit-events';

const m = vi.hoisted(() => ({ transaction: vi.fn(), globalAudit: vi.fn() }));
vi.mock('../../src/config/env', () => { throw new Error('Environment loading forbidden'); });
vi.mock('../../src/config/database', () => ({ prisma: { $transaction: m.transaction, auditLog: { create: m.globalAudit } } }));
vi.mock('../../src/services/tenant-sequence.service', () => ({ TenantSequenceService: { generateCode: vi.fn().mockResolvedValue('JZX-JRN-000001') } }));
import { AccountingService } from '../../src/services/accounting.service';

const companyId = 'synthetic-company';
const actorId = 'synthetic-actor';
const lines = [{ accountId: 'cash', debit: 100, credit: 0 }, { accountId: 'revenue', debit: 0, credit: 100 }];
let tx: any;
let committed: boolean;
let rolledBack: boolean;
let auditFailure: boolean;

beforeEach(() => {
  vi.clearAllMocks(); committed = false; rolledBack = false; auditFailure = false;
  const write = vi.fn(async ({ data }) => ({ id: 'record', ...data }));
  tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: companyId }]),
    account: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([
      { id: 'cash', type: 'ASSET', isActive: true, isGroup: false },
      { id: 'revenue', type: 'INCOME', isActive: true, isGroup: false },
      { id: 'tax', type: 'LIABILITY', isActive: true, isGroup: false },
    ]), create: write, update: write },
    journalLine: { findFirst: vi.fn().mockResolvedValue(null), deleteMany: vi.fn() },
    journalEntry: { findFirst: vi.fn(), create: write, update: write },
    company: { findUnique: vi.fn().mockResolvedValue({ id: companyId, status: 'ACTIVE', currency: 'INR' }) },
    accountingPeriod: { findFirst: vi.fn().mockResolvedValue(null), create: write, update: write },
    companyAccountMapping: { upsert: vi.fn(async ({ create }) => ({ id: 'mapping', ...create })) },
    auditLog: { create: vi.fn(async (args: Prisma.AuditLogCreateArgs) => {
      assertAccountingAudit(args);
      if (auditFailure) throw new Error('Synthetic audit write failure');
      return { id: 'audit', ...args.data };
    }) },
  };
  // Models transaction callback settlement only; does not prove PostgreSQL rollback.
  m.transaction.mockImplementation(async callback => {
    try { const result = await callback(tx); committed = true; return result; }
    catch (error) { rolledBack = true; throw error; }
  });
});

function audit(event: string, entity: string, entityId = 'record') {
  expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  const args = tx.auditLog.create.mock.calls[0][0] as Prisma.AuditLogCreateArgs;
  expect(args.data).toMatchObject({ companyId, userId: actorId, event, details: { entity, entityId } });
  expect(Object.keys(args.data).sort()).toEqual(['companyId', 'details', 'event', 'userId']);
  expect(m.globalAudit).not.toHaveBeenCalled();
  expect(committed).toBe(true);
  return args.data.details as Prisma.JsonObject;
}

describe('Mandatory accounting audit contract (offline)', () => {
  it('creates an account with the generated AuditLog shape', async () => {
    await AccountingService.createAccount(companyId, actorId, { code: '1000', name: 'Cash', type: 'ASSET', isGroup: false, isActive: true });
    expect(audit(AuditEvents.GL_ACCOUNT_CREATED, 'ACCOUNT')).toMatchObject({ code: '1000', name: 'Cash', type: 'ASSET' });
  });
  it('updates an account preserving actor, tenant and change metadata', async () => {
    tx.account.findFirst.mockResolvedValue({ id: 'account', isGroup: false, type: 'ASSET' });
    await AccountingService.updateAccount(companyId, actorId, 'account', { name: 'Petty cash' });
    expect(audit(AuditEvents.GL_ACCOUNT_UPDATED, 'ACCOUNT', 'account')).toMatchObject({ changes: { name: 'Petty cash' } });
  });
  it.each(['DRAFT', 'POSTED'] as const)('creates a %s journal preserving source traceability', async status => {
    await AccountingService.createJournalEntry(companyId, actorId, { entryDate: '2026-10-21', description: 'Synthetic journal', status, lines, sourceType: 'MANUAL', sourceId: 'source' });
    expect(audit(status === 'POSTED' ? AuditEvents.JOURNAL_ENTRY_POSTED : AuditEvents.JOURNAL_ENTRY_CREATED, 'JOURNAL_ENTRY')).toMatchObject({ sourceType: 'MANUAL', sourceId: 'source', totalDebit: '100.00', totalCredit: '100.00' });
  });
  it('posts a draft journal with a JSON timestamp', async () => {
    tx.journalEntry.findFirst.mockResolvedValue({ id: 'journal', status: 'DRAFT', entryDate: new Date('2026-10-21'), lines });
    await AccountingService.postJournalEntry(companyId, actorId, 'journal');
    expect(audit(AuditEvents.JOURNAL_ENTRY_POSTED, 'JOURNAL_ENTRY', 'journal').postedAt).toEqual(expect.any(String));
  });
  it('creates a period with supported audit metadata', async () => {
    await AccountingService.createAccountingPeriod(companyId, actorId, { name: 'October', startDate: '2026-10-01', endDate: '2026-10-31' });
    expect(audit(AuditEvents.ACCOUNTING_PERIOD_CREATED, 'ACCOUNTING_PERIOD')).toMatchObject({ name: 'October', startDate: '2026-10-01' });
  });
  it('closes a period with a JSON timestamp', async () => {
    tx.accountingPeriod.findFirst.mockResolvedValue({ id: 'period', name: 'October', status: 'OPEN' });
    await AccountingService.closeAccountingPeriod(companyId, actorId, 'period');
    expect(audit(AuditEvents.ACCOUNTING_PERIOD_CLOSED, 'ACCOUNTING_PERIOD', 'period').closedAt).toEqual(expect.any(String));
  });
  it('updates company account mappings with attribution and mapping identity', async () => {
    const input = { accountsReceivableId: 'cash', salesRevenueId: 'revenue', outputTaxLiabilityId: 'tax', defaultBankAccountId: 'cash' };
    await AccountingService.updateAccountMappings(companyId, actorId, input);
    expect(audit(AuditEvents.ACCOUNT_MAPPINGS_UPDATED, 'ACCOUNT_MAPPING', 'mapping')).toMatchObject({ input });
  });
  it('rejects the original mismatched payload rather than accepting a permissive mock', () => {
    const original = { data: { companyId, userId: actorId, action: AuditEvents.GL_ACCOUNT_CREATED, entity: 'ACCOUNT', entityId: 'account' } };
    expect(() => assertAccountingAudit(original as unknown as Prisma.AuditLogCreateArgs)).toThrow('Unsupported AuditLog field');
    expect(() => assertAccountingAudit({ data: { companyId, userId: actorId, event: '' } })).toThrow('Supported audit event');
    expect(() => assertAccountingAudit({ data: { companyId, event: AuditEvents.GL_ACCOUNT_CREATED } })).toThrow('company and actor');
  });
  it('propagates audit failure to the transaction callback without success or global fallback', async () => {
    auditFailure = true;
    await expect(AccountingService.createAccount(companyId, actorId, { code: '1000', name: 'Cash', type: 'ASSET', isGroup: false, isActive: true })).rejects.toThrow('Synthetic audit write failure');
    expect(tx.account.create).toHaveBeenCalledOnce();
    expect(committed).toBe(false); expect(rolledBack).toBe(true);
    expect(m.globalAudit).not.toHaveBeenCalled();
  });
});
