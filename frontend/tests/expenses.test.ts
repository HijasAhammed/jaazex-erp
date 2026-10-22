import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Expenses } from '../src/pages/modules/Expenses';
const m = vi.hoisted(() => ({ auth: vi.fn(), toast: vi.fn(), list: vi.fn(), categories: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), createCategory: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: m.auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: m.toast }) }));
vi.mock('../src/services/expense.service', () => ({ ExpenseService: m }));
vi.mock('../src/services/api', () => ({ apiClient: { get: vi.fn(() => { throw new Error('Unexpected supplier request'); }) } }));
let renderer: ReactTestRenderer | undefined;
let tenant: string, permissions: string[];
const category = () => ({ id: 'category-a', companyId: tenant, code: 'OFFICE', name: 'Office' });
const expense = () => ({ id: 'expense-a', companyId: tenant, expenseNumber: 'JZX-EXP-000001', category: category(), supplier: null,
  amount: '9999999999999.99', currency: 'INR', expenseDate: '2026-10-21', description: 'Synthetic office expense', reference: 'REF-1', version: 1,
  createdById: 'user-a', createdAt: '2026-10-21T00:00:00Z', updatedAt: '2026-10-21T00:00:00Z' });
const element = () => React.createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, React.createElement(Expenses));
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
async function mount() { await act(async () => { renderer = create(element()); }); await flush(); }
const content = () => JSON.stringify(renderer!.toJSON());
async function click(text: string) {
  const button = renderer!.root.findAllByType('button').find(node => node.children.includes(text))!;
  await act(async () => button.props.onClick()); await flush();
}
async function field(label: string, value: string) {
  const node = renderer!.root.findAllByType('label').find(node => node.children.filter(child => typeof child === 'string').join('') === label)!;
  const input = node.findAllByType('input')[0] || node.findAllByType('select')[0] || node.findByType('textarea');
  await act(async () => input.props.onChange({ target: { value } }));
}
const submitExpense = () => act(async () => { await renderer!.root.findAllByType('form').at(-1)!.props.onSubmit({ preventDefault() {} }); });
beforeEach(() => {
  vi.resetAllMocks(); tenant = 'tenant-a'; permissions = ['expenses.read', 'expenses.create', 'expenses.update'];
  m.auth.mockImplementation(() => ({ company: { id: tenant, currency: 'INR' }, user: { id: 'user-a', role: 'COMPANY_ADMIN', permissions } }));
  m.list.mockImplementation(async () => ({ expenses: [expense()], totalPages: 2, total: 21 }));
  m.categories.mockImplementation(async () => [category()]); m.detail.mockImplementation(async () => ({ expense: expense(), history: [], hasMoreHistory: false }));
  m.create.mockImplementation(async () => expense()); m.update.mockImplementation(async () => expense()); m.createCategory.mockImplementation(async () => category());
});
afterEach(async () => { if (renderer) await act(async () => renderer!.unmount()); renderer = undefined; });
describe('Expenses UI with mocked services only', () => {
  it('renders exact amount strings and real supplied records without demo statuses or payments', async () => {
    await mount(); expect(content()).toContain('JZX-EXP-000001'); expect(content()).toContain('99,99,99,99,99,999.99');
    expect(content()).not.toContain('AWS Cloud'); expect(content()).not.toContain('Pending Vouchers'); expect(content()).not.toContain('Payment Method');
  });
  it('does not fetch for missing read permission and hides write actions from readers', async () => {
    permissions = []; await mount(); expect(content()).toContain('Access denied'); expect(m.list).not.toHaveBeenCalled();
    permissions = ['expenses.read']; await act(async () => renderer!.update(element())); await flush();
    expect(content()).not.toContain('Add Expense'); expect(content()).not.toContain('Add Category');
  });
  it('supports pagination and category/date filtering', async () => {
    await mount(); await click('Next'); expect(m.list).toHaveBeenLastCalledWith(tenant, 'INR', { page: 2 }, expect.any(AbortSignal));
    await field('Category filter', 'category-a'); await field('From date', '2026-10-01'); await field('To date', '2026-10-21');
    await act(async () => renderer!.root.findAllByType('form')[0].props.onSubmit({ preventDefault() {} })); await flush();
    expect(m.list.mock.calls.at(-1)[2]).toMatchObject({ page: 1, categoryId: 'category-a', from: '2026-10-01', to: '2026-10-21' });
  });
  it('loads details and edits with the original version, showing validation errors without success', async () => {
    await mount(); await click('View'); expect(content()).toContain('Audit history'); await click('Edit Expense');
    await field('Amount (INR)', '1.001'); await submitExpense(); expect(m.update).not.toHaveBeenCalled();
    await field('Amount (INR)', '40.25'); m.update.mockRejectedValue(new Error('Expense changed; reload before editing'));
    await submitExpense(); expect(m.update.mock.calls[0][3]).toMatchObject({ amount: '40.25', version: 1 });
    expect(content()).toContain('Expense changed'); expect(m.toast).not.toHaveBeenCalled();
  });
  it('records an expense with decimal text and reuses the identical request after an uncertain error', async () => {
    await mount(); await click('Add Expense'); await field('Expense category', 'category-a'); await field('Amount (INR)', '40.25');
    await field('Expense date', '2026-10-21'); await field('Description', 'Synthetic expense');
    m.create.mockRejectedValueOnce(new Error('Offline')); await submitExpense();
    expect(m.toast).not.toHaveBeenCalled(); expect(content()).toContain('Retry same expense request');
    const first = m.create.mock.calls[0][2]; expect(first).toMatchObject({ amount: '40.25', expenseDate: '2026-10-21' });
    expect(first).not.toHaveProperty('companyId'); expect(first).not.toHaveProperty('currency');
    await submitExpense(); expect(m.create.mock.calls[1][2]).toEqual(first); expect(m.toast).toHaveBeenCalledWith('Expense recorded.', 'success');
  });
  it('shows loading, errors, reload and empty state without fabricated data', async () => {
    let reject!: (reason: Error) => void; m.list.mockReturnValueOnce(new Promise((_, no) => { reject = no; }));
    await mount(); expect(content()).toContain('Loading expenses');
    await act(async () => reject(new Error('Offline'))); expect(content()).toContain('Offline');
    m.list.mockResolvedValue({ expenses: [], totalPages: 0, total: 0 }); await click('Reload'); expect(content()).toContain('No expenses found');
  });
  it('creates real categories only after confirmation', async () => {
    await mount(); await click('Add Category'); await field('Category code', 'office'); await field('Category name', 'Office');
    await submitExpense(); expect(m.createCategory).toHaveBeenCalledWith(tenant, { code: 'OFFICE', name: 'Office' });
    expect(m.toast).toHaveBeenCalledWith('Expense category created.', 'success');
  });
});
