import { apiClient } from './api';
import { ApiResponse } from '../types';
import { Expense, ExpenseCategory, ExpenseDetail, ExpenseFilters, ExpenseInput } from '../types/expenses';
import { moneyMinorUnits } from '../utils/financial-format';

function check(row: Expense, companyId: string, currency: string) {
  if (!row || row.companyId !== companyId || row.currency !== currency || typeof row.id !== 'string' ||
      typeof row.expenseNumber !== 'string' || !row.category || typeof row.category.id !== 'string' ||
      typeof row.description !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.expenseDate) ||
      !Number.isSafeInteger(row.version) || row.version < 1 || typeof row.amount !== 'string' ||
      !/^\d{1,13}\.\d{2}$/.test(row.amount) || moneyMinorUnits(row.amount) <= 0n) throw new Error('Invalid company expense response.');
  return row;
}
export const ExpenseService = {
  async list(companyId: string, currency: string, filters: ExpenseFilters, signal?: AbortSignal) {
    const { data } = await apiClient.get<ApiResponse<Expense[]>>('/expenses', { params: { ...filters, limit: 20 }, signal });
    if (data.success !== true || !Array.isArray(data.data) || !Number.isSafeInteger(data.meta?.totalPages) || !Number.isSafeInteger(data.meta?.total)) throw new Error('Invalid expense list response.');
    return { expenses: data.data.map(row => check(row, companyId, currency)), totalPages: data.meta!.totalPages as number, total: data.meta!.total as number };
  },
  async categories(companyId: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<ApiResponse<ExpenseCategory[]>>('/expenses/categories', { signal });
    if (data.success !== true || !Array.isArray(data.data) || data.data.some(row => row.companyId !== companyId || typeof row.id !== 'string')) throw new Error('Invalid expense category response.');
    return data.data;
  },
  async createCategory(companyId: string, input: { code: string; name: string }) {
    const { data } = await apiClient.post<ApiResponse<ExpenseCategory>>('/expenses/categories', input);
    if (data.success !== true || !data.data || data.data.companyId !== companyId || typeof data.data.id !== 'string') throw new Error('Category creation was not confirmed.');
    return data.data;
  },
  async detail(companyId: string, currency: string, id: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<ApiResponse<ExpenseDetail>>(`/expenses/${encodeURIComponent(id)}`, { signal });
    if (data.success !== true || !data.data || data.data.expense?.id !== id || !Array.isArray(data.data.history)) throw new Error('Invalid expense detail response.');
    check(data.data.expense, companyId, currency);
    return data.data;
  },
  async create(companyId: string, currency: string, input: ExpenseInput & { requestId: string }) {
    const { data } = await apiClient.post<ApiResponse<{ expense: Expense; replayed: boolean }>>('/expenses', input);
    if (data.success !== true || !data.data) throw new Error('Expense recording was not confirmed.');
    return check(data.data.expense, companyId, currency);
  },
  async update(companyId: string, currency: string, id: string, input: ExpenseInput & { version: number }) {
    const { data } = await apiClient.patch<ApiResponse<Expense>>(`/expenses/${encodeURIComponent(id)}`, input);
    if (data.success !== true || data.data?.id !== id) throw new Error('Expense update was not confirmed.');
    return check(data.data, companyId, currency);
  },
};
