import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../src/services/api';
import { ExpenseService } from '../src/services/expense.service';
const original = apiClient.defaults.adapter;
const row = () => ({ id: 'expense-a', companyId: 'tenant-a', expenseNumber: 'JZX-EXP-000001',
  category: { id: 'category-a', code: 'OFFICE', name: 'Office' }, supplier: null,
  amount: '9999999999999.99', currency: 'INR', expenseDate: '2026-10-21', description: 'Synthetic expense', reference: null,
  version: 1, createdById: 'user-a', createdAt: '2026-10-21T00:00:00Z', updatedAt: '2026-10-21T00:00:00Z' });
let payload: any;
let sent: any;
beforeEach(() => {
  payload = { success: true, data: { expense: row(), replayed: false } };
  vi.stubGlobal('localStorage', { getItem: () => null });
  apiClient.defaults.adapter = async config => { sent = config; return { status: 200, statusText: 'OK', headers: {}, config, data: payload }; };
});
afterEach(() => { apiClient.defaults.adapter = original; vi.unstubAllGlobals(); });
const input = { requestId: 'request-a', categoryId: 'category-a', supplierId: null, amount: '40.25', expenseDate: '2026-10-21', description: 'Synthetic expense', reference: null };
describe('Expense client response/transport contract (mock adapter, no network)', () => {
  it('preserves exact money and sends no company or currency override', async () => {
    const saved = await ExpenseService.create('tenant-a', 'INR', input);
    expect(saved.amount).toBe('9999999999999.99'); expect(JSON.parse(sent.data)).toEqual(input);
    expect(sent.url).toBe('/expenses');
  });
  it('rejects false success and foreign company/currency responses', async () => {
    payload.success = false;
    await expect(ExpenseService.create('tenant-a', 'INR', input)).rejects.toThrow('not confirmed');
    payload.success = true; payload.data.expense.companyId = 'foreign';
    await expect(ExpenseService.create('tenant-a', 'INR', input)).rejects.toThrow('Invalid company');
    payload.data.expense = { ...row(), currency: 'AED' };
    await expect(ExpenseService.create('tenant-a', 'INR', input)).rejects.toThrow('Invalid company');
  });
  it.each([1.01, '1.001', '0.00'])('rejects imprecise or invalid response money %s', async amount => {
    payload.data.expense.amount = amount;
    await expect(ExpenseService.create('tenant-a', 'INR', input)).rejects.toThrow('Invalid company');
  });
});
