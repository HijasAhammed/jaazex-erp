import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useNavigate } from 'react-router-dom';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useDashboardData } from '../hooks/useDashboardData';
import { formatCurrency } from '../data/demoData';
import { formatFinancialCurrency, moneyMinorUnits, salesBarHeight } from '../utils/financial-format';
import {
  Building2,
  TrendingUp,
  CreditCard,
  Users,
  Package,
  AlertTriangle,
  Receipt,
  Boxes,
  UserPlus,
  ArrowRight,
  ShieldCheck,
  Globe,
  RefreshCw,
} from 'lucide-react';

interface QueryStatus {
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  error: Error | null;
  refetch: () => unknown;
}

const QueryState: React.FC<{ query: QueryStatus; label: string; children: React.ReactNode }> = ({ query, label, children }) => {
  if (query.isPending) return (
    <div role="status" className="bg-slate-900 border border-slate-800 rounded-xl p-5 text-sm text-slate-400 animate-pulse">
      Loading {label.toLowerCase()}...
    </div>
  );
  if (query.isError) {
    const status = (query.error as { response?: { status?: number } } | null)?.response?.status;
    return (
      <div role="alert" className="bg-slate-900 border border-rose-500/30 rounded-xl p-5 space-y-3">
        <p className="text-sm text-slate-200">{label} could not be loaded.</p>
        <p className="text-xs text-slate-400">{status === 403 ? 'Unavailable for your permissions or subscription.' : 'Please try again.'}</p>
        <button type="button" onClick={() => { void query.refetch(); }} disabled={query.isFetching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-white disabled:opacity-50"
          aria-label={`Retry ${label.toLowerCase()}`}>
          <RefreshCw className="w-3.5 h-3.5" />Retry
        </button>
      </div>
    );
  }
  return <>{children}</>;
};

export const Dashboard: React.FC = () => {
  const { user, company, isAuthenticated, isLoading, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const currency = company?.currency || 'INR';
  // Login, registration and /auth/me return company separately from user.
  const sessionReady = isAuthenticated && !isLoading && !!company?.id && !!user?.id
    && (user.companyId === undefined || user.companyId === company.id);
  const dashboard = useDashboardData(company?.id, user?.id, sessionReady, user?.permissions || [], currency);
  const inventory = dashboard.inventory.data;
  const recentInvoices = dashboard.invoices.data || [];
  const financials = dashboard.financials.isError ? undefined : dashboard.financials.data;

  // Greeting by hour
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const handleQuickAction = (actionName: string, targetRoute: string) => {
    navigate(targetRoute);
    showToast(`Navigating to ${actionName}...`, 'info');
  };

  if (isLoading) return <div role="status" className="text-slate-400">Loading workspace...</div>;
  if (!sessionReady) return (
    <div role="alert" className="bg-slate-900 border border-rose-500/30 rounded-xl p-5 space-y-3">
      <p className="text-sm text-slate-200">Workspace could not be loaded. Refresh your profile to try again.</p>
      <div className="flex gap-3">
        <button type="button" onClick={() => { void refreshProfile(); }}
          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-white">Refresh profile</button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Welcome Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-950/70 via-slate-900 to-indigo-950/60 border border-slate-800 p-6 sm:p-8 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Company Workspace</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              {greeting}, {user?.fullName || 'Administrator'}
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Welcome to the commercial operations center for{' '}
              <span className="text-white font-semibold">{company?.name || 'Jaazex Tenant'}</span>.
            </p>
          </div>

          {/* Tenant Context Badges */}
          <div className="flex flex-wrap items-center gap-2.5 bg-slate-900/90 p-3 rounded-xl border border-slate-800">
            <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-200">
              <Building2 className="w-3.5 h-3.5 text-blue-400" />
              <span className="font-mono text-indigo-300 font-semibold">{company?.companyCode}</span>
            </div>

            <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-200">
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {company?.country === 'UAE' ? 'United Arab Emirates' : 'India'}
              </span>
              <span className="font-mono text-[11px] font-bold text-blue-400 px-1 bg-slate-900 rounded">
                {currency}
              </span>
            </div>

            <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Tenant-scoped Workspace</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Quick Actions Bar */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-400 px-2 uppercase tracking-wider">
          Quick Actions:
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleQuickAction('New Customer', '/customers')}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 hover:text-white border border-slate-700 transition"
          >
            <Users className="w-3.5 h-3.5 text-blue-400" />
            <span>+ Customer</span>
          </button>

          <button
            onClick={() => handleQuickAction('Create Invoice', '/invoices')}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shadow-sm transition"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>+ Create Invoice</span>
          </button>

          <button
            onClick={() => handleQuickAction('Add Product', '/products')}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 hover:text-white border border-slate-700 transition"
          >
            <Boxes className="w-3.5 h-3.5 text-indigo-400" />
            <span>+ Add Product</span>
          </button>

          <button
            onClick={() => handleQuickAction('Log Expense', '/expenses')}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 hover:text-white border border-slate-700 transition"
          >
            <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
            <span>+ Log Expense</span>
          </button>

          <button
            onClick={() => handleQuickAction('Invite User', '/users')}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 hover:text-white border border-slate-700 transition"
          >
            <UserPlus className="w-3.5 h-3.5 text-amber-400" />
            <span>+ Invite User</span>
          </button>
        </div>
      </div>

      {/* 3. Core KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <section aria-label="Invoiced sales">
          <QueryState query={dashboard.financials} label="Invoiced sales">
            <KpiCard
              title="Invoiced Sales — This Year"
              value={financials ? formatFinancialCurrency(financials.invoicedSales.netSales, financials.currency) : 'Unavailable'}
              timeframe={financials ? `Reporting Year ${financials.reportingPeriod.year} (excl. tax)` : 'Net sales (excl. tax)'}
              icon={<TrendingUp className="w-5 h-5 text-blue-400" />}
            />
          </QueryState>
        </section>
        <section aria-label="Accounts receivable">
          <QueryState query={dashboard.financials} label="Accounts receivable">
            <KpiCard
              title="Accounts Receivable"
              value={financials ? formatFinancialCurrency(financials.accountsReceivable.totalOutstanding, financials.currency) : 'Unavailable'}
              timeframe={
                financials
                  ? moneyMinorUnits(financials.accountsReceivable.overdue) > 0n
                    ? `${financials.overdueCount} overdue (${formatFinancialCurrency(financials.accountsReceivable.overdue, financials.currency)})`
                    : '0 overdue invoices'
                  : 'Balance totals not available'
              }
              icon={<Receipt className="w-5 h-5 text-amber-400" />}
              iconBgColor="bg-amber-600/10 text-amber-400 border-amber-500/20"
            />
          </QueryState>
        </section>
        <KpiCard
          title="Accounts Payable"
          value={financials?.accountsPayable.available ? formatFinancialCurrency(financials.accountsPayable.amount,financials.currency) : "Unavailable"}
          timeframe={financials?.accountsPayable.available ? `${formatFinancialCurrency(financials.accountsPayable.overdue,financials.currency)} overdue` : "Requires supplier finance access"}
          icon={<CreditCard className="w-5 h-5 text-indigo-400" />}
          iconBgColor="bg-indigo-600/10 text-indigo-400 border-indigo-500/20"
        />
        <section aria-label="Active customers">
          <QueryState query={dashboard.customers} label="Active customers">
            <KpiCard title="Active Customers" value={dashboard.customers.data ?? 'Unavailable'}
              timeframe={dashboard.customers.data === 0 ? 'No active customers yet' : 'Active customer records'}
              icon={<Users className="w-5 h-5 text-emerald-400" />} iconBgColor="bg-emerald-600/10 text-emerald-400 border-emerald-500/20" />
          </QueryState>
        </section>
        <section aria-label="Active products">
          <QueryState query={dashboard.products} label="Active products">
            <KpiCard title="Active Products" value={dashboard.products.data ?? 'Unavailable'}
              timeframe={dashboard.products.data === 0 ? 'No active products yet' : 'Unique active catalog products'}
              icon={<Package className="w-5 h-5 text-blue-400" />} />
          </QueryState>
        </section>
        <section aria-label="Low stock records">
          <QueryState query={dashboard.inventory} label="Low stock records">
            <KpiCard title="Low Stock Records" value={inventory?.lowStockCount ?? 'Unavailable'}
              timeframe="Excludes out-of-stock records" icon={<AlertTriangle className="w-5 h-5 text-rose-400" />}
              iconBgColor="bg-rose-600/10 text-rose-400 border-rose-500/20" />
          </QueryState>
        </section>
      </div>

      {/* 4. Financial Charts: Monthly Sales & Invoice Status Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section aria-label="Monthly sales chart" className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Monthly Sales — {financials?.reportingPeriod.year ?? 'This Year'}
              </h2>
              <p className="text-xs text-slate-400">Net sales (excl. tax) across 12 reporting months</p>
            </div>
            {financials && (
              <span className="text-xs font-mono font-semibold text-blue-400 bg-blue-950/60 border border-blue-900/60 px-2.5 py-1 rounded-lg">
                Total: {formatFinancialCurrency(financials.invoicedSales.netSales, financials.currency)}
              </span>
            )}
          </div>
          <QueryState query={dashboard.financials} label="Monthly sales chart">
            {financials && (
              <div className="space-y-4">
                {moneyMinorUnits(financials.invoicedSales.netSales) === 0n && (
                  <p className="text-xs text-slate-400">No invoiced sales recorded for {financials.reportingPeriod.year}.</p>
                )}
                {(() => {
                  const maxNet = financials.monthlySales.reduce((max, m) => {
                    const value = moneyMinorUnits(m.netSales);
                    return value > max ? value : max;
                  }, 0n);
                  return (
                    <div className="h-44 flex items-end justify-between gap-1.5 pt-6 pb-2 border-b border-slate-800">
                      {financials.monthlySales.map((m) => {
                        const net = moneyMinorUnits(m.netSales);
                        const heightPercent = salesBarHeight(m.netSales, maxNet);
                        return (
                          <div
                            key={m.month}
                            tabIndex={0}
                            aria-label={`${m.monthName}: ${formatFinancialCurrency(m.netSales, financials.currency)} (${m.invoiceCount} invoices)`}
                            className="flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
                            title={`${m.monthName}: ${formatFinancialCurrency(m.netSales, financials.currency)} (${m.invoiceCount} ${m.invoiceCount === 1 ? 'invoice' : 'invoices'})`}
                          >
                            <div className="w-full flex items-end justify-center h-full">
                              <div
                                className={`w-full max-w-[20px] rounded-t transition-all ${
                                  net > 0n ? 'bg-blue-500 group-hover:bg-blue-400 group-hover:shadow-lg group-hover:shadow-blue-500/30' : 'bg-slate-800/40 h-0.5'
                                }`}
                                style={{ height: `${heightPercent}%` }}
                              />
                            </div>
                            <span className="text-[11px] mt-2 text-slate-400 group-hover:text-white transition-colors">
                              {m.monthName.slice(0, 3)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                <p className="text-[11px] text-slate-500">Totals exclude tax. Growth comparisons are not available yet.</p>
              </div>
            )}
          </QueryState>
        </section>

        <section aria-label="Invoice status distribution" className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Invoice Status Distribution</h2>
                <p className="text-xs text-slate-400">Invoice records for {financials?.reportingPeriod.year ?? 'this year'}</p>
              </div>
              {financials && (
                <span className="text-xs font-mono font-semibold text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
                  {financials.invoiceStatusDistribution.total} Total
                </span>
              )}
            </div>

            <QueryState query={dashboard.financials} label="Invoice status distribution">
              {financials && (
                <div className="space-y-3">
                  {financials.invoiceStatusDistribution.total === 0 && (
                    <p className="text-xs text-slate-400 py-2">No invoices recorded yet.</p>
                  )}
                  {(() => {
                    const dist = financials.invoiceStatusDistribution;
                    const items = [
                      { status: 'PAID', label: 'Paid', count: dist.PAID, color: '#10b981', bg: 'bg-emerald-500' },
                      { status: 'PARTIALLY_PAID', label: 'Partially Paid', count: dist.PARTIALLY_PAID, color: '#3b82f6', bg: 'bg-blue-500' },
                      { status: 'FINALIZED', label: 'Finalized', count: dist.FINALIZED, color: '#f59e0b', bg: 'bg-amber-500' },
                      { status: 'DRAFT', label: 'Draft', count: dist.DRAFT, color: '#94a3b8', bg: 'bg-slate-400' },
                      { status: 'CANCELLED', label: 'Cancelled', count: dist.CANCELLED, color: '#f43f5e', bg: 'bg-rose-500' },
                    ];
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {items.map(item => {
                          const pct = dist.total > 0 ? Math.round((item.count / dist.total) * 100) : 0;
                          return (
                            <div key={item.status} className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-2.5 flex items-center justify-between">
                              <div className="flex items-center space-x-2">
                                <span className={`w-2 h-2 rounded-full ${item.bg}`} />
                                <span className="text-slate-300">{item.label}</span>
                              </div>
                              <div className="flex items-center space-x-1.5 font-mono">
                                <span className="font-semibold text-white">{item.count}</span>
                                <span className="text-[10px] text-slate-500">({pct}%)</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}
            </QueryState>
          </div>

          {financials && (
            <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                Overdue Invoices (all years)
              </span>
              <span className={`font-semibold font-mono px-2 py-0.5 rounded text-xs ${
                financials.overdueCount > 0 ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' : 'text-slate-400 bg-slate-800/50'
              }`}>
                {financials.overdueCount} overdue
              </span>
            </div>
          )}
        </section>
      </div>

      {/* 5. Tenant Inventory Summary */}
      <section aria-label="Inventory summary" className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-white mb-4">Inventory Summary</h2>
        <QueryState query={dashboard.inventory} label="Inventory summary">
          {inventory && <>
            {inventory.totalItems === 0 && <p className="text-xs text-slate-400 mb-4">No stock records yet.</p>}
            <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
              {[
                ['Stock records', inventory.totalItems.toLocaleString()],
                ['Healthy stock records', inventory.healthyCount.toLocaleString()],
                ['Low stock records', inventory.lowStockCount.toLocaleString()],
                ['Out-of-stock records', inventory.outOfStockCount.toLocaleString()],
                ['Active warehouses', inventory.warehouseCount.toLocaleString()],
                ['Inventory value', formatCurrency(inventory.totalInventoryValue, currency)],
              ].map(([label, value]) => <div key={label} className="bg-slate-950/60 rounded-lg p-3">
                <dt className="text-slate-400">{label}</dt><dd className="text-white font-semibold text-base mt-1">{value}</dd>
              </div>)}
            </dl>
            <p className="text-xs text-slate-400 mt-4">Stock records are product, warehouse and location balances. One product can have multiple stock records.</p>
          </>}
        </QueryState>
      </section>

      {/* 5. Recent Invoices & Operational Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Invoices Table (2 cols) */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Recent Invoices</h2>
              <p className="text-xs text-slate-400">Latest billing transactions for this workspace</p>
            </div>
            <button
              onClick={() => navigate('/invoices')}
              className="text-xs text-blue-400 hover:text-blue-300 font-medium flex items-center space-x-1"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <QueryState query={dashboard.invoices} label="Recent invoices">
          {recentInvoices.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No invoices yet for this company.</p>
          ) : <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/60 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Invoice #</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-2.5 px-3 font-mono text-white font-medium">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-200 truncate max-w-[150px]">
                      {inv.customerName}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-white">
                      {formatCurrency(inv.totalAmount, currency)}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">
                      {Number.isNaN(Date.parse(inv.dueDate)) ? 'Not available' : new Date(inv.dueDate).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
          </QueryState>
        </div>

        {/* Tenant activity remains unavailable until a customer audit endpoint exists. */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col">
          <h2 className="text-sm font-semibold text-white mb-3">Audit &amp; Activity Log</h2>
          <p className="text-xs text-slate-400">Activity history is not available on this dashboard yet.</p>
        </div>
      </div>
    </div>
  );
};
