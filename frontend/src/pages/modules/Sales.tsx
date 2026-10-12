import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../data/demoData';
import { SalesService } from '../../services/sales.service';
import { MasterDataService } from '../../services/master-data.service';
import { InventoryService } from '../../services/inventory.service';
import { SalesOrder, CreateSalesOrderPayload } from '../../types/sales';
import {
  Search,
  Filter,
  Plus,
  Download,
  CheckCircle,
  XCircle,
  Eye,
  Trash2,
} from 'lucide-react';

export const Sales: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const currency = company?.currency || 'INR';

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Master Data state for modal dropdowns
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [viewingOrder, setViewingOrder] = useState<SalesOrder | null>(null);

  // New Order Form state
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [formLines, setFormLines] = useState<
    Array<{ productId: string; description: string; quantity: number; unitPrice: number; discountAmount: number }>
  >([{ productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);

  const fetchSalesOrders = async () => {
    setLoading(true);
    try {
      const res = await SalesService.listSalesOrders({
        search: searchTerm || undefined,
        status: filterStatus !== 'all' ? filterStatus : undefined,
      });
      setOrders(res.data || []);
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to load sales orders', 'error');
    } finally {
      setLoading(false);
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
    fetchSalesOrders();
    fetchMasterData();
  }, [searchTerm, filterStatus]);

  const handleAddLine = () => {
    setFormLines([
      ...formLines,
      { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (formLines.length === 1) return;
    setFormLines(formLines.filter((_, i) => i !== index));
  };

  const handleProductChange = (index: number, productId: string) => {
    const p = products.find((prod) => prod.id === productId);
    const updated = [...formLines];
    updated[index].productId = productId;
    if (p) {
      updated[index].unitPrice = Number(p.sellingPrice || 0);
      updated[index].description = p.name;
    }
    setFormLines(updated);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      showToast('Please select a customer', 'error');
      return;
    }
    const validLines = formLines.filter((l) => l.productId && l.quantity > 0);
    if (validLines.length === 0) {
      showToast('Please add at least one valid line item with product and quantity > 0', 'error');
      return;
    }

    try {
      const payload: CreateSalesOrderPayload = {
        customerId: selectedCustomerId,
        warehouseId: selectedWarehouseId || undefined,
        currency,
        notes: orderNotes || undefined,
        lines: validLines.map((l) => ({
          productId: l.productId,
          description: l.description,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
          discountAmount: Number(l.discountAmount || 0),
        })),
      };

      const res = await SalesService.createSalesOrder(payload);
      showToast(`Sales Order ${res.data.orderNumber} created successfully`, 'success');
      setIsCreateModalOpen(false);
      // Reset form
      setSelectedCustomerId('');
      setSelectedWarehouseId('');
      setOrderNotes('');
      setFormLines([{ productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 }]);
      fetchSalesOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to create sales order', 'error');
    }
  };

  const handleConfirmOrder = async (id: string, orderNumber: string) => {
    try {
      await SalesService.confirmSalesOrder(id);
      showToast(`Sales Order ${orderNumber} confirmed`, 'success');
      fetchSalesOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to confirm sales order', 'error');
    }
  };

  const handleCancelOrder = async (id: string, orderNumber: string) => {
    if (!confirm(`Are you sure you want to cancel Sales Order ${orderNumber}?`)) return;
    try {
      await SalesService.cancelSalesOrder(id);
      showToast(`Sales Order ${orderNumber} cancelled`, 'success');
      fetchSalesOrders();
    } catch (err: any) {
      showToast(err?.response?.data?.error?.message || 'Failed to cancel sales order', 'error');
    }
  };

  const totalValue = orders.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Sales Orders &amp; Commercial Fulfillment"
        description="Process commercial quotes, confirmed customer orders, and dispatch schedules"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={() => showToast('Exporting sales orders list...', 'info')}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>New Sales Order</span>
            </button>
          </div>
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Total Orders</p>
          <p className="text-2xl font-bold text-white mt-1">{orders.length} Orders</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Pipeline Total Value</p>
          <p className="text-2xl font-bold text-blue-400 mt-1">
            {formatCurrency(totalValue, currency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Confirmed Orders</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">
            {orders.filter((o) => o.status === 'CONFIRMED').length}
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search order number or customer..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Status:</span>
          </div>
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
        </div>
      </div>

      {/* Orders Table */}
      {loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-xs">
          Loading sales orders...
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          title="No sales orders found"
          description="Create your first sales order to begin processing commercial sales."
          actionText="Create Sales Order"
          onAction={() => setIsCreateModalOpen(true)}
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Order Date</th>
                  <th className="py-3 px-4">Total Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-white">
                      {o.orderNumber}
                    </td>

                    <td className="py-3.5 px-4 font-medium text-slate-200">
                      {o.customer?.name || 'N/A'}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {new Date(o.orderDate).toLocaleDateString()}
                    </td>

                    <td className="py-3.5 px-4 font-semibold text-white">
                      {formatCurrency(Number(o.totalAmount), o.currency || currency)}
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          o.status === 'CONFIRMED'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : o.status === 'DRAFT'
                            ? 'bg-slate-500/10 text-slate-400 border-slate-500/20'
                            : o.status === 'INVOICED'
                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right space-x-2">
                      <button
                        onClick={() => setViewingOrder(o)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-medium inline-flex items-center space-x-1"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>

                      {o.status === 'DRAFT' && (
                        <button
                          onClick={() => handleConfirmOrder(o.id, o.orderNumber)}
                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white transition text-xs font-medium inline-flex items-center space-x-1"
                        >
                          <CheckCircle className="w-3 h-3" />
                          <span>Confirm</span>
                        </button>
                      )}

                      {['DRAFT', 'CONFIRMED'].includes(o.status) && (
                        <button
                          onClick={() => handleCancelOrder(o.id, o.orderNumber)}
                          className="px-2 py-1 rounded bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 transition text-xs font-medium inline-flex items-center space-x-1"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CREATE SALES ORDER MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
              <h3 className="text-sm font-semibold text-white">Create New Sales Order</h3>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="p-6 overflow-y-auto space-y-4 flex-1">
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
                    <option value="">Select Warehouse...</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.warehouseCode})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Line Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-slate-300">Line Items *</label>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs text-blue-400 hover:text-blue-300 flex items-center space-x-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {formLines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                      <div className="col-span-5">
                        <select
                          value={line.productId}
                          onChange={(e) => handleProductChange(idx, e.target.value)}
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
                          placeholder="Unit Price"
                          value={line.unitPrice}
                          onChange={(e) => {
                            const updated = [...formLines];
                            updated[idx].unitPrice = Number(e.target.value);
                            setFormLines(updated);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="col-span-2 font-mono text-xs text-right text-emerald-400 font-semibold">
                        {formatCurrency((line.quantity || 0) * (line.unitPrice || 0), currency)}
                      </div>

                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          className="text-rose-400 hover:text-rose-300 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Notes / Instructions</label>
                <textarea
                  rows={2}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Special delivery or commercial terms..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition"
                >
                  Save Draft Sales Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW ORDER MODAL */}
      {viewingOrder && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Sales Order {viewingOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Customer: {viewingOrder.customer?.name} ({viewingOrder.customer?.customerCode})
                </p>
              </div>
              <span className="px-2.5 py-1 rounded text-xs font-bold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                {viewingOrder.status}
              </span>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-300">Order Lines</h4>
              <div className="bg-slate-950 rounded-lg p-3 border border-slate-800 space-y-2">
                {viewingOrder.lines?.map((line, idx) => (
                  <div key={idx} className="flex justify-between items-center text-xs">
                    <div>
                      <p className="text-white font-medium">{line.product?.name || line.description}</p>
                      <p className="text-slate-500 text-[10px]">
                        Qty: {line.quantity} × {formatCurrency(Number(line.unitPrice), viewingOrder.currency)}
                      </p>
                    </div>
                    <p className="text-emerald-400 font-semibold font-mono">
                      {formatCurrency(Number(line.lineTotal || Number(line.quantity) * Number(line.unitPrice)), viewingOrder.currency)}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-800 text-xs">
              <span className="text-slate-400 font-medium">Total Amount</span>
              <span className="text-sm font-bold text-white font-mono">
                {formatCurrency(Number(viewingOrder.totalAmount), viewingOrder.currency)}
              </span>
            </div>

            <div className="flex justify-end pt-3">
              <button
                onClick={() => setViewingOrder(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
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
