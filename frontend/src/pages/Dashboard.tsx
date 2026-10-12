import React from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useNavigate } from 'react-router-dom';
import { KpiCard } from '../components/ui/KpiCard';
import { StatusBadge } from '../components/ui/StatusBadge';
import { MonthlySalesChart, InvoiceStatusDonut } from '../components/ui/Charts';
import {
  demoKpis,
  demoMonthlySales,
  demoInvoiceStatusBreakdown,
  getDemoInvoices,
  getDemoActivities,
  formatCurrency,
} from '../data/demoData';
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
  Clock,
  ExternalLink,
} from 'lucide-react';

export const Dashboard: React.FC = () => {
  const { user, company } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const currency = company?.currency || 'INR';
  const recentInvoices = getDemoInvoices(currency);
  const activities = getDemoActivities(currency);

  // Greeting by hour
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const handleQuickAction = (actionName: string, targetRoute?: string) => {
    if (targetRoute) {
      navigate(targetRoute);
      showToast(`Navigating to ${actionName}...`, 'info');
    } else {
      showToast(`Action '${actionName}' ready for Phase 4 transaction entry`, 'info');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Welcome Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-950/70 via-slate-900 to-indigo-950/60 border border-slate-800 p-6 sm:p-8 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Multi-Tenant Production Workspace</span>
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
              <span>RLS Tenant Isolated</span>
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
        <KpiCard
          title="Total Revenue (YTD)"
          value={demoKpis.totalRevenue}
          isCurrency={true}
          currency={currency}
          timeframe="FY 2026-2027"
          trendPercentage={demoKpis.revenueGrowth}
          trendDirection="up"
          icon={<TrendingUp className="w-5 h-5 text-blue-400" />}
          iconBgColor="bg-blue-600/10 text-blue-400 border-blue-500/20"
        />

        <KpiCard
          title="Accounts Receivable"
          value={demoKpis.receivables}
          isCurrency={true}
          currency={currency}
          timeframe="Outstanding invoices"
          icon={<Receipt className="w-5 h-5 text-amber-400" />}
          iconBgColor="bg-amber-600/10 text-amber-400 border-amber-500/20"
        />

        <KpiCard
          title="Accounts Payable"
          value={demoKpis.payables}
          isCurrency={true}
          currency={currency}
          timeframe="Vendor commitments"
          icon={<CreditCard className="w-5 h-5 text-indigo-400" />}
          iconBgColor="bg-indigo-600/10 text-indigo-400 border-indigo-500/20"
        />

        <KpiCard
          title="Active Customers"
          value={demoKpis.activeCustomers}
          timeframe="Commercial accounts"
          trendPercentage={8.5}
          trendDirection="up"
          icon={<Users className="w-5 h-5 text-emerald-400" />}
          iconBgColor="bg-emerald-600/10 text-emerald-400 border-emerald-500/20"
        />

        <KpiCard
          title="Total Inventory SKU"
          value={demoKpis.totalProducts}
          timeframe="Catalog items active"
          icon={<Package className="w-5 h-5 text-blue-400" />}
          iconBgColor="bg-blue-600/10 text-blue-400 border-blue-500/20"
        />

        <KpiCard
          title="Low Stock Alerts"
          value={`${demoKpis.lowStockCount} Items`}
          timeframe="Reorder threshold hit"
          trendPercentage={2.0}
          trendDirection="down"
          icon={<AlertTriangle className="w-5 h-5 text-rose-400" />}
          iconBgColor="bg-rose-600/10 text-rose-400 border-rose-500/20"
        />
      </div>

      {/* 4. Visualizations / Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <MonthlySalesChart data={demoMonthlySales} currency={currency} />
        </div>
        <div>
          <InvoiceStatusDonut items={demoInvoiceStatusBreakdown} />
        </div>
      </div>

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

          <div className="overflow-x-auto">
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
                {recentInvoices.slice(0, 5).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-2.5 px-3 font-mono text-white font-medium">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-200 truncate max-w-[150px]">
                      {inv.customerName}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-white">
                      {formatCurrency(inv.total, currency)}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">
                      {inv.dueDate}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Real-Time Activity Feed (1 col) */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-white">Audit &amp; Activity Log</h2>
              <p className="text-xs text-slate-400">Tenant audit trail events</p>
            </div>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>

          <div className="space-y-4 overflow-y-auto max-h-[300px] pr-1">
            {activities.map((act) => (
              <div key={act.id} className="flex items-start space-x-3 text-xs">
                <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700/80 flex items-center justify-center font-bold text-[11px] text-blue-400 shrink-0">
                  {act.user.slice(0, 1)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-slate-200">
                    <span className="font-semibold text-white">{act.user}</span>{' '}
                    <span className="text-slate-400">{act.action}</span>
                  </p>
                  <p className="text-[11px] font-mono text-blue-400 truncate">
                    {act.details}
                  </p>
                  <span className="text-[10px] text-slate-500 flex items-center space-x-1 mt-0.5">
                    <Clock className="w-2.5 h-2.5" />
                    <span>{act.timestamp}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-auto pt-3 border-t border-slate-800/80 text-center">
            <button
              onClick={() => navigate('/workspace/security')}
              className="text-xs text-slate-400 hover:text-white transition inline-flex items-center space-x-1"
            >
              <span>View full security audit matrix</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

