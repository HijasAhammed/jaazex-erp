import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TableSkeleton } from '../../components/ui/LoadingSkeleton';
import { formatCurrency } from '../../data/demoData';
import { SalesService } from '../../services/sales.service';
import { MasterDataService } from '../../services/master-data.service';
import { InventoryService } from '../../services/inventory.service';
import {
  SalesOrder,
  CreateSalesOrderPayload,
  Quotation,
  CreateQuotationPayload,
} from '../../types/sales';
import {
  Search,
  Filter,
  Plus,
  CheckCircle,
  XCircle,
  Eye,
  Trash2,
  FileText,
  ShoppingBag,
  RefreshCw,
  FileCheck,
} from 'lucide-react';

export const Sales: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const currency = company?.currency || 'INR';

  // Mode: Sales Orders vs Quotations
  const [activeTab, setActiveTab] = useState<'orders' | 'quotations'>('orders');

  // Sales Orders state
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isCreateOrderModalOpen, setIsCreateOrderModalOpen] = useState(false);
  const [viewingOrder, setViewingOrder] = useState<SalesOrder | null>(null);

  // Quotations state
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [loadingQuotations, setLoadingQuotations] = useState(false);
  const [quotationSearch, setQuotationSearch] = useState('');
  const [quotationStatusFilter, setQuotationStatusFilter] = useState<string>('all');
  const [isCreateQuotationModalOpen, setIsCreateQuotationModalOpen] = useState(false);
  const [viewingQuotation, setViewingQuotation] = useState<Quotation | null>(null);
  const [convertingQuotationId, setConvertingQuotationId] = useState<string | null>(null);

  // Master Data state for modal dropdowns
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);

  // New Order / Quotation Form state
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [validUntilDate, setValidUntilDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formLines, setFormLines] = useState<
    Array<{ productId: string; description: string; quantity: number; unitPrice: number; discountAmount: number }>
  >([{ productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);

  const fetchSalesOrders = async () => {
    setLoadingOrders(true);
    try {
      const res = await SalesService.listSalesOrders({
        search: searchTerm || undefined,
        status: filterStatus !== 'all' ? filterStatus : undefined,
      });
      setOrders(res.data || []);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load sales orders', 'error');
    } finally {
      setLoadingOrders(false);
    }
  };

  const fetchQuotations = async () => {
    setLoadingQuotations(true);
    try {
      const res = await SalesService.listQuotations({
        search: quotationSearch || undefined,
        status: quotationStatusFilter !== 'all' ? quotationStatusFilter : undefined,
      });
      setQuotations(res.data || []);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load quotations', 'error');
    } finally {
      setLoadingQuotations(false);
    }
  };

  const fetchMasterData = async () => {
    try {
      const [cusRes, prodRes, whList] = await Promise.all([
        MasterDataService.listCustomers({ limit: 100 }),
        MasterDataService.listProducts({ limit: 100 }),
        InventoryService.listWarehouses(),
      ]);
      setCustomers(cusRes.data || []);
      setProducts(prodRes.data || []);
      setWarehouses(whList || []);
    } catch (err) {
      console.error('Failed to load master data dropdowns', err);
    }
  };

  useEffect(() => {
    fetchMasterData();
  }, []);

  useEffect(() => {
    if (activeTab === 'orders') {
      fetchSalesOrders();
    } else {
      fetchQuotations();
    }
  }, [activeTab, searchTerm, filterStatus, quotationSearch, quotationStatusFilter]);

  const handleProductSelect = (index: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const updated = [...formLines];
    updated[index].productId = productId;
    if (prod) {
      updated[index].unitPrice = Number(prod.sellingPrice || 0);
      updated[index].description = prod.name;
    }
    setFormLines(updated);
  };

  const handleAddLine = () => {
    setFormLines([...formLines, { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);
  };

  const handleRemoveLine = (index: number) => {
    if (formLines.length === 1) return;
    setFormLines(formLines.filter((_, i) => i !== index));
  };

  const calculateFormTotal = () => {
    return formLines.reduce((acc, l) => {
      const lineTotal = l.quantity * l.unitPrice - (l.discountAmount || 0);
      return acc + (lineTotal > 0 ? lineTotal : 0);
    }, 0);
  };

  // Create Sales Order Submit
  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      showToast('Please select a customer', 'error');
      return;
    }
    const validLines = formLines.filter((l) => l.productId && l.quantity > 0);
    if (validLines.length === 0) {
      showToast('Please add at least one line item with valid product and quantity', 'error');
      return;
    }

    try {
      const payload: CreateSalesOrderPayload = {
        customerId: selectedCustomerId,
        warehouseId: selectedWarehouseId || null,
        notes: formNotes || null,
        currency: currency as 'INR' | 'AED',
        lines: validLines.map((l) => ({
          productId: l.productId,
          description: l.description || undefined,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          discountAmount: Number(l.discountAmount || 0),
        })),
      };

      await SalesService.createSalesOrder(payload);
      showToast('Sales order created successfully', 'success');
      setIsCreateOrderModalOpen(false);
      resetForm();
      fetchSalesOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to create sales order', 'error');
    }
  };

  // Create Quotation Submit
  const handleCreateQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      showToast('Please select a customer', 'error');
      return;
    }
    const validLines = formLines.filter((l) => l.productId && l.quantity > 0);
    if (validLines.length === 0) {
      showToast('Please add at least one line item with valid product and quantity', 'error');
      return;
    }

    try {
      const payload: CreateQuotationPayload = {
        customerId: selectedCustomerId,
        validUntil: validUntilDate || null,
        notes: formNotes || null,
        currency: currency as 'INR' | 'AED',
        lines: validLines.map((l) => ({
          productId: l.productId,
          description: l.description || undefined,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          discountAmount: Number(l.discountAmount || 0),
        })),
      };

      await SalesService.createQuotation(payload);
      showToast('Quotation created successfully', 'success');
      setIsCreateQuotationModalOpen(false);
      resetForm();
      fetchQuotations();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to create quotation', 'error');
    }
  };

  // Convert Quotation to Sales Order
  const handleConvertQuotation = async (quotationId: string) => {
    setConvertingQuotationId(quotationId);
    try {
      const res = await SalesService.convertQuotation(quotationId, {
        warehouseId: selectedWarehouseId || null,
      });
      showToast(res.message || 'Quotation successfully converted to Sales Order', 'success');
      setViewingQuotation(null);
      fetchQuotations();
      fetchSalesOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to convert quotation', 'error');
    } finally {
      setConvertingQuotationId(null);
    }
  };

  const handleConfirmOrder = async (id: string) => {
    try {
      await SalesService.confirmSalesOrder(id);
      showToast('Sales order confirmed successfully', 'success');
      fetchSalesOrders();
      if (viewingOrder?.id === id) setViewingOrder(null);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to confirm order', 'error');
    }
  };

  const handleCancelOrder = async (id: string) => {
    if (!window.confirm('Are you sure you want to cancel this order?')) return;
    try {
      await SalesService.cancelSalesOrder(id);
      showToast('Sales order cancelled', 'info');
      fetchSalesOrders();
      if (viewingOrder?.id === id) setViewingOrder(null);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to cancel order', 'error');
    }
  };

  const resetForm = () => {
    setSelectedCustomerId('');
    setSelectedWarehouseId('');
    setValidUntilDate('');
    setFormNotes('');
    setFormLines([{ productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);
  };

  const totalOrderValue = orders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);
  const totalQuotationValue = quotations.reduce((acc, q) => acc + Number(q.totalAmount || 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Sales & Commercial Operations"
        description="Process commercial quotations, convert accepted quotes into sales orders, and manage order fulfillment"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={() => (activeTab === 'orders' ? fetchSalesOrders() : fetchQuotations())}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            {activeTab === 'orders' ? (
              <button
                onClick={() => {
                  resetForm();
                  setIsCreateOrderModalOpen(true);
                }}
                className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>New Sales Order</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  resetForm();
                  setIsCreateQuotationModalOpen(true);
                }}
                className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>New Quotation</span>
              </button>
            )}
          </div>
        }
      />

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-800 space-x-3">
        <button
          onClick={() => setActiveTab('orders')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'orders'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Sales Orders ({orders.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('quotations')}
          className={`flex items-center space-x-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition ${
            activeTab === 'quotations'
              ? 'border-indigo-500 text-indigo-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Quotations ({quotations.length})</span>
        </button>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {activeTab === 'orders' ? (
          <>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium">Total Orders</p>
              <p className="text-2xl font-bold text-white mt-1">{orders.length} Orders</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium">Pipeline Order Value</p>
              <p className="text-2xl font-bold text-blue-400 mt-1">{formatCurrency(totalOrderValue, currency)}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium">Confirmed Orders</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">
                {orders.filter((o) => o.status === 'CONFIRMED').length}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium">Total Quotations</p>
              <p className="text-2xl font-bold text-white mt-1">{quotations.length} Quotes</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium">Quoted Pipeline Value</p>
              <p className="text-2xl font-bold text-indigo-400 mt-1">{formatCurrency(totalQuotationValue, currency)}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 font-medium">Converted to Orders</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">
                {quotations.filter((q) => q.status === 'CONVERTED').length}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={activeTab === 'orders' ? 'Search order # or customer...' : 'Search quote # or customer...'}
            value={activeTab === 'orders' ? searchTerm : quotationSearch}
            onChange={(e) => (activeTab === 'orders' ? setSearchTerm(e.target.value) : setQuotationSearch(e.target.value))}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Status:</span>
          </div>
          {activeTab === 'orders' ? (
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="INVOICED">Invoiced</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          ) : (
            <select
              value={quotationStatusFilter}
              onChange={(e) => setQuotationStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="SENT">Sent</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="CONVERTED">Converted</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
            </select>
          )}
        </div>
      </div>

      {/* Orders Table */}
      {activeTab === 'orders' && (
        <>
          {loadingOrders ? (
            <TableSkeleton rows={5} cols={6} />
          ) : orders.length === 0 ? (
            <EmptyState
              title="No sales orders found"
              description="Create a sales order or convert an accepted quotation to begin commercial fulfillment."
            />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold bg-slate-950/50">
                    <th className="py-3 px-4">Order #</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Warehouse</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total Amount</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-800/30 transition">
                      <td className="py-3 px-4 font-mono font-medium text-blue-400">{order.orderNumber}</td>
                      <td className="py-3 px-4 text-white font-medium">{order.customer?.name}</td>
                      <td className="py-3 px-4 text-slate-400">{new Date(order.orderDate).toLocaleDateString()}</td>
                      <td className="py-3 px-4 text-slate-400">{order.warehouse?.name || 'Unassigned'}</td>
                      <td className="py-3 px-4">
                        <StatusBadge status={order.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-white">
                        {formatCurrency(Number(order.totalAmount), order.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          <button
                            onClick={() => setViewingOrder(order)}
                            className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {order.status === 'DRAFT' && (
                            <>
                              <button
                                onClick={() => handleConfirmOrder(order.id)}
                                className="p-1.5 hover:bg-emerald-500/10 text-emerald-400 rounded transition"
                                title="Confirm Order"
                              >
                                <CheckCircle className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleCancelOrder(order.id)}
                                className="p-1.5 hover:bg-red-500/10 text-red-400 rounded transition"
                                title="Cancel Order"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Quotations Table */}
      {activeTab === 'quotations' && (
        <>
          {loadingQuotations ? (
            <TableSkeleton rows={5} cols={6} />
          ) : quotations.length === 0 ? (
            <EmptyState
              title="No quotations found"
              description="Create a commercial quotation with customized pricing and discounts for potential clients."
            />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold bg-slate-950/50">
                    <th className="py-3 px-4">Quote #</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Valid Until</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total Amount</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {quotations.map((quote) => (
                    <tr key={quote.id} className="hover:bg-slate-800/30 transition">
                      <td className="py-3 px-4 font-mono font-medium text-indigo-400">{quote.quotationNumber}</td>
                      <td className="py-3 px-4 text-white font-medium">{quote.customer?.name}</td>
                      <td className="py-3 px-4 text-slate-400">{new Date(quote.quotationDate).toLocaleDateString()}</td>
                      <td className="py-3 px-4 text-slate-400">
                        {quote.validUntil ? new Date(quote.validUntil).toLocaleDateString() : 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={quote.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-white">
                        {formatCurrency(Number(quote.totalAmount), quote.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          <button
                            onClick={() => setViewingQuotation(quote)}
                            className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-white rounded transition"
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {quote.status !== 'CONVERTED' && quote.status !== 'REJECTED' && (
                            <button
                              onClick={() => handleConvertQuotation(quote.id)}
                              disabled={convertingQuotationId === quote.id}
                              className="flex items-center space-x-1 px-2 py-1 bg-indigo-600/20 hover:bg-indigo-600 text-indigo-300 hover:text-white rounded border border-indigo-500/30 text-[11px] font-medium transition disabled:opacity-50"
                              title="Convert to Sales Order"
                            >
                              <FileCheck className="w-3.5 h-3.5" />
                              <span>Convert</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* CREATE SALES ORDER MODAL */}
      {isCreateOrderModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-xl p-6 space-y-4 max-h-[90vh] flex flex-col">
            <h3 className="text-base font-bold text-white">Create New Sales Order</h3>
            <form onSubmit={handleCreateOrder} className="space-y-4 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Customer *</label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Fulfillment Warehouse</label>
                  <select
                    value={selectedWarehouseId}
                    onChange={(e) => setSelectedWarehouseId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Warehouse (Optional)...</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.warehouseCode})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2 border-t border-slate-800 pt-3">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Line Items</h4>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs text-blue-400 hover:text-blue-300 font-medium"
                  >
                    + Add Item
                  </button>
                </div>

                {formLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                    <div className="col-span-5">
                      <select
                        value={line.productId}
                        onChange={(e) => handleProductSelect(idx, e.target.value)}
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="">Select Product...</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-2">
                      <input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        value={line.quantity}
                        onChange={(e) => {
                          const updated = [...formLines];
                          updated[idx].quantity = Number(e.target.value);
                          setFormLines(updated);
                        }}
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Price"
                        value={line.unitPrice}
                        onChange={(e) => {
                          const updated = [...formLines];
                          updated[idx].unitPrice = Number(e.target.value);
                          setFormLines(updated);
                        }}
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Discount"
                        value={line.discountAmount}
                        onChange={(e) => {
                          const updated = [...formLines];
                          updated[idx].discountAmount = Number(e.target.value);
                          setFormLines(updated);
                        }}
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(idx)}
                        disabled={formLines.length === 1}
                        className="text-slate-500 hover:text-red-400 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes / Terms</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Payment terms, special instructions..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-between items-center">
                <span className="text-xs text-slate-400">
                  Total Order Value: <strong className="text-white font-mono">{formatCurrency(calculateFormTotal(), currency)}</strong>
                </span>

                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateOrderModalOpen(false)}
                    className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                  >
                    Create Sales Order
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE QUOTATION MODAL */}
      {isCreateQuotationModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-xl p-6 space-y-4 max-h-[90vh] flex flex-col">
            <h3 className="text-base font-bold text-white">Create New Commercial Quotation</h3>
            <form onSubmit={handleCreateQuotation} className="space-y-4 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Customer *</label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Valid Until</label>
                  <input
                    type="date"
                    value={validUntilDate}
                    onChange={(e) => setValidUntilDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2 border-t border-slate-800 pt-3">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Line Items</h4>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                  >
                    + Add Item
                  </button>
                </div>

                {formLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                    <div className="col-span-5">
                      <select
                        value={line.productId}
                        onChange={(e) => handleProductSelect(idx, e.target.value)}
                        required
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="">Select Product...</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-2">
                      <input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        value={line.quantity}
                        onChange={(e) => {
                          const updated = [...formLines];
                          updated[idx].quantity = Number(e.target.value);
                          setFormLines(updated);
                        }}
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Price"
                        value={line.unitPrice}
                        onChange={(e) => {
                          const updated = [...formLines];
                          updated[idx].unitPrice = Number(e.target.value);
                          setFormLines(updated);
                        }}
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="col-span-2">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Discount"
                        value={line.discountAmount}
                        onChange={(e) => {
                          const updated = [...formLines];
                          updated[idx].discountAmount = Number(e.target.value);
                          setFormLines(updated);
                        }}
                        className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveLine(idx)}
                        disabled={formLines.length === 1}
                        className="text-slate-500 hover:text-red-400 disabled:opacity-30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes / Quotation Terms</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Validity conditions, delivery terms, payment stipulations..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-between items-center">
                <span className="text-xs text-slate-400">
                  Total Quoted Value: <strong className="text-white font-mono">{formatCurrency(calculateFormTotal(), currency)}</strong>
                </span>

                <div className="flex space-x-2">
                  <button
                    type="button"
                    onClick={() => setIsCreateQuotationModalOpen(false)}
                    className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                  >
                    Create Quotation
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW QUOTATION DETAILS MODAL */}
      {viewingQuotation && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-indigo-400" />
                  <span>Quotation: {viewingQuotation.quotationNumber}</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">Customer: {viewingQuotation.customer?.name}</p>
              </div>
              <StatusBadge status={viewingQuotation.status} />
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3 rounded-lg border border-slate-800">
                <div>
                  <span className="text-slate-500 block">Quotation Date</span>
                  <span className="text-slate-200">{new Date(viewingQuotation.quotationDate).toLocaleDateString()}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Valid Until</span>
                  <span className="text-slate-200">
                    {viewingQuotation.validUntil ? new Date(viewingQuotation.validUntil).toLocaleDateString() : 'No expiry set'}
                  </span>
                </div>
              </div>

              {/* Items */}
              <div className="border border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800">
                    <tr>
                      <th className="p-2">Item</th>
                      <th className="p-2">Qty</th>
                      <th className="p-2 text-right">Price</th>
                      <th className="p-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {viewingQuotation.lines?.map((line: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-2 text-white">{line.product?.name || line.description}</td>
                        <td className="p-2 text-slate-400">{line.quantity}</td>
                        <td className="p-2 text-right font-mono text-slate-300">
                          {formatCurrency(Number(line.unitPrice), viewingQuotation.currency)}
                        </td>
                        <td className="p-2 text-right font-mono font-medium text-white">
                          {formatCurrency(Number(line.lineTotal), viewingQuotation.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center pt-2 font-semibold">
                <span className="text-slate-400">Total Quoted:</span>
                <span className="text-indigo-400 font-mono text-sm">
                  {formatCurrency(Number(viewingQuotation.totalAmount), viewingQuotation.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-slate-800">
              <button
                onClick={() => setViewingQuotation(null)}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
              >
                Close
              </button>

              {viewingQuotation.status !== 'CONVERTED' && viewingQuotation.status !== 'REJECTED' && (
                <button
                  onClick={() => handleConvertQuotation(viewingQuotation.id)}
                  disabled={convertingQuotationId === viewingQuotation.id}
                  className="flex items-center space-x-1.5 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-sm transition disabled:opacity-50"
                >
                  <FileCheck className="w-4 h-4" />
                  <span>Convert to Sales Order</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW ORDER DETAILS MODAL */}
      {viewingOrder && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                  <ShoppingBag className="w-4 h-4 text-blue-400" />
                  <span>Sales Order: {viewingOrder.orderNumber}</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">Customer: {viewingOrder.customer?.name}</p>
              </div>
              <StatusBadge status={viewingOrder.status} />
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-950 p-3 rounded-lg border border-slate-800">
                <div>
                  <span className="text-slate-500 block">Order Date</span>
                  <span className="text-slate-200">{new Date(viewingOrder.orderDate).toLocaleDateString()}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Warehouse</span>
                  <span className="text-slate-200">{viewingOrder.warehouse?.name || 'Unassigned'}</span>
                </div>
              </div>

              {/* Items */}
              <div className="border border-slate-800 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800">
                    <tr>
                      <th className="p-2">Item</th>
                      <th className="p-2">Qty</th>
                      <th className="p-2 text-right">Price</th>
                      <th className="p-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {viewingOrder.lines?.map((line: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-2 text-white">{line.product?.name || line.description}</td>
                        <td className="p-2 text-slate-400">{line.quantity}</td>
                        <td className="p-2 text-right font-mono text-slate-300">
                          {formatCurrency(Number(line.unitPrice), viewingOrder.currency)}
                        </td>
                        <td className="p-2 text-right font-mono font-medium text-white">
                          {formatCurrency(Number(line.lineTotal), viewingOrder.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center pt-2 font-semibold">
                <span className="text-slate-400">Total Order Amount:</span>
                <span className="text-blue-400 font-mono text-sm">
                  {formatCurrency(Number(viewingOrder.totalAmount), viewingOrder.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-800">
              <button
                onClick={() => setViewingOrder(null)}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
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
