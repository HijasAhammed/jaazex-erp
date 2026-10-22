import { reportPermissions, reportErrorMessage } from '../../utils/report-permissions';
import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  CheckCircle,
  AlertCircle,
  FileText,
  Lock,
  RefreshCw,
  FolderTree,
  List,
  Calendar,
  Settings,
  ShieldAlert,
  Download,
  Scale,
  TrendingUp,
  PieChart,
} from 'lucide-react';
import { AccountingService } from '../../services/accounting.service';
import {
  Account,
  AccountType,
  JournalEntry,
  JournalStatus,
  CreateAccountDTO,
  AccountingPeriod,
  CompanyAccountMapping,
  TrialBalanceReport,
  ProfitAndLossReport,
  BalanceSheetReport,
} from '../../types/accounting';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const AccountingContent: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'accounts' | 'journals' | 'periods' | 'mappings' | 'trialBalance' | 'profitAndLoss' | 'balanceSheet'>('accounts');

  // Task 7: Financial Statements State
  const [asOfDateTB, setAsOfDateTB] = useState<string>(new Date().toISOString().slice(0, 10));
  const [trialBalance, setTrialBalance] = useState<TrialBalanceReport | null>(null);
  const [loadingTB, setLoadingTB] = useState(false);

  const [startDatePL, setStartDatePL] = useState<string>(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
  });
  const [endDatePL, setEndDatePL] = useState<string>(new Date().toISOString().slice(0, 10));
  const [profitAndLoss, setProfitAndLoss] = useState<ProfitAndLossReport | null>(null);
  const [loadingPL, setLoadingPL] = useState(false);

  const [asOfDateBS, setAsOfDateBS] = useState<string>(new Date().toISOString().slice(0, 10));
  const [balanceSheet, setBalanceSheet] = useState<BalanceSheetReport | null>(null);
  const [loadingBS, setLoadingBS] = useState(false);

  const canReadReports = reportPermissions(user, 'accounting.read', 'reports.read');
  // Permissions
  const userPerms = Array.isArray(user?.permissions) ? user.permissions : [];
  const isAdmin = user?.role === 'COMPANY_ADMIN';
  const canCreate = isAdmin || userPerms.includes('accounting.create');
  const canPost = isAdmin || userPerms.includes('accounting.post');
  const canManageSettings = isAdmin || userPerms.includes('accounting.update');

  // Chart of Accounts State
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [accountSearch, setAccountSearch] = useState('');
  const [accountTypeFilter, setAccountTypeFilter] = useState<string>('ALL');
  const [accountGroupFilter, setAccountGroupFilter] = useState<string>('ALL');

  // Journal Entries State
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [loadingJournals, setLoadingJournals] = useState(false);
  const [journalStatusFilter, setJournalStatusFilter] = useState<string>('ALL');
  const [journalSearch, setJournalSearch] = useState('');

  // Periods State
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [loadingPeriods, setLoadingPeriods] = useState(false);
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [newPeriod, setNewPeriod] = useState({
    name: '',
    startDate: '',
    endDate: '',
  });

  // Account Mappings State
  const [mappings, setMappings] = useState<CompanyAccountMapping | null>(null);
  const [loadingMappings, setLoadingMappings] = useState(false);
  const [mappingForm, setMappingForm] = useState({
    accountsReceivableId: '',
    salesRevenueId: '',
    outputTaxLiabilityId: '',
    defaultBankAccountId: '',
    accountsPayableId: '',
    inputTaxCreditId: '',
    inventoryClearingAccountId: '',
  });

  // Modals
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showJournalModal, setShowJournalModal] = useState(false);
  const [selectedJournal, setSelectedJournal] = useState<JournalEntry | null>(null);

  // New Account Form
  const [newAccount, setNewAccount] = useState<CreateAccountDTO>({
    code: '',
    name: '',
    type: 'ASSET',
    parentId: null,
    isGroup: false,
    isActive: true,
    description: '',
  });

  // New Journal Form
  const [newJournal, setNewJournal] = useState<{
    entryDate: string;
    description: string;
    reference: string;
    status: JournalStatus;
    lines: {
      accountId: string;
      debit: number;
      credit: number;
      description: string;
    }[];
  }>({
    entryDate: new Date().toISOString().slice(0, 10),
    description: '',
    reference: '',
    status: 'DRAFT',
    lines: [
      { accountId: '', debit: 0, credit: 0, description: '' },
      { accountId: '', debit: 0, credit: 0, description: '' },
    ],
  });

  // Load Accounts
  const loadAccounts = async () => {
    try {
      setLoadingAccounts(true);
      const params: any = {};
      if (accountSearch) params.search = accountSearch;
      if (accountTypeFilter !== 'ALL') params.type = accountTypeFilter;
      if (accountGroupFilter !== 'ALL') params.isGroup = accountGroupFilter === 'true';

      const data = await AccountingService.getAccounts(params);
      setAccounts(data);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to load accounts', 'error');
    } finally {
      setLoadingAccounts(false);
    }
  };

  // Load Journals
  const loadJournals = async () => {
    try {
      setLoadingJournals(true);
      const params: any = {};
      if (journalStatusFilter !== 'ALL') params.status = journalStatusFilter;
      if (journalSearch) params.search = journalSearch;

      const res = await AccountingService.getJournals(params);
      setJournals(res.entries);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to load journal entries', 'error');
    } finally {
      setLoadingJournals(false);
    }
  };

  // Load Periods
  const loadPeriods = async () => {
    try {
      setLoadingPeriods(true);
      const data = await AccountingService.getPeriods();
      setPeriods(data);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to load accounting periods', 'error');
    } finally {
      setLoadingPeriods(false);
    }
  };

  // Load Mappings
  const loadMappings = async () => {
    try {
      setLoadingMappings(true);
      const data = await AccountingService.getMappings();
      setMappings(data);
      if (data) {
        setMappingForm({
          accountsReceivableId: data.accountsReceivableId,
          salesRevenueId: data.salesRevenueId,
          outputTaxLiabilityId: data.outputTaxLiabilityId,
          defaultBankAccountId: data.defaultBankAccountId,
          accountsPayableId: data.accountsPayableId || '',
          inputTaxCreditId: data.inputTaxCreditId || '',
          inventoryClearingAccountId: data.inventoryClearingAccountId || '',
        });
      }
      if (accounts.length === 0) {
        const accs = await AccountingService.getAccounts({ isActive: true });
        setAccounts(accs);
      }
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to load account mappings', 'error');
    } finally {
      setLoadingMappings(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'accounts') {
      loadAccounts();
    } else if (activeTab === 'journals') {
      loadJournals();
      if (accounts.length === 0) {
        AccountingService.getAccounts({ isActive: true }).then(setAccounts).catch(() => {});
      }
    } else if (activeTab === 'periods') {
      loadPeriods();
    } else if (activeTab === 'mappings') {
      loadMappings();
    } else if (activeTab === 'trialBalance') {
      loadTrialBalance();
    } else if (activeTab === 'profitAndLoss') {
      loadProfitAndLoss();
    } else if (activeTab === 'balanceSheet') {
      loadBalanceSheet();
    }
  }, [activeTab, accountTypeFilter, accountGroupFilter, journalStatusFilter]);

  // Task 7: Financial Statements Loaders
  const loadTrialBalance = async (dateOverride?: string) => {
    if (!canReadReports) return;
    try {
      setLoadingTB(true);
      const data = await AccountingService.getTrialBalance(dateOverride ?? asOfDateTB);
      setTrialBalance(data);
    } catch (err: any) {
      setTrialBalance(null);
      showToast(reportErrorMessage(err, 'Failed to load Trial Balance'), 'error');
    } finally {
      setLoadingTB(false);
    }
  };

  const handleExportTBCsv = async () => {
    if (!canReadReports) return;
    try {
      const blob = await AccountingService.downloadTrialBalanceCsv(asOfDateTB);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trial-balance-${asOfDateTB}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Trial Balance CSV exported successfully', 'success');
    } catch (err: any) {
      showToast(reportErrorMessage(err, 'Failed to export Trial Balance CSV'), 'error');
    }
  };

  const loadProfitAndLoss = async () => {
    if (!canReadReports) return;
    try {
      setLoadingPL(true);
      const data = await AccountingService.getProfitAndLoss(startDatePL, endDatePL);
      setProfitAndLoss(data);
    } catch (err: any) {
      setProfitAndLoss(null);
      showToast(reportErrorMessage(err, 'Failed to load Profit & Loss Statement'), 'error');
    } finally {
      setLoadingPL(false);
    }
  };

  const handleExportPLCsv = async () => {
    if (!canReadReports) return;
    try {
      const blob = await AccountingService.downloadProfitAndLossCsv(startDatePL, endDatePL);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `profit-and-loss-${endDatePL}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Profit & Loss CSV exported successfully', 'success');
    } catch (err: any) {
      showToast(reportErrorMessage(err, 'Failed to export Profit & Loss CSV'), 'error');
    }
  };

  const loadBalanceSheet = async (dateOverride?: string) => {
    if (!canReadReports) return;
    try {
      setLoadingBS(true);
      const data = await AccountingService.getBalanceSheet(dateOverride ?? asOfDateBS);
      setBalanceSheet(data);
    } catch (err: any) {
      setBalanceSheet(null);
      showToast(reportErrorMessage(err, 'Failed to load Balance Sheet'), 'error');
    } finally {
      setLoadingBS(false);
    }
  };

  const handleExportBSCsv = async () => {
    if (!canReadReports) return;
    try {
      const blob = await AccountingService.downloadBalanceSheetCsv(asOfDateBS);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `balance-sheet-${asOfDateBS}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Balance Sheet CSV exported successfully', 'success');
    } catch (err: any) {
      showToast(reportErrorMessage(err, 'Failed to export Balance Sheet CSV'), 'error');
    }
  };

  // Compute live debits & credits balance
  const totalDebit = newJournal.lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const totalCredit = newJournal.lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.001 && totalDebit > 0;

  // Account creation submit
  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await AccountingService.createAccount({
        ...newAccount,
        parentId: newAccount.parentId || null,
      });
      showToast('Account created successfully', 'success');
      setShowAccountModal(false);
      setNewAccount({
        code: '',
        name: '',
        type: 'ASSET',
        parentId: null,
        isGroup: false,
        isActive: true,
        description: '',
      });
      loadAccounts();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to create account', 'error');
    }
  };

  // Journal creation submit
  const handleCreateJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newJournal.status === 'POSTED' && !isBalanced) {
      showToast('Cannot post an unbalanced journal entry', 'error');
      return;
    }

    try {
      await AccountingService.createJournal({
        entryDate: newJournal.entryDate,
        description: newJournal.description,
        reference: newJournal.reference || null,
        status: newJournal.status,
        lines: newJournal.lines.map((l) => ({
          accountId: l.accountId,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          description: l.description || null,
        })),
      });

      showToast(
        newJournal.status === 'POSTED'
          ? 'Journal entry posted successfully'
          : 'Draft journal entry saved',
        'success'
      );
      setShowJournalModal(false);
      setNewJournal({
        entryDate: new Date().toISOString().slice(0, 10),
        description: '',
        reference: '',
        status: 'DRAFT',
        lines: [
          { accountId: '', debit: 0, credit: 0, description: '' },
          { accountId: '', debit: 0, credit: 0, description: '' },
        ],
      });
      loadJournals();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to create journal entry', 'error');
    }
  };

  // Create Accounting Period
  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await AccountingService.createPeriod(newPeriod);
      showToast('Accounting period created successfully', 'success');
      setShowPeriodModal(false);
      setNewPeriod({ name: '', startDate: '', endDate: '' });
      loadPeriods();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to create period', 'error');
    }
  };

  // Close Accounting Period
  const handleClosePeriod = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to close accounting period '${name}'? Postings inside this period will be strictly blocked.`)) {
      return;
    }
    try {
      await AccountingService.closePeriod(id);
      showToast(`Period '${name}' closed successfully`, 'success');
      loadPeriods();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to close period', 'error');
    }
  };

  // Save Mappings
  const handleSaveMappings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await AccountingService.updateMappings(mappingForm);
      showToast('Account mappings updated successfully', 'success');
      loadMappings();
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to update mappings', 'error');
    }
  };

  const addJournalLine = () => {
    setNewJournal({
      ...newJournal,
      lines: [...newJournal.lines, { accountId: '', debit: 0, credit: 0, description: '' }],
    });
  };

  const removeJournalLine = (index: number) => {
    if (newJournal.lines.length <= 2) {
      showToast('A journal entry must contain at least two lines', 'warning');
      return;
    }
    const lines = [...newJournal.lines];
    lines.splice(index, 1);
    setNewJournal({ ...newJournal, lines });
  };

  const updateJournalLine = (index: number, field: string, value: any) => {
    const lines = [...newJournal.lines];
    lines[index] = { ...lines[index], [field]: value };
    setNewJournal({ ...newJournal, lines });
  };

  const typeColorBadge: Record<AccountType, string> = {
    ASSET: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    LIABILITY: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    EQUITY: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
    INCOME: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    EXPENSE: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
            <BookOpen className="h-7 w-7 text-indigo-400" />
            General Ledger & Accounting
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Chart of Accounts, General Ledger Journals, Accounting Periods, and Subledger Mappings.
          </p>
        </div>

        {/* Action Button */}
        {canCreate && (
          <div className="flex items-center gap-3">
            {activeTab === 'accounts' && (
              <button
                onClick={() => setShowAccountModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                <Plus className="h-4 w-4" />
                Add Account
              </button>
            )}
            {activeTab === 'journals' && (
              <button
                onClick={() => setShowJournalModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                <Plus className="h-4 w-4" />
                New Journal Entry
              </button>
            )}
            {activeTab === 'periods' && (
              <button
                onClick={() => setShowPeriodModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                <Plus className="h-4 w-4" />
                New Period
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800 space-x-6">
        <button
          onClick={() => setActiveTab('accounts')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'accounts'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FolderTree className="h-4 w-4" />
          Chart of Accounts
        </button>
        <button
          onClick={() => setActiveTab('journals')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'journals'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <List className="h-4 w-4" />
          Journal Entries
        </button>
        <button
          onClick={() => setActiveTab('periods')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'periods'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Calendar className="h-4 w-4" />
          Accounting Periods
        </button>
        <button
          onClick={() => setActiveTab('mappings')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'mappings'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Settings className="h-4 w-4" />
          Subledger Account Mappings
        </button>
        {canReadReports && (
<button
          onClick={() => setActiveTab('trialBalance')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'trialBalance'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Scale className="h-4 w-4" />
          Trial Balance
        </button>
          )}
        {canReadReports && (
<button
          onClick={() => setActiveTab('profitAndLoss')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'profitAndLoss'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <TrendingUp className="h-4 w-4" />
          Profit & Loss
        </button>
          )}
        {canReadReports && (
<button
          onClick={() => setActiveTab('balanceSheet')}
          className={`pb-3 text-sm font-medium flex items-center gap-2 transition-colors border-b-2 ${
            activeTab === 'balanceSheet'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <PieChart className="h-4 w-4" />
          Balance Sheet
        </button>
          )}
      </div>

      {/* ============================================================ */}
      {/* TAB 1: CHART OF ACCOUNTS */}
      {/* ============================================================ */}
      {activeTab === 'accounts' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search code or name..."
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadAccounts()}
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              />
            </div>

            <div>
              <select
                value={accountTypeFilter}
                onChange={(e) => setAccountTypeFilter(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="ALL">All Account Types</option>
                <option value="ASSET">Asset</option>
                <option value="LIABILITY">Liability</option>
                <option value="EQUITY">Equity</option>
                <option value="INCOME">Income</option>
                <option value="EXPENSE">Expense</option>
              </select>
            </div>

            <div>
              <select
                value={accountGroupFilter}
                onChange={(e) => setAccountGroupFilter(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="ALL">All Levels</option>
                <option value="true">Grouping Accounts Only</option>
                <option value="false">Posting Accounts Only</option>
              </select>
            </div>

            <div className="flex justify-end">
              <button
                onClick={loadAccounts}
                className="inline-flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium transition-colors"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh
              </button>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950/80 text-xs uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Account Code</th>
                    <th className="px-4 py-3 font-semibold">Account Name</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Parent Group</th>
                    <th className="px-4 py-3 font-semibold">Class</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {loadingAccounts ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-sans">
                        Loading Chart of Accounts...
                      </td>
                    </tr>
                  ) : accounts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-sans">
                        No accounts configured yet. Click "Add Account" to get started.
                      </td>
                    </tr>
                  ) : (
                    accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 text-indigo-400 font-medium">
                          {acc.code}
                        </td>
                        <td className="px-4 py-3 font-sans font-medium text-slate-200">
                          {acc.name}
                        </td>
                        <td className="px-4 py-3 font-sans">
                          <span
                            className={`inline-flex px-2 py-0.5 text-xs font-medium rounded-full border ${
                              typeColorBadge[acc.type]
                            }`}
                          >
                            {acc.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-sans text-slate-400">
                          {acc.parent ? `${acc.parent.code} - ${acc.parent.name}` : '—'}
                        </td>
                        <td className="px-4 py-3 font-sans">
                          {acc.isGroup ? (
                            <span className="text-xs bg-slate-800 text-slate-300 px-2 py-0.5 rounded-sm">
                              Grouping
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Posting</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-sans">
                          {acc.isActive ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                              Inactive
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: JOURNAL ENTRIES */}
      {/* ============================================================ */}
      {activeTab === 'journals' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search entry #, desc, ref..."
                value={journalSearch}
                onChange={(e) => setJournalSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadJournals()}
                className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              />
            </div>

            <div>
              <select
                value={journalStatusFilter}
                onChange={(e) => setJournalStatusFilter(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft Only</option>
                <option value="POSTED">Posted Only</option>
              </select>
            </div>

            <div className="md:col-span-2 flex justify-end">
              <button
                onClick={loadJournals}
                className="inline-flex items-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-sm font-medium transition-colors"
              >
                <RefreshCw className="h-4 w-4" />
                Refresh
              </button>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950/80 text-xs uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Entry #</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Source</th>
                    <th className="px-4 py-3 font-semibold">Description</th>
                    <th className="px-4 py-3 font-semibold text-right">Debit</th>
                    <th className="px-4 py-3 font-semibold text-right">Credit</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {loadingJournals ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-sans">
                        Loading General Ledger Journal Entries...
                      </td>
                    </tr>
                  ) : journals.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500 font-sans">
                        No journal entries found. Click "New Journal Entry" to create one.
                      </td>
                    </tr>
                  ) : (
                    journals.map((j) => (
                      <tr key={j.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 text-indigo-400 font-medium">
                          {j.entryNumber}
                        </td>
                        <td className="px-4 py-3 font-sans text-slate-400">
                          {new Date(j.entryDate).toISOString().slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 font-sans">
                          {j.sourceType ? (
                            <span className="text-xs px-2 py-0.5 rounded-sm bg-slate-800 text-indigo-300 border border-slate-700">
                              {j.sourceType}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500">MANUAL</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-sans text-slate-200 max-w-xs truncate">
                          {j.description}
                          {j.reference && (
                            <span className="text-xs text-slate-500 block truncate">
                              Ref: {j.reference}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-200">
                          {Number(j.totalDebit).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-200">
                          {Number(j.totalCredit).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 font-sans">
                          {j.status === 'POSTED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <Lock className="h-3 w-3" />
                              Posted
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                              <FileText className="h-3 w-3" />
                              Draft
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-sans text-center">
                          <button
                            onClick={() => setSelectedJournal(j)}
                            className="px-2 py-1 text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-sm font-medium transition-colors"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 3: ACCOUNTING PERIODS (Task 6B-1) */}
      {/* ============================================================ */}
      {activeTab === 'periods' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950/80 text-xs uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Period Name</th>
                    <th className="px-4 py-3 font-semibold">Start Date</th>
                    <th className="px-4 py-3 font-semibold">End Date</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Closed By</th>
                    <th className="px-4 py-3 font-semibold text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {loadingPeriods ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-sans">
                        Loading Accounting Periods...
                      </td>
                    </tr>
                  ) : periods.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500 font-sans">
                        No accounting periods created yet. Click "New Period" to define your fiscal schedule.
                      </td>
                    </tr>
                  ) : (
                    periods.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 font-sans font-medium text-slate-200">
                          {p.name}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {new Date(p.startDate).toISOString().slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 text-slate-300">
                          {new Date(p.endDate).toISOString().slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 font-sans">
                          {p.status === 'OPEN' ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              OPEN
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-rose-400 px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20">
                              <Lock className="h-3 w-3" />
                              CLOSED
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-sans text-xs text-slate-400">
                          {p.closedBy ? `${p.closedBy.name} (${new Date(p.closedAt!).toLocaleDateString()})` : '—'}
                        </td>
                        <td className="px-4 py-3 font-sans text-center">
                          {p.status === 'OPEN' && canPost ? (
                            <button
                              onClick={() => handleClosePeriod(p.id, p.name)}
                              className="px-2 py-1 text-xs bg-rose-950/60 hover:bg-rose-900 text-rose-300 rounded-sm font-medium border border-rose-800/50 transition-colors"
                            >
                              Close Period
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">Locked</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 4: SUBLEDGER ACCOUNT MAPPINGS (Task 6B-1) */}
      {/* ============================================================ */}
      {activeTab === 'mappings' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 max-w-3xl space-y-6 shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Settings className="h-5 w-5 text-indigo-400" />
              Company Subledger Account Configuration
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Configure authoritative Chart of Accounts mapping for automatic double-entry sales and customer payment postings.
            </p>
          </div>

          {!mappings && !loadingMappings && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg flex items-center gap-2 text-xs text-amber-300">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Subledger account mappings are currently unconfigured. Automatic invoice and payment posting remains safely blocked until mapped.</span>
            </div>
          )}

          <form onSubmit={handleSaveMappings} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Accounts Receivable (A/R) * (Classification: ASSET)
              </label>
              <select
                required
                value={mappingForm.accountsReceivableId}
                onChange={(e) => setMappingForm({ ...mappingForm, accountsReceivableId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Accounts Receivable Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'ASSET')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Asset)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Sales Revenue Account * (Classification: INCOME)
              </label>
              <select
                required
                value={mappingForm.salesRevenueId}
                onChange={(e) => setMappingForm({ ...mappingForm, salesRevenueId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Sales Revenue Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'INCOME')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Income)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Output Tax Liability Account * (Classification: LIABILITY)
              </label>
              <select
                required
                value={mappingForm.outputTaxLiabilityId}
                onChange={(e) => setMappingForm({ ...mappingForm, outputTaxLiabilityId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Output Tax Liability Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'LIABILITY')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Liability)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Default Bank / Cash Clearing Account * (Classification: ASSET)
              </label>
              <select
                required
                value={mappingForm.defaultBankAccountId}
                onChange={(e) => setMappingForm({ ...mappingForm, defaultBankAccountId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Bank / Cash Clearing Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'ASSET')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Asset)
                    </option>
                  ))}
              </select>
            </div>

            <div className="pt-2 border-t border-slate-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Purchasing & Supplier Finance Mappings (Task 6B-2)
              </h3>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Accounts Payable (A/P) * (Classification: LIABILITY)
              </label>
              <select
                value={mappingForm.accountsPayableId}
                onChange={(e) => setMappingForm({ ...mappingForm, accountsPayableId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Accounts Payable Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'LIABILITY')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Liability)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Input Tax Credit Account (Classification: ASSET)
              </label>
              <select
                value={mappingForm.inputTaxCreditId}
                onChange={(e) => setMappingForm({ ...mappingForm, inputTaxCreditId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Input Tax Credit Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'ASSET')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Asset)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Inventory / Goods Receipt Clearing Account * (Classification: ASSET)
              </label>
              <select
                value={mappingForm.inventoryClearingAccountId}
                onChange={(e) => setMappingForm({ ...mappingForm, inventoryClearingAccountId: e.target.value })}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              >
                <option value="">Select Inventory Clearing Account...</option>
                {accounts
                  .filter((a) => !a.isGroup && a.isActive && a.type === 'ASSET')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} - {a.name} (Asset)
                    </option>
                  ))}
              </select>
            </div>

            {canManageSettings && (
              <div className="pt-3 border-t border-slate-800 flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  Save Configuration
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* ============================================================ */}
      {canReadReports && ['trialBalance', 'profitAndLoss', 'balanceSheet'].includes(activeTab) && <p className="text-xs text-slate-400">Posted ledger data only. Explicit UTC calendar dates are required. CSV limit: 10,000 rows including totals and 8 MiB; narrow the dates if exceeded.</p>}
      {/* TAB 5: TRIAL BALANCE */}
      {/* ============================================================ */}
      {canReadReports && activeTab === 'trialBalance' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-400">As of Date:</label>
              <input
                type="date"
                value={asOfDateTB}
                onChange={(e) => {
                  setAsOfDateTB(e.target.value);
                  loadTrialBalance(e.target.value);
                }}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              />
              <button
                onClick={() => loadTrialBalance()}
                disabled={loadingTB}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
                title="Refresh Trial Balance"
              >
                <RefreshCw className={`h-4 w-4 ${loadingTB ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex items-center gap-3">
              {trialBalance && (
                <span
                  className={`text-xs px-2.5 py-1 rounded-full font-medium border flex items-center gap-1.5 ${
                    trialBalance.isBalanced
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  }`}
                >
                  {trialBalance.isBalanced ? (
                    <>
                      <CheckCircle className="h-3.5 w-3.5" />
                      Balanced
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5" />
                      Difference: {trialBalance.discrepancy} {trialBalance.currency}
                    </>
                  )}
                </span>
              )}

              <button
                onClick={handleExportTBCsv}
                disabled={!trialBalance || trialBalance.rows.length === 0}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-xs border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Account Code</th>
                    <th className="px-4 py-3">Account Name</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Debit ({trialBalance?.currency || 'INR'})</th>
                    <th className="px-4 py-3 text-right">Credit ({trialBalance?.currency || 'INR'})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 font-mono">
                  {loadingTB ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500 font-sans">
                        Calculating Trial Balance...
                      </td>
                    </tr>
                  ) : !trialBalance || trialBalance.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500 font-sans">
                        No posted transactions recorded as of {asOfDateTB}.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {trialBalance.rows.map((row) => (
                        <tr key={row.accountId} className="hover:bg-slate-800/30 transition-colors">
                          <td className="px-4 py-2.5 text-slate-200 font-bold">{row.code}</td>
                          <td className="px-4 py-2.5 font-sans text-slate-300">{row.name}</td>
                          <td className="px-4 py-2.5 font-sans">
                            <span className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded-md border ${typeColorBadge[row.type as AccountType] || ''}`}>
                              {row.type}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-200">
                            {row.debit !== '0.00' ? row.debit : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-200">
                            {row.credit !== '0.00' ? row.credit : '—'}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-slate-950 font-bold border-t-2 border-slate-700 text-slate-100">
                        <td colSpan={3} className="px-4 py-3 font-sans text-right">
                          Total:
                        </td>
                        <td className="px-4 py-3 text-right text-indigo-400">
                          {trialBalance.totalDebit}
                        </td>
                        <td className="px-4 py-3 text-right text-indigo-400">
                          {trialBalance.totalCredit}
                        </td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 6: PROFIT & LOSS */}
      {/* ============================================================ */}
      {canReadReports && activeTab === 'profitAndLoss' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-400">From:</label>
              <input
                type="date"
                value={startDatePL}
                onChange={(e) => setStartDatePL(e.target.value)}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              />
              <label className="text-xs font-medium text-slate-400">To:</label>
              <input
                type="date"
                value={endDatePL}
                onChange={(e) => setEndDatePL(e.target.value)}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              />
              <button
                onClick={() => loadProfitAndLoss()}
                disabled={loadingPL}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
                title="Run Profit & Loss"
              >
                <RefreshCw className={`h-4 w-4 ${loadingPL ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <button
              onClick={handleExportPLCsv}
              disabled={!profitAndLoss}
              className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm space-y-6">
            {loadingPL ? (
              <div className="py-8 text-center text-slate-500">Generating Profit & Loss Statement...</div>
            ) : !profitAndLoss ? (
              <div className="py-8 text-center text-slate-500">Select date range and click refresh.</div>
            ) : (
              <div className="space-y-6 max-w-4xl mx-auto">
                {/* Operating Revenue */}
                <div>
                  <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider mb-2 border-b border-slate-800 pb-1 flex justify-between">
                    <span>Operating Revenue</span>
                    <span className="font-mono">{profitAndLoss.currency} {profitAndLoss.operatingRevenue.total}</span>
                  </h3>
                  {profitAndLoss.operatingRevenue.items.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-1">No revenue posted in period</p>
                  ) : (
                    <div className="divide-y divide-slate-800/40 text-sm">
                      {profitAndLoss.operatingRevenue.items.map((it) => (
                        <div key={it.accountId} className="flex justify-between py-1.5 text-slate-300">
                          <span>{it.code} - {it.name}</span>
                          <span className="font-mono">{it.amount}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Cost of Goods Sold */}
                <div>
                  <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider mb-2 border-b border-slate-800 pb-1 flex justify-between">
                    <span>Cost of Goods Sold (COGS)</span>
                    <span className="font-mono">{profitAndLoss.currency} {profitAndLoss.costOfGoodsSold.total}</span>
                  </h3>
                  {profitAndLoss.costOfGoodsSold.items.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-1">No direct COGS recognized in period</p>
                  ) : (
                    <div className="divide-y divide-slate-800/40 text-sm">
                      {profitAndLoss.costOfGoodsSold.items.map((it) => (
                        <div key={it.accountId} className="flex justify-between py-1.5 text-slate-300">
                          <span>{it.code} - {it.name}</span>
                          <span className="font-mono">{it.amount}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Gross Profit Callout */}
                <div className="flex justify-between items-center p-3 rounded-lg bg-slate-950 border border-slate-800 font-bold">
                  <span className="text-slate-200">GROSS PROFIT</span>
                  <span className="font-mono text-indigo-400 text-base">
                    {profitAndLoss.currency} {profitAndLoss.grossProfit}
                  </span>
                </div>

                {/* Operating Expenses */}
                <div>
                  <h3 className="text-xs uppercase font-bold text-slate-400 tracking-wider mb-2 border-b border-slate-800 pb-1 flex justify-between">
                    <span>Operating Expenses</span>
                    <span className="font-mono">{profitAndLoss.currency} {profitAndLoss.operatingExpenses.total}</span>
                  </h3>
                  {profitAndLoss.operatingExpenses.items.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-1">No operating expenses posted in period</p>
                  ) : (
                    <div className="divide-y divide-slate-800/40 text-sm">
                      {profitAndLoss.operatingExpenses.items.map((it) => (
                        <div key={it.accountId} className="flex justify-between py-1.5 text-slate-300">
                          <span>{it.code} - {it.name}</span>
                          <span className="font-mono">{it.amount}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Net Income Summary */}
                <div className={`flex justify-between items-center p-4 rounded-xl border font-bold text-lg ${
                  !profitAndLoss.netIncome.startsWith('-')
                    ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400'
                    : 'bg-rose-950/20 border-rose-500/30 text-rose-400'
                }`}>
                  <span>NET {!profitAndLoss.netIncome.startsWith('-') ? 'INCOME' : 'LOSS'}</span>
                  <span className="font-mono">
                    {profitAndLoss.currency} {profitAndLoss.netIncome}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 7: BALANCE SHEET */}
      {/* ============================================================ */}
      {canReadReports && activeTab === 'balanceSheet' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-400">As of Date:</label>
              <input
                type="date"
                value={asOfDateBS}
                onChange={(e) => {
                  setAsOfDateBS(e.target.value);
                  loadBalanceSheet(e.target.value);
                }}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
              />
              <button
                onClick={() => loadBalanceSheet()}
                disabled={loadingBS}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
                title="Refresh Balance Sheet"
              >
                <RefreshCw className={`h-4 w-4 ${loadingBS ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex items-center gap-3">
              {balanceSheet && (
                <span
                  className={`text-xs px-2.5 py-1 rounded-full font-medium border flex items-center gap-1.5 ${
                    balanceSheet.isBalanced
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                  }`}
                >
                  {balanceSheet.isBalanced ? (
                    <>
                      <CheckCircle className="h-3.5 w-3.5" />
                      Balanced
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5" />
                      Diff: {balanceSheet.discrepancy} {balanceSheet.currency}
                    </>
                  )}
                </span>
              )}

              <button
                onClick={handleExportBSCsv}
                disabled={!balanceSheet}
                className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 rounded-lg text-sm font-medium transition-colors border border-slate-700"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left Column: Assets */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Scale className="h-4 w-4 text-emerald-400" />
                    Assets
                  </h3>
                  <span className="font-mono text-emerald-400 font-bold">
                    {balanceSheet?.currency || 'INR'} {balanceSheet?.assets.total || '0.00'}
                  </span>
                </div>

                {loadingBS ? (
                  <p className="text-xs text-slate-500 italic py-4">Loading Assets...</p>
                ) : !balanceSheet || balanceSheet.assets.items.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4">No assets recorded</p>
                ) : (
                  <div className="divide-y divide-slate-800/40 text-sm">
                    {balanceSheet.assets.items.map((it) => (
                      <div key={it.accountId} className="flex justify-between py-2 text-slate-300">
                        <span>{it.code} - {it.name}</span>
                        <span className="font-mono">{it.amount}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 pt-4 border-t-2 border-slate-700 flex justify-between font-bold text-base text-slate-100">
                <span>TOTAL ASSETS</span>
                <span className="font-mono text-emerald-400">
                  {balanceSheet?.totalAssets || '0.00'}
                </span>
              </div>
            </div>

            {/* Right Column: Liabilities & Equity */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm flex flex-col justify-between">
              <div className="space-y-6">
                {/* Liabilities */}
                <div>
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <Scale className="h-4 w-4 text-amber-400" />
                      Liabilities
                    </h3>
                    <span className="font-mono text-amber-400 font-bold">
                      {balanceSheet?.currency || 'INR'} {balanceSheet?.liabilities.total || '0.00'}
                    </span>
                  </div>

                  {loadingBS ? (
                    <p className="text-xs text-slate-500 italic py-2">Loading Liabilities...</p>
                  ) : !balanceSheet || balanceSheet.liabilities.items.length === 0 ? (
                    <p className="text-xs text-slate-500 italic py-2">No liabilities recorded</p>
                  ) : (
                    <div className="divide-y divide-slate-800/40 text-sm">
                      {balanceSheet.liabilities.items.map((it) => (
                        <div key={it.accountId} className="flex justify-between py-1.5 text-slate-300">
                          <span>{it.code} - {it.name}</span>
                          <span className="font-mono">{it.amount}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Equity */}
                <div>
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <PieChart className="h-4 w-4 text-purple-400" />
                      Equity
                    </h3>
                    <span className="font-mono text-purple-400 font-bold">
                      {balanceSheet?.currency || 'INR'} {balanceSheet?.equity.total || '0.00'}
                    </span>
                  </div>

                  {loadingBS ? (
                    <p className="text-xs text-slate-500 italic py-2">Loading Equity...</p>
                  ) : !balanceSheet ? (
                    <p className="text-xs text-slate-500 italic py-2">No equity recorded</p>
                  ) : (
                    <div className="divide-y divide-slate-800/40 text-sm">
                      {balanceSheet.equity.items.map((it) => (
                        <div key={it.accountId} className="flex justify-between py-1.5 text-slate-300">
                          <span>{it.code} - {it.name}</span>
                          <span className="font-mono">{it.amount}</span>
                        </div>
                      ))}
                      <div className="flex justify-between py-1.5 text-indigo-300 italic font-medium">
                        <span>Current Period Earnings / (Loss)</span>
                        <span className="font-mono">{balanceSheet.equity.currentPeriodEarnings}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 pt-4 border-t-2 border-slate-700 flex justify-between font-bold text-base text-slate-100">
                <span>TOTAL LIABILITIES & EQUITY</span>
                <span className="font-mono text-purple-400">
                  {balanceSheet?.totalLiabilitiesAndEquity || '0.00'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: ADD PERIOD */}
      {/* ============================================================ */}
      {showPeriodModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Calendar className="h-5 w-5 text-indigo-400" />
              New Accounting Period
            </h2>

            <form onSubmit={handleCreatePeriod} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Period Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. November 2026"
                  value={newPeriod.name}
                  onChange={(e) => setNewPeriod({ ...newPeriod, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Start Date *</label>
                  <input
                    type="date"
                    required
                    value={newPeriod.startDate}
                    onChange={(e) => setNewPeriod({ ...newPeriod, startDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">End Date *</label>
                  <input
                    type="date"
                    required
                    value={newPeriod.endDate}
                    onChange={(e) => setNewPeriod({ ...newPeriod, endDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowPeriodModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  Save Period
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: ADD ACCOUNT */}
      {/* ============================================================ */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <FolderTree className="h-5 w-5 text-indigo-400" />
              Add Chart of Accounts Node
            </h2>

            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Account Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 1010"
                    value={newAccount.code}
                    onChange={(e) =>
                      setNewAccount({ ...newAccount, code: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 font-mono focus:outline-hidden focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Account Type *
                  </label>
                  <select
                    value={newAccount.type}
                    onChange={(e) =>
                      setNewAccount({ ...newAccount, type: e.target.value as AccountType })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                  >
                    <option value="ASSET">Asset</option>
                    <option value="LIABILITY">Liability</option>
                    <option value="EQUITY">Equity</option>
                    <option value="INCOME">Income</option>
                    <option value="EXPENSE">Expense</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Account Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Cash in Checking Bank Account"
                  value={newAccount.name}
                  onChange={(e) => setNewAccount({ ...newAccount, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Parent Grouping Account (Optional)
                </label>
                <select
                  value={newAccount.parentId || ''}
                  onChange={(e) =>
                    setNewAccount({ ...newAccount, parentId: e.target.value || null })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                >
                  <option value="">None (Top-Level Node)</option>
                  {accounts
                    .filter((a) => a.isGroup && a.type === newAccount.type)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} - {a.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center gap-6 py-2">
                <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={newAccount.isGroup}
                    onChange={(e) => setNewAccount({ ...newAccount, isGroup: e.target.checked })}
                    className="rounded-sm bg-slate-950 border-slate-800 text-indigo-600 focus:ring-0"
                  />
                  Is Grouping Account (Parent only, non-posting)
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={newAccount.isActive}
                    onChange={(e) => setNewAccount({ ...newAccount, isActive: e.target.checked })}
                    className="rounded-sm bg-slate-950 border-slate-800 text-indigo-600 focus:ring-0"
                  />
                  Active
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Optional notes or details..."
                  value={newAccount.description || ''}
                  onChange={(e) => setNewAccount({ ...newAccount, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  Save Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: CREATE JOURNAL ENTRY */}
      {/* ============================================================ */}
      {showJournalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <FileText className="h-5 w-5 text-indigo-400" />
                New General Ledger Journal Entry
              </h2>
              <span
                className={`text-xs px-2.5 py-1 rounded-full font-medium border flex items-center gap-1.5 ${
                  isBalanced
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                    : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                }`}
              >
                {isBalanced ? (
                  <>
                    <CheckCircle className="h-3.5 w-3.5" />
                    Balanced Entry
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3.5 w-3.5" />
                    Difference: {Math.abs(totalDebit - totalCredit).toFixed(2)}
                  </>
                )}
              </span>
            </div>

            <form onSubmit={handleCreateJournal} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Entry Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={newJournal.entryDate}
                    onChange={(e) =>
                      setNewJournal({ ...newJournal, entryDate: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Reference / Voucher #
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Bank Ref #9921"
                    value={newJournal.reference}
                    onChange={(e) =>
                      setNewJournal({ ...newJournal, reference: e.target.value })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Initial Status *
                  </label>
                  <select
                    value={newJournal.status}
                    onChange={(e) =>
                      setNewJournal({
                        ...newJournal,
                        status: e.target.value as JournalStatus,
                      })
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                  >
                    <option value="DRAFT">Save as Draft (Editable)</option>
                    {canPost && <option value="POSTED">Post Directly to Ledger</option>}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Description / Narration *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Narration explaining this financial entry..."
                  value={newJournal.description}
                  onChange={(e) =>
                    setNewJournal({ ...newJournal, description: e.target.value })
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 focus:outline-hidden focus:border-indigo-500"
                />
              </div>

              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Journal Lines (Minimum 2)
                  </h3>
                  <button
                    type="button"
                    onClick={addJournalLine}
                    className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Line
                  </button>
                </div>

                <div className="space-y-2 border border-slate-800 rounded-lg p-2 bg-slate-950/60">
                  {newJournal.lines.map((line, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-900/40 p-2 rounded-md border border-slate-800/80"
                    >
                      <div className="col-span-5">
                        <select
                          required
                          value={line.accountId}
                          onChange={(e) => updateJournalLine(idx, 'accountId', e.target.value)}
                          className="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 focus:outline-hidden focus:border-indigo-500"
                        >
                          <option value="">Select Posting Account...</option>
                          {accounts
                            .filter((a) => !a.isGroup && a.isActive)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.code} - {a.name} ({a.type})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="col-span-3">
                        <input
                          type="text"
                          placeholder="Line note..."
                          value={line.description}
                          onChange={(e) => updateJournalLine(idx, 'description', e.target.value)}
                          className="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 focus:outline-hidden focus:border-indigo-500"
                        />
                      </div>

                      <div className="col-span-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Debit"
                          value={line.debit === 0 ? '' : line.debit}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            updateJournalLine(idx, 'debit', val);
                            if (val > 0) updateJournalLine(idx, 'credit', 0);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 font-mono text-right focus:outline-hidden focus:border-indigo-500"
                        />
                      </div>

                      <div className="col-span-2 flex items-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Credit"
                          value={line.credit === 0 ? '' : line.credit}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            updateJournalLine(idx, 'credit', val);
                            if (val > 0) updateJournalLine(idx, 'debit', 0);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-950 border border-slate-800 rounded-md text-xs text-slate-200 font-mono text-right focus:outline-hidden focus:border-indigo-500"
                        />
                        {newJournal.lines.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeJournalLine(idx)}
                            className="text-slate-500 hover:text-rose-400 p-1"
                            title="Remove line"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  <div className="grid grid-cols-12 gap-2 p-2 font-mono text-xs font-semibold border-t border-slate-800 text-slate-200">
                    <div className="col-span-8 text-right pr-2">Totals:</div>
                    <div className="col-span-2 text-right">{totalDebit.toFixed(2)}</div>
                    <div className="col-span-2 text-right pr-4">{totalCredit.toFixed(2)}</div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowJournalModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={newJournal.status === 'POSTED' && !isBalanced}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  {newJournal.status === 'POSTED' ? 'Post to Ledger' : 'Save Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: VIEW JOURNAL DETAILS */}
      {/* ============================================================ */}
      {selectedJournal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-3xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileText className="h-5 w-5 text-indigo-400" />
                  Journal Entry {selectedJournal.entryNumber}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Date: {new Date(selectedJournal.entryDate).toISOString().slice(0, 10)} |
                  Currency: {selectedJournal.currency} | Source: {selectedJournal.sourceType || 'MANUAL'}
                </p>
              </div>

              <div>
                {selectedJournal.status === 'POSTED' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    <Lock className="h-3.5 w-3.5" />
                    POSTED
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                    <FileText className="h-3.5 w-3.5" />
                    DRAFT
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-950 p-3 rounded-lg border border-slate-800">
              <div>
                <span className="text-slate-400">Narration / Description:</span>
                <p className="text-slate-200 mt-0.5 font-medium">{selectedJournal.description}</p>
              </div>
              <div>
                <span className="text-slate-400">Reference:</span>
                <p className="text-slate-200 mt-0.5 font-medium">
                  {selectedJournal.reference || '—'}
                </p>
              </div>
            </div>

            <div className="border border-slate-800 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2">Account</th>
                    <th className="px-3 py-2">Line Narration</th>
                    <th className="px-3 py-2 text-right">Debit</th>
                    <th className="px-3 py-2 text-right">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {selectedJournal.lines.map((l, i) => (
                    <tr key={i} className="hover:bg-slate-800/20">
                      <td className="px-3 py-2 font-sans font-medium text-slate-200">
                        {l.account ? `${l.account.code} - ${l.account.name}` : l.accountId}
                      </td>
                      <td className="px-3 py-2 font-sans text-slate-400">
                        {l.description || '—'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {Number(l.debit) > 0 ? Number(l.debit).toFixed(2) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {Number(l.credit) > 0 ? Number(l.credit).toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-950 font-bold border-t border-slate-800 text-slate-200">
                    <td colSpan={2} className="px-3 py-2 text-right font-sans">
                      Totals:
                    </td>
                    <td className="px-3 py-2 text-right">
                      {Number(selectedJournal.totalDebit).toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {Number(selectedJournal.totalCredit).toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-800">
              <div className="text-xs text-slate-500">
                {selectedJournal.postedAt && (
                  <span>
                    Posted on {new Date(selectedJournal.postedAt).toLocaleString()}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedJournal(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm font-medium transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


export const Accounting: React.FC = () => {
  const { user, company } = useAuth();
  if (!company?.id || !user || !reportPermissions(user, 'accounting.read')) {
    return <div role="alert" className="p-6 text-slate-400">You do not have permission to view accounting records.</div>;
  }
  return <AccountingContent key={`${company.id}:${user.id}:${user.role}:${(user.permissions || []).join(',')}`} />;
};

export default Accounting;
