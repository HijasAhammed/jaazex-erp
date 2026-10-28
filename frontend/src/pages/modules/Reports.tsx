import { operationalReportPermissions, reportPermissions, reportErrorMessage } from '../../utils/report-permissions';
import { isReportPayload } from '../../utils/report-payload';
import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TableSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ReportService } from '../../services/report.service';
import {
  FileText,
  Download,
  Search,
  Calendar,
  Layers,
  ShoppingBag,
  TrendingUp,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';

type ReportTab = 'sales' | 'purchasing' | 'inventory' | 'tax' | 'expenses';

const ReportsContent: React.FC = () => {
  const { company, user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ReportTab>(() => (['sales', 'purchasing', 'inventory', 'tax', 'expenses'] as ReportTab[]).find(kind => kind === 'purchasing' ? ['purchase_orders', 'supplier_bills', 'supplier_payments'].some(type => operationalReportPermissions(user, kind, type)) : operationalReportPermissions(user, kind)) || 'sales');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Common filters
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;

  // Specific sub-filters
  const [salesStatus, setSalesStatus] = useState<string>('all');
  const [purchasingType, setPurchasingType] = useState<string>(() => ['purchase_orders', 'supplier_bills', 'supplier_payments'].find(type => operationalReportPermissions(user, 'purchasing', type)) || 'purchase_orders');
  const [inventoryType, setInventoryType] = useState<string>('balances');

  // Report Data
  const [reportData, setReportData] = useState<any>(null);

  const canRead = operationalReportPermissions(user, activeTab, purchasingType, inventoryType);
  const fetchReport = useCallback(async () => {
    if (!canRead) { setReportData(null); setError('You do not have permission to access this report.'); return; }
    if (activeTab === 'expenses') return; // Handled separately as pending migration

    setLoading(true);
    setError(null);

    const baseParams: Record<string, unknown> = {
      page,
      limit,
      ...(from && !(activeTab === 'inventory' && inventoryType === 'balances') ? { from } : {}),
      ...(to && !(activeTab === 'inventory' && inventoryType === 'balances') ? { to } : {}),
      ...(search ? { search } : {}),
    };

    try {
      if (activeTab === 'sales') {
        const params = {
          ...baseParams,
          ...(salesStatus !== 'all' ? { status: salesStatus } : {}),
        };
        const res = await ReportService.getSalesReport(params);
        if (res.success && isReportPayload(res.data)) {
          setReportData(res.data);
        } else {
          setError(res.error?.message || 'Failed to load sales report');
        }
      } else if (activeTab === 'purchasing') {
        const params = {
          ...baseParams,
          type: purchasingType,
        };
        const res = await ReportService.getPurchasingReport(params);
        if (res.success && isReportPayload(res.data)) {
          setReportData(res.data);
        } else {
          setError(res.error?.message || 'Failed to load purchasing report');
        }
      } else if (activeTab === 'inventory') {
        const params = {
          ...baseParams,
          type: inventoryType,
        };
        const res = await ReportService.getInventoryReport(params);
        if (res.success && isReportPayload(res.data)) {
          setReportData(res.data);
        } else {
          setError(res.error?.message || 'Failed to load inventory report');
        }
      } else if (activeTab === 'tax') {
        const res = await ReportService.getTaxSummaryReport(baseParams);
        if (res.success && isReportPayload(res.data)) {
          setReportData(res.data);
        } else {
          setError(res.error?.message || 'Failed to load tax summary report');
        }
      }
    } catch (err: any) {
      const msg = reportErrorMessage(err, 'An error occurred fetching the report');
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeTab, from, to, search, page, salesStatus, purchasingType, inventoryType, canRead]);

  useEffect(() => {
    setPage(1);
  }, [activeTab, salesStatus, purchasingType, inventoryType, from, to]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleExportCsv = async () => {
    if (!canRead) return;
    if (activeTab === 'expenses') {
      showToast('Expenses report export is not available yet.', 'error');
      return;
    }

    setExporting(true);
    const dateStr = new Date().toISOString().slice(0, 10);
    const baseParams: Record<string, unknown> = {
      ...(from && !(activeTab === 'inventory' && inventoryType === 'balances') ? { from } : {}),
      ...(to && !(activeTab === 'inventory' && inventoryType === 'balances') ? { to } : {}),
      ...(search ? { search } : {}),
    };

    try {
      if (activeTab === 'sales') {
        await ReportService.downloadCsv(
          'sales',
          { ...baseParams, ...(salesStatus !== 'all' ? { status: salesStatus } : {}) },
          `sales-report-${dateStr}.csv`
        );
      } else if (activeTab === 'purchasing') {
        await ReportService.downloadCsv(
          'purchasing',
          { ...baseParams, type: purchasingType },
          `purchasing-${purchasingType}-${dateStr}.csv`
        );
      } else if (activeTab === 'inventory') {
        await ReportService.downloadCsv(
          'inventory',
          { ...baseParams, type: inventoryType },
          `inventory-${inventoryType}-${dateStr}.csv`
        );
      } else if (activeTab === 'tax') {
        await ReportService.downloadCsv(
          'tax-summary',
          baseParams,
          `tax-summary-${dateStr}.csv`
        );
      }
      showToast('CSV Export downloaded successfully', 'success');
    } catch (err: any) {
      showToast(reportErrorMessage(err, 'Failed to download CSV export'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const currencySymbol = company?.currency === 'AED' ? 'AED ' : '₹ ';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Operational Reports & Exports"
        description="Tenant-isolated, real-time business reports computed directly from verified ledger transactions"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={fetchReport}
              disabled={loading}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              onClick={handleExportCsv}
              disabled={!canRead || exporting || loading || activeTab === 'expenses'}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          </div>
        }
      />

      <p className="text-xs text-slate-400">CSV exports include all matching rows, up to 10,000 rows and 8 MiB. Dates use inclusive UTC calendar days; blank dates mean all dates. Stock balances show current stock without date filtering.</p>
      {/* Tabs */}
      <div className="flex border-b border-slate-800 space-x-2">
        {operationalReportPermissions(user, 'sales') && (
<button
          onClick={() => setActiveTab('sales')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'sales'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>Sales Invoices</span>
        </button>
        )}

        {['purchase_orders', 'supplier_bills', 'supplier_payments'].some(type => operationalReportPermissions(user, 'purchasing', type)) && (
<button
          onClick={() => setActiveTab('purchasing')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'purchasing'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Purchasing & Supply</span>
        </button>
        )}

        {operationalReportPermissions(user, 'inventory') && (
<button
          onClick={() => setActiveTab('inventory')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'inventory'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Inventory & Stock</span>
        </button>
        )}

        {operationalReportPermissions(user, 'tax') && (
<button
          onClick={() => setActiveTab('tax')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'tax'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Tax Engine Summary</span>
        </button>
        )}

        {operationalReportPermissions(user, 'expenses') && (
<button
          onClick={() => setActiveTab('expenses')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'expenses'
              ? 'border-amber-500 text-amber-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Expenses (Report Unavailable)</span>
        </button>
        )}
      </div>

      {/* Expenses Pending Notice */}
      {activeTab === 'expenses' && (
        <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-800/50 flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-semibold text-amber-200">
              Expense Reports Not Yet Available
            </h4>
            <p className="text-xs text-amber-300/80 mt-1 leading-relaxed">
              Expense reporting is not connected to this screen yet. If your account has access, open the Expenses module to view recorded expenses. No expense report is being generated here.
            </p>
          </div>
        </div>
      )}

      {/* Common Filter Bar */}
      {activeTab !== 'expenses' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Search */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search reference or party..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Date Filters */}
            <div className="flex items-center space-x-2 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={from} disabled={activeTab === 'inventory' && inventoryType === 'balances'}
                onChange={(e) => setFrom(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              />
              <span className="text-slate-500">to</span>
              <input
                type="date"
                value={to} disabled={activeTab === 'inventory' && inventoryType === 'balances'}
                onChange={(e) => setTo(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Tab-specific sub-filters */}
          <div className="flex items-center space-x-3 w-full md:w-auto justify-end">
            {activeTab === 'sales' && (
              <select
                value={salesStatus}
                onChange={(e) => setSalesStatus(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="all">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="FINALIZED">Finalized</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="PAID">Paid</option>
                <option value="OVERDUE">Overdue</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            )}

            {activeTab === 'purchasing' && (
              <select
                value={purchasingType}
                onChange={(e) => setPurchasingType(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                {operationalReportPermissions(user, 'purchasing', 'purchase_orders') && <option value="purchase_orders">Purchase Orders</option>}
                {operationalReportPermissions(user, 'purchasing', 'goods_receipts') && <option value="goods_receipts">Goods Receipts (GRN)</option>}
                {operationalReportPermissions(user, 'purchasing', 'supplier_bills') && <option value="supplier_bills">Supplier Bills</option>}
                {operationalReportPermissions(user, 'purchasing', 'supplier_payments') && <option value="supplier_payments">Supplier Payments</option>}
              </select>
            )}

            {activeTab === 'inventory' && (
              <select
                value={inventoryType}
                onChange={(e) => setInventoryType(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="balances">Stock Balances</option>
                {operationalReportPermissions(user, 'inventory', '', 'movements') && <option value="movements">Stock Movement Ledger</option>}
              </select>
            )}
          </div>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/50 flex items-center space-x-3 text-red-200 text-xs">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && <TableSkeleton rows={8} cols={6} />}

      {/* Report Content */}
      {!loading && !error && activeTab !== 'expenses' && (
        <div className="space-y-5">
          {/* Summary KPIs */}
          {reportData?.summary && (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {activeTab === 'sales' && (
                <>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Total Invoices</span>
                    <p className="text-base font-bold text-white mt-0.5">{reportData.summary.totalInvoices}</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Net Sales</span>
                    <p className="text-base font-bold text-white mt-0.5">{currencySymbol}{reportData.summary.totalNetSales}</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Total Tax</span>
                    <p className="text-base font-bold text-blue-400 mt-0.5">{currencySymbol}{reportData.summary.totalTax}</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Gross Total</span>
                    <p className="text-base font-bold text-white mt-0.5">{currencySymbol}{reportData.summary.totalGross}</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Total Collected</span>
                    <p className="text-base font-bold text-emerald-400 mt-0.5">{currencySymbol}{reportData.summary.totalPaid}</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Outstanding Balance</span>
                    <p className="text-base font-bold text-amber-400 mt-0.5">{currencySymbol}{reportData.summary.totalOutstanding}</p>
                  </div>
                </>
              )}

              {activeTab === 'tax' && (
                <>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Invoices Analyzed</span>
                    <p className="text-base font-bold text-white mt-0.5">{reportData.summary.invoiceCount}</p>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Taxable Base</span>
                    <p className="text-base font-bold text-white mt-0.5">{currencySymbol}{reportData.summary.totalTaxableAmount}</p>
                  </div>
                  {reportData.regime === 'GST' ? (
                    <>
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">CGST Output</span>
                        <p className="text-base font-bold text-blue-400 mt-0.5">{currencySymbol}{reportData.summary.cgstTotal}</p>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">SGST Output</span>
                        <p className="text-base font-bold text-blue-400 mt-0.5">{currencySymbol}{reportData.summary.sgstTotal}</p>
                      </div>
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                        <span className="text-[10px] text-slate-400 uppercase font-semibold">IGST Output</span>
                        <p className="text-base font-bold text-indigo-400 mt-0.5">{currencySymbol}{reportData.summary.igstTotal}</p>
                      </div>
                    </>
                  ) : (
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold">VAT Total</span>
                      <p className="text-base font-bold text-blue-400 mt-0.5">{currencySymbol}{reportData.summary.vatTotal}</p>
                    </div>
                  )}
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-3">
                    <span className="text-[10px] text-slate-400 uppercase font-semibold">Total Tax Output</span>
                    <p className="text-base font-bold text-white mt-0.5">{currencySymbol}{reportData.summary.totalTax}</p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Statutory Disclaimer on Tax Tab */}
          {activeTab === 'tax' && reportData?.statutoryDisclaimer && (
            <div className="p-3.5 rounded-lg bg-blue-950/30 border border-blue-900/40 text-blue-300 text-xs leading-relaxed">
              <span className="font-semibold uppercase tracking-wider block mb-0.5 text-blue-400 text-[10px]">
                Statutory Scope Notice
              </span>
              {reportData.statutoryDisclaimer}
            </div>
          )}

          {/* Tables */}
          {(!reportData?.data || reportData.data.length === 0) ? (
            <EmptyState
              title="No records found"
              description="No data matching the specified date range and filters was found."
            />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
              {activeTab === 'sales' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-semibold bg-slate-950/50">
                      <th className="py-3 px-4">Invoice #</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Subtotal</th>
                      <th className="py-3 px-4 text-right">Tax</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Paid</th>
                      <th className="py-3 px-4 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {reportData.data.map((row: any) => (
                      <tr key={row.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3 px-4 font-mono font-medium text-blue-400">{row.invoiceNumber}</td>
                        <td className="py-3 px-4 text-slate-300">{row.invoiceDate}</td>
                        <td className="py-3 px-4">
                          <span className="text-white font-medium">{row.customerName}</span>
                          <span className="text-[10px] text-slate-500 block">{row.customerCode}</span>
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-300">{currencySymbol}{row.subtotal}</td>
                        <td className="py-3 px-4 text-right font-mono text-slate-400">{currencySymbol}{row.totalTax}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-white">{currencySymbol}{row.totalAmount}</td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-400">{currencySymbol}{row.paidAmount}</td>
                        <td className="py-3 px-4 text-right font-mono text-amber-400">{currencySymbol}{row.balanceAmount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'purchasing' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-semibold bg-slate-950/50">
                      {purchasingType === 'purchase_orders' && (
                        <>
                          <th className="py-3 px-4">PO Number</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Supplier</th>
                          <th className="py-3 px-4">Warehouse</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Total Amount</th>
                        </>
                      )}
                      {purchasingType === 'goods_receipts' && (
                        <>
                          <th className="py-3 px-4">GRN Number</th>
                          <th className="py-3 px-4">Received Date</th>
                          <th className="py-3 px-4">PO Reference</th>
                          <th className="py-3 px-4">Supplier</th>
                          <th className="py-3 px-4">Warehouse</th>
                          <th className="py-3 px-4">Status</th>
                        </>
                      )}
                      {purchasingType === 'supplier_bills' && (
                        <>
                          <th className="py-3 px-4">Ref #</th>
                          <th className="py-3 px-4">Supplier Bill #</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Supplier</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Total</th>
                          <th className="py-3 px-4 text-right">Paid</th>
                          <th className="py-3 px-4 text-right">Balance</th>
                        </>
                      )}
                      {purchasingType === 'supplier_payments' && (
                        <>
                          <th className="py-3 px-4">Payment #</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Supplier</th>
                          <th className="py-3 px-4">Bill Ref</th>
                          <th className="py-3 px-4">Method</th>
                          <th className="py-3 px-4 text-right">Amount Paid</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {reportData.data.map((row: any) => (
                      <tr key={row.id} className="hover:bg-slate-800/30 transition">
                        {purchasingType === 'purchase_orders' && (
                          <>
                            <td className="py-3 px-4 font-mono font-medium text-blue-400">{row.orderNumber}</td>
                            <td className="py-3 px-4 text-slate-300">{row.orderDate}</td>
                            <td className="py-3 px-4 text-white">{row.supplierName}</td>
                            <td className="py-3 px-4 text-slate-400">{row.warehouseName}</td>
                            <td className="py-3 px-4"><StatusBadge status={row.status} /></td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-white">{currencySymbol}{row.totalAmount}</td>
                          </>
                        )}
                        {purchasingType === 'goods_receipts' && (
                          <>
                            <td className="py-3 px-4 font-mono font-medium text-emerald-400">{row.grnNumber}</td>
                            <td className="py-3 px-4 text-slate-300">{row.receivedDate}</td>
                            <td className="py-3 px-4 font-mono text-slate-400">{row.poNumber}</td>
                            <td className="py-3 px-4 text-white">{row.supplierName}</td>
                            <td className="py-3 px-4 text-slate-400">{row.warehouseName}</td>
                            <td className="py-3 px-4"><StatusBadge status={row.status} /></td>
                          </>
                        )}
                        {purchasingType === 'supplier_bills' && (
                          <>
                            <td className="py-3 px-4 font-mono font-medium text-blue-400">{row.internalRefNumber}</td>
                            <td className="py-3 px-4 font-mono text-slate-300">{row.supplierInvoiceNumber}</td>
                            <td className="py-3 px-4 text-slate-300">{row.invoiceDate}</td>
                            <td className="py-3 px-4 text-white">{row.supplierName}</td>
                            <td className="py-3 px-4"><StatusBadge status={row.status} /></td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-white">{currencySymbol}{row.totalAmount}</td>
                            <td className="py-3 px-4 text-right font-mono text-emerald-400">{currencySymbol}{row.paidAmount}</td>
                            <td className="py-3 px-4 text-right font-mono text-amber-400">{currencySymbol}{row.balanceAmount}</td>
                          </>
                        )}
                        {purchasingType === 'supplier_payments' && (
                          <>
                            <td className="py-3 px-4 font-mono font-medium text-emerald-400">{row.paymentNumber}</td>
                            <td className="py-3 px-4 text-slate-300">{row.paymentDate}</td>
                            <td className="py-3 px-4 text-white">{row.supplierName}</td>
                            <td className="py-3 px-4 font-mono text-slate-400">{row.billRefNumber}</td>
                            <td className="py-3 px-4 text-slate-300">{row.paymentMethod}</td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">{currencySymbol}{row.amount}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'inventory' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-semibold bg-slate-950/50">
                      {inventoryType === 'balances' ? (
                        <>
                          <th className="py-3 px-4">Product Name</th>
                          <th className="py-3 px-4">SKU</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4">Warehouse</th>
                          <th className="py-3 px-4 text-right">Quantity</th>
                          <th className="py-3 px-4 text-right">Avg Cost</th>
                          <th className="py-3 px-4 text-right">Total Valuation</th>
                          <th className="py-3 px-4">Status</th>
                        </>
                      ) : (
                        <>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Product</th>
                          <th className="py-3 px-4">Warehouse</th>
                          <th className="py-3 px-4">Movement Type</th>
                          <th className="py-3 px-4 text-right">Qty</th>
                          <th className="py-3 px-4 text-right">Balance After</th>
                          <th className="py-3 px-4">Performed By</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {reportData.data.map((row: any) => (
                      <tr key={row.id} className="hover:bg-slate-800/30 transition">
                        {inventoryType === 'balances' ? (
                          <>
                            <td className="py-3 px-4 font-medium text-white">{row.productName}</td>
                            <td className="py-3 px-4 font-mono text-slate-400">{row.sku}</td>
                            <td className="py-3 px-4 text-slate-400">{row.categoryName}</td>
                            <td className="py-3 px-4 text-slate-300">{row.warehouseName}</td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-white">{row.quantity} {row.unit}</td>
                            <td className="py-3 px-4 text-right font-mono text-slate-400">{currencySymbol}{row.unitCost}</td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">{currencySymbol}{row.totalValue}</td>
                            <td className="py-3 px-4"><StatusBadge status={row.stockStatus} /></td>
                          </>
                        ) : (
                          <>
                            <td className="py-3 px-4 text-slate-300">{row.date}</td>
                            <td className="py-3 px-4 font-medium text-white">{row.productName}</td>
                            <td className="py-3 px-4 text-slate-300">{row.warehouseName}</td>
                            <td className="py-3 px-4"><StatusBadge status={row.movementType} /></td>
                            <td className="py-3 px-4 text-right font-mono font-semibold text-white">{row.quantity}</td>
                            <td className="py-3 px-4 text-right font-mono text-slate-300">{row.balanceAfter}</td>
                            <td className="py-3 px-4 text-slate-400">{row.performedByName}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'tax' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-semibold bg-slate-950/50">
                      <th className="py-3 px-4">Invoice #</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Treatment</th>
                      <th className="py-3 px-4 text-right">Taxable Amount</th>
                      {reportData.regime === 'GST' ? (
                        <>
                          <th className="py-3 px-4 text-right">CGST</th>
                          <th className="py-3 px-4 text-right">SGST</th>
                          <th className="py-3 px-4 text-right">IGST</th>
                        </>
                      ) : (
                        <th className="py-3 px-4 text-right">VAT</th>
                      )}
                      <th className="py-3 px-4 text-right">Total Tax</th>
                      <th className="py-3 px-4 text-right">Total Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {reportData.data.map((row: any) => (
                      <tr key={row.id} className="hover:bg-slate-800/30 transition">
                        <td className="py-3 px-4 font-mono font-medium text-blue-400">{row.invoiceNumber}</td>
                        <td className="py-3 px-4 text-slate-300">{row.invoiceDate}</td>
                        <td className="py-3 px-4"><StatusBadge status={row.taxTreatment} /></td>
                        <td className="py-3 px-4 text-right font-mono text-slate-300">{currencySymbol}{row.taxableAmount}</td>
                        {reportData.regime === 'GST' ? (
                          <>
                            <td className="py-3 px-4 text-right font-mono text-blue-400">{currencySymbol}{row.cgstAmount}</td>
                            <td className="py-3 px-4 text-right font-mono text-blue-400">{currencySymbol}{row.sgstAmount}</td>
                            <td className="py-3 px-4 text-right font-mono text-indigo-400">{currencySymbol}{row.igstAmount}</td>
                          </>
                        ) : (
                          <td className="py-3 px-4 text-right font-mono text-blue-400">{currencySymbol}{row.vatAmount}</td>
                        )}
                        <td className="py-3 px-4 text-right font-mono font-semibold text-white">{currencySymbol}{row.totalTax}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">{currencySymbol}{row.totalAmount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Pagination Footer */}
              {reportData?.meta && reportData.meta.totalPages > 1 && (
                <div className="py-3 px-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Showing page {reportData.meta.page} of {reportData.meta.totalPages} ({reportData.meta.totalCount} items)
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={reportData.meta.page <= 1}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 transition"
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => setPage((p) => Math.min(reportData.meta.totalPages, p + 1))}
                      disabled={reportData.meta.page >= reportData.meta.totalPages}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-40 transition"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const Reports: React.FC = () => {
  const { company, user } = useAuth();
  if (!company?.id || !user || !reportPermissions(user, 'reports.read')) {
    return <div role="alert" className="p-6 text-slate-400">You do not have permission to access reports.</div>;
  }
  return <ReportsContent key={`${company.id}:${user.id}:${user.role}:${(user.permissions || []).join(',')}`} />;
};