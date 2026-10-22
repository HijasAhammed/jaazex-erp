import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatCurrency } from '../../data/demoData';
import { PurchaseOrderService } from '../../services/purchase-order.service';
import { MasterDataService } from '../../services/master-data.service';
import { InventoryService } from '../../services/inventory.service';
import { PurchaseOrderReceiving } from '../../components/PurchaseOrderReceiving';
import { announceInventoryChange } from '../../services/inventory-updates';
import { useQueryClient } from '@tanstack/react-query';
import {
  PurchaseOrder,
  CreatePurchaseOrderPayload,
  CreatePurchaseOrderLinePayload,
} from '../../types/purchases';
import { Supplier, Product } from '../../types/master-data';
import { Warehouse } from '../../types/inventory';
import {
  Search,
  Filter,
  Plus,
  Eye,
  Edit2,
  CheckCircle,
  XCircle,
  Trash2,
  Calendar,
  Building2,
  Warehouse as WarehouseIcon,
  RefreshCw,
  Clock,
} from 'lucide-react';

interface FormLineState {
  productId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
}

export const Purchases: React.FC = () => {
  const { user, company, isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <p role="status">Loading purchasing...</p>;
  if (!isAuthenticated || !user || !company || (user.companyId !== undefined && user.companyId !== company.id)) return null;
  return <PurchasesWorkspace key={JSON.stringify([company.id, user.id, [...user.permissions].sort()])} />;
};

const PurchasesWorkspace: React.FC = () => {
  const { user, company } = useAuth();
  const queryClient = useQueryClient();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const { showToast } = useToast();
  const defaultCurrency = company?.currency || 'INR';

  // Permissions (backend is the authoritative gate; UI hides/disables for UX)
  const canCreate = Boolean(user?.permissions?.includes('purchase_orders.create'));
  const canUpdate = Boolean(user?.permissions?.includes('purchase_orders.update'));
  const canConfirm = Boolean(user?.permissions?.includes('purchase_orders.confirm'));
  const canCancel = Boolean(user?.permissions?.includes('purchase_orders.cancel'));

  // Main State
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterSupplierId, setFilterSupplierId] = useState<string>('all');

  // Modal States
  const [viewingOrder, setViewingOrder] = useState<PurchaseOrder | null>(null);
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);

  // Form Fields
  const [formSupplierId, setFormSupplierId] = useState('');
  const [formWarehouseId, setFormWarehouseId] = useState('');
  const [formOrderDate, setFormOrderDate] = useState('');
  const [formExpectedDeliveryDate, setFormExpectedDeliveryDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formLines, setFormLines] = useState<FormLineState[]>([
    { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 },
  ]);

  // Load Reference Data (Suppliers, Products, Warehouses)
  const loadReferenceData = useCallback(async () => {
    try {
      const [suppliersRes, productsRes, warehousesRes] = await Promise.all([
        MasterDataService.listSuppliers({ status: 'ACTIVE', limit: 100 }),
        MasterDataService.listProducts({ status: 'ACTIVE', limit: 100 }),
        InventoryService.listWarehouses({ isActive: true }),
      ]);
      setSuppliers(suppliersRes.data || []);
      setProducts(productsRes.data || []);
      setWarehouses(warehousesRes || []);
    } catch (err: unknown) {
      console.error('Failed to load reference data:', err);
      showToast('Could not load suppliers or inventory references', 'error');
    }
  }, [showToast]);

  // Load Purchase Orders
  const loadPurchaseOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await PurchaseOrderService.listPurchaseOrders({
        search: searchTerm.trim() || undefined,
        status: filterStatus === 'all' ? undefined : filterStatus,
        supplierId: filterSupplierId === 'all' ? undefined : filterSupplierId,
        limit: 100,
      });
      setOrders((res.data || []).filter(order => order.companyId === company?.id));
    } catch (err: unknown) {
      console.error('Failed to load purchase orders:', err);
      showToast('Failed to load purchase orders', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [searchTerm, filterStatus, filterSupplierId, showToast, company?.id]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadPurchaseOrders();
  }, [loadPurchaseOrders]);

  // Handlers for Form Modal (Create or Edit Draft)
  const openCreateModal = () => {
    setEditingOrderId(null);
    setFormSupplierId('');
    setFormWarehouseId('');
    setFormOrderDate(new Date().toISOString().split('T')[0]);
    setFormExpectedDeliveryDate('');
    setFormNotes('');
    setFormLines([
      { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 },
    ]);
    setIsFormModalOpen(true);
  };

  const openEditModal = async (order: PurchaseOrder) => {
    try {
      setIsActionLoading(true);
      const fullOrder = await PurchaseOrderService.getPurchaseOrder(order.id);
      const data = fullOrder.data;
      if (data.status !== 'DRAFT') {
        showToast('Only draft purchase orders can be edited', 'error');
        return;
      }
      setEditingOrderId(data.id);
      setFormSupplierId(data.supplierId);
      setFormWarehouseId(data.warehouseId || '');
      setFormOrderDate(data.orderDate ? new Date(data.orderDate).toISOString().split('T')[0] : '');
      setFormExpectedDeliveryDate(
        data.expectedDeliveryDate
          ? new Date(data.expectedDeliveryDate).toISOString().split('T')[0]
          : ''
      );
      setFormNotes(data.notes || '');

      if (data.lines && data.lines.length > 0) {
        setFormLines(
          data.lines.map((l) => ({
            productId: l.productId,
            description: l.description || '',
            quantity: Number(l.quantity),
            unitPrice: Number(l.unitPrice),
            discountAmount: Number(l.discountAmount || 0),
          }))
        );
      } else {
        setFormLines([
          { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 },
        ]);
      }

      setIsFormModalOpen(true);
    } catch (err: unknown) {
      console.error('Failed to load purchase order details for edit:', err);
      showToast('Failed to load purchase order details', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleProductChange = (index: number, productId: string) => {
    const updated = [...formLines];
    const selectedProd = products.find((p) => p.id === productId);
    updated[index].productId = productId;
    if (selectedProd) {
      updated[index].unitPrice = Number(selectedProd.purchasePrice) || 0;
      if (!updated[index].description) {
        updated[index].description = selectedProd.name;
      }
    }
    setFormLines(updated);
  };

  const handleAddLine = () => {
    setFormLines([
      ...formLines,
      { productId: '', description: '', quantity: 1, unitPrice: 0, discountAmount: 0 },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (formLines.length === 1) {
      showToast('A purchase order must have at least one line item', 'warning');
      return;
    }
    setFormLines(formLines.filter((_, i) => i !== index));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formSupplierId) {
      showToast('Please select a supplier', 'warning');
      return;
    }

    const invalidLine = formLines.find((l) => !l.productId || l.quantity <= 0 || l.unitPrice < 0);
    if (invalidLine) {
      showToast('Please complete all line items with valid product, positive quantity and price', 'warning');
      return;
    }

    const payloadLines: CreatePurchaseOrderLinePayload[] = formLines.map((l) => ({
      productId: l.productId,
      description: l.description.trim() || undefined,
      quantity: Number(l.quantity),
      unitPrice: Number(l.unitPrice),
      discountAmount: Number(l.discountAmount || 0),
    }));

    setIsActionLoading(true);
    try {
      if (editingOrderId) {
        await PurchaseOrderService.updatePurchaseOrder(editingOrderId, {
          supplierId: formSupplierId,
          warehouseId: formWarehouseId || null,
          orderDate: formOrderDate ? new Date(formOrderDate).toISOString() : undefined,
          expectedDeliveryDate: formExpectedDeliveryDate
            ? new Date(formExpectedDeliveryDate).toISOString()
            : null,
          notes: formNotes.trim() || null,
          lines: payloadLines,
        });
        showToast('Purchase order draft updated successfully', 'success');
      } else {
        const payload: CreatePurchaseOrderPayload = {
          supplierId: formSupplierId,
          warehouseId: formWarehouseId || null,
          orderDate: formOrderDate ? new Date(formOrderDate).toISOString() : undefined,
          expectedDeliveryDate: formExpectedDeliveryDate
            ? new Date(formExpectedDeliveryDate).toISOString()
            : null,
          currency: defaultCurrency,
          notes: formNotes.trim() || null,
          lines: payloadLines,
        };
        await PurchaseOrderService.createPurchaseOrder(payload);
        showToast('Purchase order draft created successfully', 'success');
      }

      setIsFormModalOpen(false);
      await loadPurchaseOrders();
    } catch (err: unknown) {
      console.error('Failed to save purchase order:', err);
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      const msg = errObj.response?.data?.error?.message || 'Failed to save purchase order';
      showToast(msg, 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  // View Details
  const handleViewOrder = async (order: PurchaseOrder) => {
    try {
      setIsActionLoading(true);
      const res = await PurchaseOrderService.getPurchaseOrder(order.id);
      if (res.data.companyId !== company?.id) throw new Error('Purchase order is unavailable.');
      setViewingOrder(res.data);
    } catch (err: unknown) {
      console.error('Failed to load purchase order details:', err);
      showToast('Failed to load details', 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  // Confirm Purchase Order
  const handleConfirmOrder = async (id: string, poNumber: string) => {
    if (!window.confirm(`Are you sure you want to confirm Purchase Order ${poNumber}? This will lock the order for fulfillment.`)) {
      return;
    }

    setIsActionLoading(true);
    try {
      await PurchaseOrderService.confirmPurchaseOrder(id);
      showToast(`Purchase order ${poNumber} confirmed`, 'success');
      if (viewingOrder && viewingOrder.id === id) {
        const updated = await PurchaseOrderService.getPurchaseOrder(id);
        setViewingOrder(updated.data);
      }
      await loadPurchaseOrders();
    } catch (err: unknown) {
      console.error('Failed to confirm purchase order:', err);
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      const msg = errObj.response?.data?.error?.message || 'Failed to confirm purchase order';
      showToast(msg, 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  // Cancel Purchase Order
  const handleCancelOrder = async (id: string, poNumber: string) => {
    if (!window.confirm(`Are you sure you want to cancel Purchase Order ${poNumber}? This action cannot be undone.`)) {
      return;
    }

    setIsActionLoading(true);
    try {
      await PurchaseOrderService.cancelPurchaseOrder(id);
      showToast(`Purchase order ${poNumber} cancelled`, 'success');
      if (viewingOrder && viewingOrder.id === id) {
        const updated = await PurchaseOrderService.getPurchaseOrder(id);
        setViewingOrder(updated.data);
      }
      await loadPurchaseOrders();
    } catch (err: unknown) {
      console.error('Failed to cancel purchase order:', err);
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      const msg = errObj.response?.data?.error?.message || 'Failed to cancel purchase order';
      showToast(msg, 'error');
    } finally {
      setIsActionLoading(false);
    }
  };

  // Metrics computation from real orders
  const totalCommittedValue = orders.reduce((acc, po) => acc + Number(po.totalAmount || 0), 0);
  const confirmedCount = orders.filter((po) => po.status === 'CONFIRMED').length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Purchasing & Vendor Procurement"
        description="Manage vendor purchase orders, procurement workflows, and vendor commitments"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                loadPurchaseOrders();
                showToast('Refreshed purchase orders', 'info');
              }}
              disabled={isLoading || isActionLoading}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canCreate && (
              <button
                onClick={openCreateModal}
                disabled={isActionLoading}
                className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>New Purchase Order</span>
              </button>
            )}
          </div>
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Total Procurement POs</p>
          <p className="text-2xl font-bold text-white mt-1">{orders.length} Orders</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Committed Payables</p>
          <p className="text-2xl font-bold text-indigo-400 mt-1">
            {formatCurrency(totalCommittedValue, defaultCurrency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Confirmed & Active</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">
            {confirmedCount} Orders
          </p>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search PO # or supplier..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Supplier:</span>
          </div>
          <select
            value={filterSupplierId}
            onChange={(e) => setFilterSupplierId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500 max-w-[180px] truncate"
          >
            <option value="all">All Suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.supplierCode})
              </option>
            ))}
          </select>

          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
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
            <option value="PARTIALLY_RECEIVED">Partially Received</option>
            <option value="RECEIVED">Received</option>
            <option value="CLOSED">Closed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Main Table / Loading / Empty States */}
      {isLoading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-xs flex flex-col items-center justify-center space-y-2">
          <RefreshCw className="w-5 h-5 animate-spin text-blue-500" />
          <span>Loading purchase orders...</span>
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          title="No purchase orders found"
          description={
            searchTerm || filterStatus !== 'all' || filterSupplierId !== 'all'
              ? 'No purchase orders matched your search criteria.'
              : 'Create your first draft purchase order to start procuring from suppliers.'
          }
          actionText={
            searchTerm || filterStatus !== 'all' || filterSupplierId !== 'all'
              ? 'Reset Filters'
              : canCreate
              ? 'Create Purchase Order'
              : undefined
          }
          onAction={() => {
            if (searchTerm || filterStatus !== 'all' || filterSupplierId !== 'all') {
              setSearchTerm('');
              setFilterStatus('all');
              setFilterSupplierId('all');
            } else if (canCreate) {
              openCreateModal();
            }
          }}
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">PO #</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Order Date</th>
                  <th className="py-3 px-4">Expected Delivery</th>
                  <th className="py-3 px-4">Total Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {orders.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-white">
                      {po.poNumber}
                    </td>

                    <td className="py-3.5 px-4 font-medium text-slate-200">
                      <div>{po.supplier?.name || 'N/A'}</div>
                      {po.supplier?.supplierCode && (
                        <span className="text-[10px] text-slate-500 font-mono">
                          {po.supplier.supplierCode}
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {po.orderDate ? new Date(po.orderDate).toLocaleDateString() : 'N/A'}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {po.expectedDeliveryDate
                        ? new Date(po.expectedDeliveryDate).toLocaleDateString()
                        : '—'}
                    </td>

                    <td className="py-3.5 px-4 font-semibold text-white font-mono">
                      {formatCurrency(Number(po.totalAmount), po.currency || defaultCurrency)}
                    </td>

                    <td className="py-3.5 px-4">
                      <StatusBadge status={po.status} size="sm" />
                    </td>

                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        onClick={() => handleViewOrder(po)}
                        disabled={isActionLoading}
                        title="View PO Details"
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-medium inline-flex items-center space-x-1 disabled:opacity-50"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>

                      {po.status === 'DRAFT' && canUpdate && (
                        <button
                          onClick={() => openEditModal(po)}
                          disabled={isActionLoading}
                          title="Edit Draft"
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-blue-400 hover:text-blue-300 transition text-xs font-medium inline-flex items-center space-x-1 disabled:opacity-50"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}

                      {po.status === 'DRAFT' && canConfirm && (
                        <button
                          onClick={() => handleConfirmOrder(po.id, po.poNumber)}
                          disabled={isActionLoading}
                          title="Confirm PO"
                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white transition text-xs font-medium inline-flex items-center space-x-1 disabled:opacity-50"
                        >
                          <CheckCircle className="w-3 h-3" />
                          <span>Confirm</span>
                        </button>
                      )}

                      {['DRAFT', 'CONFIRMED'].includes(po.status) && canCancel && (
                        <button
                          onClick={() => handleCancelOrder(po.id, po.poNumber)}
                          disabled={isActionLoading}
                          title="Cancel PO"
                          className="px-2 py-1 rounded bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 transition text-xs font-medium inline-flex items-center space-x-1 disabled:opacity-50"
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

      {/* CREATE / EDIT DRAFT MODAL */}
      {isFormModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {editingOrderId ? 'Edit Draft Purchase Order' : 'Create New Purchase Order'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {editingOrderId
                    ? 'Update supplier, destination warehouse, notes, or line items'
                    : 'Issue a procurement order to a registered supplier'}
                </p>
              </div>
              <button
                onClick={() => setIsFormModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-6 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Supplier *
                  </label>
                  <select
                    value={formSupplierId}
                    onChange={(e) => setFormSupplierId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">Select Supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.supplierCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Receiving Warehouse
                  </label>
                  <select
                    value={formWarehouseId}
                    onChange={(e) => setFormWarehouseId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="">No specific warehouse (optional)</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.warehouseCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Order Date
                  </label>
                  <input
                    type="date"
                    value={formOrderDate}
                    onChange={(e) => setFormOrderDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Expected Delivery Date
                  </label>
                  <input
                    type="date"
                    value={formExpectedDeliveryDate}
                    onChange={(e) => setFormExpectedDeliveryDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-slate-300">
                    Line Items * (At least 1 item)
                  </label>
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
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80"
                    >
                      <div className="col-span-12 sm:col-span-4">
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

                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min="1"
                          placeholder="Qty"
                          value={line.quantity}
                          onChange={(e) => {
                            const updated = [...formLines];
                            updated[idx].quantity = Math.max(1, Number(e.target.value));
                            setFormLines(updated);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Unit Price"
                          value={line.unitPrice}
                          onChange={(e) => {
                            const updated = [...formLines];
                            updated[idx].unitPrice = Math.max(0, Number(e.target.value));
                            setFormLines(updated);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Discount"
                          value={line.discountAmount}
                          onChange={(e) => {
                            const updated = [...formLines];
                            updated[idx].discountAmount = Math.max(0, Number(e.target.value));
                            setFormLines(updated);
                          }}
                          className="w-full px-2 py-1.5 bg-slate-900 border border-slate-800 rounded text-xs text-white focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      <div className="col-span-10 sm:col-span-1 font-mono text-xs text-right text-emerald-400 font-semibold truncate">
                        {formatCurrency(
                          Math.max(
                            0,
                            (line.quantity || 0) * (line.unitPrice || 0) - (line.discountAmount || 0)
                          ),
                          defaultCurrency
                        )}
                      </div>

                      <div className="col-span-2 sm:col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          className="text-rose-400 hover:text-rose-300 p-1"
                          title="Remove Line"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Notes / Instructions
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Terms of delivery, payment conditions, or receiving notes..."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  disabled={isActionLoading}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isActionLoading}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition disabled:opacity-50"
                >
                  {isActionLoading
                    ? 'Saving...'
                    : editingOrderId
                    ? 'Update Draft Order'
                    : 'Save Draft Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW ORDER DETAIL MODAL */}
      {viewingOrder && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden shadow-2xl p-6 space-y-4 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-base font-bold text-white font-mono">
                    {viewingOrder.poNumber}
                  </h3>
                  <StatusBadge status={viewingOrder.status} size="sm" />
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Supplier: {viewingOrder.supplier?.name} ({viewingOrder.supplier?.supplierCode})
                </p>
              </div>
              <button
                onClick={() => setViewingOrder(null)}
                className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 flex-1 pr-1">
              {/* Order Meta details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80 text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-semibold flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> Order Date
                  </span>
                  <span className="text-slate-200 font-medium">
                    {viewingOrder.orderDate
                      ? new Date(viewingOrder.orderDate).toLocaleDateString()
                      : 'N/A'}
                  </span>
                </div>

                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-semibold flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Expected Receipt
                  </span>
                  <span className="text-slate-200 font-medium">
                    {viewingOrder.expectedDeliveryDate
                      ? new Date(viewingOrder.expectedDeliveryDate).toLocaleDateString()
                      : 'Not specified'}
                  </span>
                </div>

                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-semibold flex items-center gap-1">
                    <WarehouseIcon className="w-3 h-3" /> Warehouse
                  </span>
                  <span className="text-slate-200 font-medium">
                    {viewingOrder.warehouse?.name || 'Unassigned'}
                  </span>
                </div>

                <div>
                  <span className="text-slate-500 block text-[10px] uppercase font-semibold flex items-center gap-1">
                    <Building2 className="w-3 h-3" /> Created By
                  </span>
                  <span className="text-slate-200 font-medium">
                    {viewingOrder.createdBy?.fullName || 'System User'}
                  </span>
                </div>
              </div>

              {viewingOrder.notes && (
                <div className="bg-slate-950/40 p-3 rounded-lg border border-slate-800/60 text-xs">
                  <span className="text-[10px] text-slate-500 font-semibold uppercase block mb-1">
                    Notes & Instructions
                  </span>
                  <p className="text-slate-300 italic">{viewingOrder.notes}</p>
                </div>
              )}

              {/* Order Lines */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-300">Purchase Order Line Items</h4>
                <div className="bg-slate-950 rounded-lg p-3 border border-slate-800 space-y-2">
                  {viewingOrder.lines && viewingOrder.lines.length > 0 ? (
                    viewingOrder.lines.map((line, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between items-center text-xs py-1.5 border-b border-slate-900 last:border-none"
                      >
                        <div>
                          <p className="text-white font-medium">
                            {line.product?.name || line.description || 'Line Item'}
                          </p>
                          <p className="text-slate-500 text-[10px]">
                            Qty: {Number(line.quantity)} ×{' '}
                            {formatCurrency(Number(line.unitPrice), viewingOrder.currency)}
                            {Number(line.discountAmount) > 0 && (
                              <span className="text-amber-400/80 ml-1.5">
                                (Disc: -{formatCurrency(Number(line.discountAmount), viewingOrder.currency)})
                              </span>
                            )}
                          </p>
                        </div>
                        <p className="text-emerald-400 font-semibold font-mono">
                          {formatCurrency(
                            Number(
                              line.lineTotal ??
                                Number(line.quantity) * Number(line.unitPrice) -
                                  Number(line.discountAmount || 0)
                            ),
                            viewingOrder.currency
                          )}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-slate-500 py-2 text-center">No lines recorded.</p>
                  )}
                </div>
              </div>

              <PurchaseOrderReceiving order={viewingOrder} onReceived={async () => {
                const refreshed = await PurchaseOrderService.getPurchaseOrder(viewingOrder.id);
                if (!active.current) return;
                if (refreshed.data.companyId !== company?.id) throw new Error('Purchase order is unavailable.');
                setViewingOrder(refreshed.data);
                await loadPurchaseOrders();
                if (!active.current) return;
                announceInventoryChange(company!.id);
                await Promise.all([
                  InventoryService.getInventorySummary({ limit: 1 }),
                  queryClient.invalidateQueries({ queryKey: ['customer-dashboard', company!.id] }),
                ]);
              }} />

              {/* Server-calculated totals */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Subtotal</span>
                  <span className="font-mono">
                    {formatCurrency(Number(viewingOrder.subtotal || 0), viewingOrder.currency)}
                  </span>
                </div>
                {Number(viewingOrder.discountAmount) > 0 && (
                  <div className="flex justify-between text-amber-400">
                    <span>Discount</span>
                    <span className="font-mono">
                      -{formatCurrency(Number(viewingOrder.discountAmount), viewingOrder.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-1 border-t border-slate-800/60 text-sm font-bold text-white">
                  <span>Total Amount</span>
                  <span className="text-base text-emerald-400 font-mono">
                    {formatCurrency(Number(viewingOrder.totalAmount), viewingOrder.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <div className="flex items-center space-x-2">
                {viewingOrder.status === 'DRAFT' && canConfirm && (
                  <button
                    onClick={() => handleConfirmOrder(viewingOrder.id, viewingOrder.poNumber)}
                    disabled={isActionLoading}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-sm transition disabled:opacity-50"
                  >
                    Confirm Order
                  </button>
                )}

                {viewingOrder.status === 'DRAFT' && canUpdate && (
                  <button
                    onClick={() => {
                      const toEdit = viewingOrder;
                      setViewingOrder(null);
                      openEditModal(toEdit);
                    }}
                    disabled={isActionLoading}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-blue-400 rounded-lg text-xs font-semibold transition disabled:opacity-50"
                  >
                    Edit Draft
                  </button>
                )}

                {['DRAFT', 'CONFIRMED'].includes(viewingOrder.status) && canCancel && (
                  <button
                    onClick={() => handleCancelOrder(viewingOrder.id, viewingOrder.poNumber)}
                    disabled={isActionLoading}
                    className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 rounded-lg text-xs font-semibold transition disabled:opacity-50"
                  >
                    Cancel Order
                  </button>
                )}
              </div>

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
