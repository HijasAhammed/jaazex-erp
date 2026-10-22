export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';

export interface Account {
  id: string;
  companyId: string;
  code: string;
  name: string;
  type: AccountType;
  parentId?: string | null;
  parent?: {
    id: string;
    code: string;
    name: string;
  } | null;
  children?: Account[];
  isGroup: boolean;
  isActive: boolean;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountDTO {
  code: string;
  name: string;
  type: AccountType;
  parentId?: string | null;
  isGroup?: boolean;
  isActive?: boolean;
  description?: string | null;
}

export interface UpdateAccountDTO {
  name?: string;
  type?: AccountType;
  parentId?: string | null;
  isGroup?: boolean;
  isActive?: boolean;
  description?: string | null;
}

export interface AccountQueryParams {
  search?: string;
  type?: AccountType;
  isGroup?: boolean;
  isActive?: boolean;
  parentId?: string;
}

export type JournalStatus = 'DRAFT' | 'POSTED';

export interface JournalLine {
  id?: string;
  journalEntryId?: string;
  accountId: string;
  account?: {
    id: string;
    code: string;
    name: string;
    type: AccountType;
  };
  debit: number | string;
  credit: number | string;
  description?: string | null;
}

export interface JournalEntry {
  id: string;
  companyId: string;
  entryNumber: string;
  entryDate: string;
  status: JournalStatus;
  currency: string;
  description: string;
  reference?: string | null;
  totalDebit: number | string;
  totalCredit: number | string;
  createdById: string;
  createdBy?: {
    id: string;
    name: string;
    email: string;
  };
  postedById?: string | null;
  postedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
  postedAt?: string | null;
  sourceType?: string | null;
  sourceId?: string | null;
  lines: JournalLine[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateJournalEntryDTO {
  entryDate: string;
  description: string;
  reference?: string | null;
  status?: JournalStatus;
  lines: {
    accountId: string;
    debit: number;
    credit: number;
    description?: string | null;
  }[];
  requestId?: string;
  sourceType?: string | null;
  sourceId?: string | null;
}

export interface UpdateJournalEntryDTO {
  entryDate?: string;
  description?: string;
  reference?: string | null;
  lines?: {
    accountId: string;
    debit: number;
    credit: number;
    description?: string | null;
  }[];
}

export interface JournalQueryParams {
  page?: number;
  limit?: number;
  status?: JournalStatus;
  sourceType?: string;
  sourceId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}

export interface JournalListResponse {
  entries: JournalEntry[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// ==========================================
// TASK 6B-1 & 6B-2: ACCOUNTING PERIODS & MAPPINGS
// ==========================================

export type PeriodStatus = 'OPEN' | 'CLOSED';

export interface AccountingPeriod {
  id: string;
  companyId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: PeriodStatus;
  closedById?: string | null;
  closedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAccountingPeriodDTO {
  name: string;
  startDate: string;
  endDate: string;
}

export interface CompanyAccountMapping {
  id: string;
  companyId: string;
  accountsReceivableId: string;
  salesRevenueId: string;
  outputTaxLiabilityId: string;
  defaultBankAccountId: string;
  accountsPayableId?: string | null;
  inputTaxCreditId?: string | null;
  inventoryClearingAccountId?: string | null;
  accountsReceivable?: Account;
  salesRevenue?: Account;
  outputTaxLiability?: Account;
  defaultBankAccount?: Account;
  accountsPayable?: Account | null;
  inputTaxCredit?: Account | null;
  inventoryClearingAccount?: Account | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateCompanyAccountMappingDTO {
  accountsReceivableId: string;
  salesRevenueId: string;
  outputTaxLiabilityId: string;
  defaultBankAccountId: string;
  accountsPayableId?: string | null;
  inputTaxCreditId?: string | null;
  inventoryClearingAccountId?: string | null;
}

// ==========================================
// TASK 7: FINANCIAL STATEMENTS & REPORTS
// ==========================================

export interface TrialBalanceItem {
  accountId: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  debit: string;
  credit: string;
}

export interface TrialBalanceReport {
  asOfDate: string;
  currency: string;
  rows: TrialBalanceItem[];
  totalDebit: string;
  totalCredit: string;
  isBalanced: boolean;
  discrepancy: string;
}

export interface StatementItem {
  accountId: string;
  code: string;
  name: string;
  type: string;
  amount: string;
}

export interface ProfitAndLossReport {
  startDate: string;
  endDate: string;
  currency: string;
  operatingRevenue: {
    items: StatementItem[];
    total: string;
  };
  costOfGoodsSold: {
    items: StatementItem[];
    total: string;
  };
  grossProfit: string;
  operatingExpenses: {
    items: StatementItem[];
    total: string;
  };
  netOperatingIncome: string;
  otherIncome: {
    items: StatementItem[];
    total: string;
  };
  otherExpenses: {
    items: StatementItem[];
    total: string;
  };
  netIncome: string;
}

export interface BalanceSheetReport {
  asOfDate: string;
  currency: string;
  assets: {
    items: StatementItem[];
    total: string;
  };
  liabilities: {
    items: StatementItem[];
    total: string;
  };
  equity: {
    items: StatementItem[];
    currentPeriodEarnings: string;
    total: string;
  };
  totalAssets: string;
  totalLiabilitiesAndEquity: string;
  isBalanced: boolean;
  discrepancy: string;
}

