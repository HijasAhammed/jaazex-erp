import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
const m = vi.hoisted(() => ({ transaction: vi.fn(), lock: vi.fn(), company: vi.fn(), actor: vi.fn(), category: vi.fn(), supplier: vi.fn(),
  find: vi.fn(), unique: vi.fn(), create: vi.fn(), update: vi.fn(), many: vi.fn(), count: vi.fn(), audit: vi.fn(), history: vi.fn(), sequence: vi.fn() }));
vi.mock('../../src/config/env', () => { throw new Error('Environment loading forbidden'); });
vi.mock('../../src/config/database', () => ({ prisma: { $transaction: m.transaction } }));
vi.mock('../../src/services/tenant-sequence.service', () => ({ TenantSequenceService: { generateCode: m.sequence } }));
import { ExpenseService } from '../../src/services/expense.service';
import { createExpenseSchema, updateExpenseSchema, expenseQuery, createExpenseCategorySchema } from '../../src/validators/expense.validator';
const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', actorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const categoryId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', requestId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const input = () => ({ requestId, categoryId, supplierId: null, amount: '9999999999999.99', expenseDate: '2026-10-21', description: 'Synthetic expense', reference: 'REF-1' });
function row() { return { id, companyId, expenseNumber: 'JZX-EXP-000001', categoryId, category: { id: categoryId, companyId, code: 'OFFICE', name: 'Office' }, supplierId: null, supplier: null,
  createdById: actorId, amount: new Prisma.Decimal('9999999999999.99'), currency: 'INR', expenseDate: new Date('2026-10-21T00:00:00Z'),
  description: 'Synthetic expense', reference: 'REF-1', version: 1, requestId, payloadHash: '', createdAt: new Date('2026-10-21T12:00:00Z'), updatedAt: new Date('2026-10-21T12:00:00Z') }; }
beforeEach(() => {
  vi.resetAllMocks();
  m.transaction.mockImplementation(async callback => callback({ $queryRaw: m.lock,
    company: { findUnique: m.company }, user: { findFirst: m.actor }, expenseCategory: { findFirst: m.category }, supplier: { findFirst: m.supplier },
    expense: { findFirst: m.find, findUnique: m.unique, create: m.create, updateMany: m.update, findMany: m.many, count: m.count },
    auditLog: { create: m.audit, findMany: m.history } }));
  m.company.mockResolvedValue({ id: companyId, status: 'ACTIVE', currency: 'INR' }); m.actor.mockResolvedValue({ id: actorId });
  m.category.mockResolvedValue({ id: categoryId, companyId, isActive: true }); m.supplier.mockResolvedValue({ id, companyId, isActive: true });
  m.unique.mockResolvedValue(null); m.find.mockResolvedValue(row()); m.many.mockResolvedValue([row()]); m.count.mockResolvedValue(1);
  m.sequence.mockResolvedValue('JZX-EXP-000001'); m.create.mockImplementation(async ({ data }) => ({ ...row(), ...data }));
  m.update.mockResolvedValue({ count: 1 }); m.history.mockResolvedValue([]);
});
describe('Expense validation (no database)', () => {
  it.each(['0', '0.00', '-1', '1.001', '1e2', 'NaN', '10000000000000.00', ' 1.00'])('rejects amount %s', amount => {
    expect(createExpenseSchema.safeParse({ ...input(), amount }).success).toBe(false);
  });
  it('rejects numeric amounts and accepts exact maximum/cent strings', () => {
    expect(createExpenseSchema.safeParse({ ...input(), amount: 1.01 }).success).toBe(false);
    expect(createExpenseSchema.safeParse(input()).success).toBe(true);
    expect(createExpenseSchema.safeParse({ ...input(), amount: '0.01' }).success).toBe(true);
  });
  it.each(['2026-02-29', '2026-04-31', '2026-10-21T00:00:00Z', '0000-01-01'])('rejects invalid business date %s', expenseDate => {
    expect(createExpenseSchema.safeParse({ ...input(), expenseDate }).success).toBe(false);
  });
  it('accepts leap days and rejects inverted filters and injected financial state', () => {
    expect(createExpenseSchema.safeParse({ ...input(), expenseDate: '2028-02-29' }).success).toBe(true);
    expect(expenseQuery.safeParse({ from: '2026-10-22', to: '2026-10-21' }).success).toBe(false);
    for (const extra of [{ companyId: 'foreign' }, { currency: 'AED' }, { status: 'PAID' }, { taxAmount: '1.00' }]) {
      expect(createExpenseSchema.safeParse({ ...input(), ...extra }).success).toBe(false);
    }
    const { requestId: omitted, ...editable } = input(); void omitted;
    expect(updateExpenseSchema.safeParse(editable).success).toBe(false);
    expect(createExpenseCategorySchema.parse({ code: 'office', name: 'Office' }).code).toBe('OFFICE');
  });
});
describe('Expense services with mocked Prisma only', () => {
  it('preserves exact decimals, date-only UTC identity and company currency, with atomic audit', async () => {
    const result = await ExpenseService.create(companyId, actorId, input());
    expect(result.expense.amount).toBe('9999999999999.99'); expect(result.expense.expenseDate).toBe('2026-10-21');
    expect(result.expense.currency).toBe('INR'); expect(result.expense).not.toHaveProperty('payloadHash');
    expect(m.create.mock.calls[0][0].data).toMatchObject({ companyId, createdById: actorId, currency: 'INR' });
    expect(m.audit.mock.calls[0][0].data).toMatchObject({ companyId, userId: actorId, event: 'EXPENSE_CREATED' });
    expect(m.category.mock.calls[0][0].where).toEqual({ id: categoryId, companyId, isActive: true });
  });
  it('rejects foreign or inactive category and supplier before any expense insert', async () => {
    m.category.mockResolvedValueOnce(null);
    await expect(ExpenseService.create(companyId, actorId, input())).rejects.toMatchObject({ code: 'EXPENSE_CATEGORY_NOT_FOUND' });
    m.supplier.mockResolvedValueOnce(null);
    await expect(ExpenseService.create(companyId, actorId, { ...input(), supplierId: id })).rejects.toMatchObject({ code: 'SUPPLIER_NOT_FOUND' });
    expect(m.supplier.mock.calls[0][0].where).toEqual({ id, companyId, isActive: true }); expect(m.create).not.toHaveBeenCalled();
  });
  it('replays only identical normalized requests and never duplicates the audit', async () => {
    const first = await ExpenseService.create(companyId, actorId, input()); void first;
    const data = m.create.mock.calls[0][0].data; m.unique.mockResolvedValue({ ...row(), ...data });
    const replay = await ExpenseService.create(companyId, actorId, input());
    expect(replay.replayed).toBe(true); expect(m.create).toHaveBeenCalledTimes(1); expect(m.audit).toHaveBeenCalledTimes(1);
    await expect(ExpenseService.create(companyId, actorId, { ...input(), amount: '1.00' })).rejects.toMatchObject({ code: 'EXPENSE_REQUEST_CONFLICT' });
  });
  it('scopes list and detail to the company and filters dates inclusively', async () => {
    const result = await ExpenseService.list(companyId, expenseQuery.parse({ categoryId, from: '2026-10-01', to: '2026-10-21', page: 2, limit: 10 }));
    const args = m.many.mock.calls[0][0]; expect(args.where.companyId).toBe(companyId); expect(args.where.categoryId).toBe(categoryId);
    expect(args.where.expenseDate.lte.toISOString()).toBe('2026-10-21T00:00:00.000Z'); expect(args.skip).toBe(10);
    expect(result.meta.total).toBe(1);
    m.find.mockResolvedValue(null);
    await expect(ExpenseService.detail(companyId, id)).rejects.toMatchObject({ code: 'EXPENSE_NOT_FOUND', statusCode: 404 });
    expect(m.find.mock.calls.at(-1)[0].where).toEqual({ id, companyId });
  });
  it('rejects stale edit versions without mutating', async () => {
    const { requestId: omitted, ...editable } = input(); void omitted;
    await expect(ExpenseService.update(companyId, actorId, id, { ...editable, version: 2 })).rejects.toMatchObject({ code: 'EXPENSE_VERSION_CONFLICT' });
    expect(m.update).not.toHaveBeenCalled();
  });
  it('uses a tenant/version conditional update and stores before/after audit snapshots', async () => {
    const { requestId: omitted, ...editable } = input(); void omitted;
    m.find.mockResolvedValueOnce(row()).mockResolvedValueOnce({ ...row(), amount: new Prisma.Decimal('40.25'), version: 2 });
    const updated = await ExpenseService.update(companyId, actorId, id, { ...editable, amount: '40.25', version: 1 });
    expect(updated.version).toBe(2); expect(updated.amount).toBe('40.25');
    expect(m.update.mock.calls[0][0].where).toEqual({ id, companyId, version: 1 });
    const audit = m.audit.mock.calls[0][0].data; expect(audit.details.before.amount).toBe('9999999999999.99'); expect(audit.details.after.amount).toBe('40.25');
  });
  it('fails closed on audit write failure and inconsistent response ownership', async () => {
    m.audit.mockRejectedValueOnce(new Error('Synthetic audit failure'));
    await expect(ExpenseService.create(companyId, actorId, input())).rejects.toThrow('Synthetic audit failure');
    m.many.mockResolvedValue([{ ...row(), companyId: 'foreign' }]);
    await expect(ExpenseService.list(companyId, expenseQuery.parse({}))).rejects.toMatchObject({ code: 'TENANT_ISOLATION_VIOLATION' });
  });
});
