import { apiClient } from './api';
import {
  Account,
  CreateAccountDTO,
  UpdateAccountDTO,
  AccountQueryParams,
  JournalEntry,
  CreateJournalEntryDTO,
  UpdateJournalEntryDTO,
  JournalQueryParams,
  JournalListResponse,
  AccountingPeriod,
  CreateAccountingPeriodDTO,
  CompanyAccountMapping,
  UpdateCompanyAccountMappingDTO,
  TrialBalanceReport,
  ProfitAndLossReport,
  BalanceSheetReport,
} from '../types/accounting';

export const AccountingService = {
  // ==========================================
  // CHART OF ACCOUNTS
  // ==========================================

  async getAccounts(params?: AccountQueryParams): Promise<Account[]> {
    const response = await apiClient.get('/accounting/accounts', { params });
    return response.data.data;
  },

  async getAccount(id: string): Promise<Account> {
    const response = await apiClient.get(`/accounting/accounts/${id}`);
    return response.data.data;
  },

  async createAccount(data: CreateAccountDTO): Promise<Account> {
    const response = await apiClient.post('/accounting/accounts', data);
    return response.data.data;
  },

  async updateAccount(id: string, data: UpdateAccountDTO): Promise<Account> {
    const response = await apiClient.patch(`/accounting/accounts/${id}`, data);
    return response.data.data;
  },

  // ==========================================
  // GENERAL LEDGER & JOURNALS
  // ==========================================

  async getJournals(params?: JournalQueryParams): Promise<JournalListResponse> {
    const response = await apiClient.get('/accounting/journals', { params });
    return {
      entries: response.data.data,
      meta: response.data.meta,
    };
  },

  async getJournal(id: string): Promise<JournalEntry> {
    const response = await apiClient.get(`/accounting/journals/${id}`);
    return response.data.data;
  },

  async createJournal(data: CreateJournalEntryDTO): Promise<JournalEntry> {
    const response = await apiClient.post('/accounting/journals', data);
    return response.data.data;
  },

  async updateJournal(id: string, data: UpdateJournalEntryDTO): Promise<JournalEntry> {
    const response = await apiClient.patch(`/accounting/journals/${id}`, data);
    return response.data.data;
  },

  async postJournal(id: string): Promise<JournalEntry> {
    const response = await apiClient.post(`/accounting/journals/${id}/post`);
    return response.data.data;
  },

  // ==========================================
  // TASK 6B-1 & 6B-2: PERIODS & MAPPINGS
  // ==========================================

  async getPeriods(): Promise<AccountingPeriod[]> {
    const response = await apiClient.get('/accounting/periods');
    return response.data.data;
  },

  async createPeriod(data: CreateAccountingPeriodDTO): Promise<AccountingPeriod> {
    const response = await apiClient.post('/accounting/periods', data);
    return response.data.data;
  },

  async closePeriod(id: string): Promise<AccountingPeriod> {
    const response = await apiClient.post(`/accounting/periods/${id}/close`);
    return response.data.data;
  },

  async getMappings(): Promise<CompanyAccountMapping | null> {
    const response = await apiClient.get('/accounting/mappings');
    return response.data.data;
  },

  async updateMappings(data: UpdateCompanyAccountMappingDTO): Promise<CompanyAccountMapping> {
    const response = await apiClient.put('/accounting/mappings', data);
    return response.data.data;
  },

  // ==========================================
  // TASK 6B-1 & 6B-2: SUBLEDGER POSTING
  // ==========================================

  async postSalesInvoice(id: string, requestId?: string): Promise<JournalEntry> {
    const response = await apiClient.post(`/accounting/post/sales-invoices/${id}`, { requestId });
    return response.data.data;
  },

  async postCustomerPayment(id: string, requestId?: string): Promise<JournalEntry> {
    const response = await apiClient.post(`/accounting/post/customer-payments/${id}`, { requestId });
    return response.data.data;
  },

  async postSupplierBill(id: string, requestId?: string): Promise<JournalEntry> {
    const response = await apiClient.post(`/accounting/post/supplier-bills/${id}`, { requestId });
    return response.data.data;
  },

  async postSupplierPayment(id: string, requestId?: string): Promise<JournalEntry> {
    const response = await apiClient.post(`/accounting/post/supplier-payments/${id}`, { requestId });
    return response.data.data;
  },

  async postExpense(id: string): Promise<void> {
    await apiClient.post(`/accounting/post/expenses/${id}`);
  },

  // ==========================================
  // TASK 7: FINANCIAL STATEMENTS & CSV EXPORT
  // ==========================================

  async getTrialBalance(asOfDate: string): Promise<TrialBalanceReport> {
    const response = await apiClient.get('/accounting/reports/trial-balance', {
      params: { asOfDate, format: 'json' },
    });
    return response.data.data;
  },

  async downloadTrialBalanceCsv(asOfDate: string): Promise<Blob> {
    const response = await apiClient.get('/accounting/reports/trial-balance', {
      params: { asOfDate, format: 'csv' },
      responseType: 'blob',
    });
    return response.data;
  },

  async getProfitAndLoss(startDate: string, endDate: string): Promise<ProfitAndLossReport> {
    const response = await apiClient.get('/accounting/reports/profit-loss', {
      params: { startDate, endDate, format: 'json' },
    });
    return response.data.data;
  },

  async downloadProfitAndLossCsv(startDate: string, endDate: string): Promise<Blob> {
    const response = await apiClient.get('/accounting/reports/profit-loss', {
      params: { startDate, endDate, format: 'csv' },
      responseType: 'blob',
    });
    return response.data;
  },

  async getBalanceSheet(asOfDate: string): Promise<BalanceSheetReport> {
    const response = await apiClient.get('/accounting/reports/balance-sheet', {
      params: { asOfDate, format: 'json' },
    });
    return response.data.data;
  },

  async downloadBalanceSheetCsv(asOfDate: string): Promise<Blob> {
    const response = await apiClient.get('/accounting/reports/balance-sheet', {
      params: { asOfDate, format: 'csv' },
      responseType: 'blob',
    });
    return response.data;
  },
};
