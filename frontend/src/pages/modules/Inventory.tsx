import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { INVENTORY_CHANGED } from '../../services/inventory-updates';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/LoadingSkeleton';
import { InventoryService } from '../../services/inventory.service';
import { MasterDataService } from '../../services/master-data.service';
import { Product } from '../../types/master-data';
import {
  Warehouse,
  WarehouseLocation,
  InventoryStockItem,
  InventoryMetrics,
  StockMovement,
  StockTransfer,
} from '../../types/inventory';
import {
  Search,
  Plus,
  ArrowRightLeft,
  AlertTriangle,
  CheckCircle2,
  Boxes,
  Layers,
  MapPin,
  History,
  TrendingUp,
  TrendingDown,
  Loader2,
  X,
  Building2,
  Warehouse as WarehouseIcon,
  XCircle,
} from 'lucide-react';

type TabType = 'stock' | 'warehouses' | 'ledger' | 'transfers';
type ModalType =
  | null
  | 'opening'
  | 'receipt'
  | 'issue'
  | 'adjustment'
  | 'transfer'
  | 'warehouse'
  | 'location';

export const Inventory: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const currency = company?.currency || 'INR';

  const [activeTab, setActiveTab] = useState<TabType>('stock');
  const [loading, setLoading] = useState(true);
  const [modalType, setModalType] = useState<ModalType>(null);
  const [submitting, setSubmitting] = useState(false);

  // Search & Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [stockStatusFilter, setStockStatusFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');

  // Master Lists
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState<Warehouse | null>(null);
  const [locations, setLocations] = useState<WarehouseLocation[]>([]);

  // Inventory Data
  const [stocks, setStocks] = useState<InventoryStockItem[]>([]);
  const [metrics, setMetrics] = useState<InventoryMetrics>({
    totalItems: 0,
    healthyCount: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalInventoryValue: 0,
    warehouseCount: 0,
  });
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);

  // Modal Form States
  const [formProductId, setFormProductId] = useState('');
  const [formWarehouseId, setFormWarehouseId] = useState('');
  const [formLocationId, setFormLocationId] = useState('');
  const [formDestWarehouseId, setFormDestWarehouseId] = useState('');
  const [formDestLocationId] = useState('');
  const [formQuantity, setFormQuantity] = useState<number | ''>('');
  const [formUnitCost, setFormUnitCost] = useState<number | ''>('');
  const [formAdjustmentType, setFormAdjustmentType] = useState<'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT'>(
    'ADJUSTMENT_IN'
  );
  const [formReason, setFormReason] = useState('');
  const [formReference, setFormReference] = useState('');

  // Warehouse Form State
  const [whName, setWhName] = useState('');
  const [whCity, setWhCity] = useState('');
  const [whState, setWhState] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [whIsPrimary, setWhIsPrimary] = useState(false);

  // Location Form State
  const [locCode, setLocCode] = useState('');
  const [locName, setLocName] = useState('');

  // Fetch Inventory Summary
  const fetchInventoryData = useCallback(async () => {
    setLoading(true);
    try {
      const summary = await InventoryService.getInventorySummary({
        search: searchTerm || undefined,
        warehouseId: warehouseFilter !== 'ALL' ? warehouseFilter : undefined,
        lowStockOnly: stockStatusFilter === 'LOW',
        outOfStockOnly: stockStatusFilter === 'OUT',
      });
      setStocks(summary.data);
      if (summary.metrics) {
        setMetrics(summary.metrics);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to load inventory summary', 'error');
    } finally {
      setLoading(false);
    }
  }, [searchTerm, warehouseFilter, stockStatusFilter, showToast]);

  // Fetch Warehouses
  const fetchWarehouses = useCallback(async () => {
    try {
      const data = await InventoryService.listWarehouses();
      setWarehouses(data);
      if (data.length > 0 && !formWarehouseId) {
        setFormWarehouseId(data[0].id);
      }
    } catch (err: any) {
      showToast('Failed to load warehouses', 'error');
    }
  }, [formWarehouseId, showToast]);

  // Fetch Products
  const fetchProducts = useCallback(async () => {
    try {
      const data = await MasterDataService.listProducts({ limit: 100 });
      setProducts(data.data);
      if (data.data.length > 0 && !formProductId) {
        setFormProductId(data.data[0].id);
      }
    } catch (err: any) {
      showToast('Failed to load product catalog', 'error');
    }
  }, [formProductId, showToast]);

  // Fetch Movements Ledger
  const fetchMovements = useCallback(async () => {
    setLoading(true);
    try {
      const res = await InventoryService.getStockMovements();
      setMovements(res.data);
    } catch (err: any) {
      showToast('Failed to load stock ledger', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Fetch Transfers
  const fetchTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await InventoryService.getStockTransfers();
      setTransfers(res.data);
    } catch (err: any) {
      showToast('Failed to load stock transfers', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Initial Load
  useEffect(() => {
    fetchWarehouses();
    fetchProducts();
  }, [fetchWarehouses, fetchProducts]);

  useEffect(() => {
    if (activeTab === 'stock') {
      fetchInventoryData();
    } else if (activeTab === 'ledger') {
      fetchMovements();
    } else if (activeTab === 'transfers') {
      fetchTransfers();
    } else if (activeTab === 'warehouses') {
      fetchWarehouses();
      setLoading(false);
    }
  }, [activeTab, fetchInventoryData, fetchMovements, fetchTransfers, fetchWarehouses]);

  useEffect(() => {
    const changed = (event: Event) => {
      if ((event as CustomEvent<{ companyId: string }>).detail?.companyId !== company?.id) return;
      if (activeTab === 'stock') void fetchInventoryData();
      if (activeTab === 'ledger') void fetchMovements();
    };
    window.addEventListener(INVENTORY_CHANGED, changed);
    return () => window.removeEventListener(INVENTORY_CHANGED, changed);
  }, [company?.id, activeTab, fetchInventoryData, fetchMovements]);

  // Fetch locations when warehouse changes in form
  useEffect(() => {
    if (formWarehouseId) {
      InventoryService.listLocations(formWarehouseId)
        .then((locs) => setLocations(locs))
        .catch(() => setLocations([]));
    } else {
      setLocations([]);
    }
  }, [formWarehouseId]);

  const openOperationModal = (type: ModalType) => {
    setModalType(type);
    setFormQuantity('');
    setFormUnitCost('');
    setFormReason('');
    setFormReference('');
  };

  const closeModal = () => {
    setModalType(null);
  };

  // Form Submission Handlers
  const handleOpeningStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProductId || !formWarehouseId || !formQuantity || formQuantity <= 0) {
      showToast('Please select product, warehouse, and enter valid quantity', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createOpeningStock({
        productId: formProductId,
        warehouseId: formWarehouseId,
        locationId: formLocationId || undefined,
        quantity: Number(formQuantity),
        unitCost: Number(formUnitCost || 0),
      });
      showToast('Opening stock recorded successfully', 'success');
      closeModal();
      fetchInventoryData();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProductId || !formWarehouseId || !formQuantity || formQuantity <= 0) {
      showToast('Please specify valid product, warehouse, and quantity', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createStockReceipt({
        productId: formProductId,
        warehouseId: formWarehouseId,
        locationId: formLocationId || undefined,
        quantity: Number(formQuantity),
        unitCost: Number(formUnitCost || 0),
        reason: formReason || undefined,
        referenceId: formReference || undefined,
      });
      showToast('Stock receipt recorded successfully', 'success');
      closeModal();
      fetchInventoryData();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProductId || !formWarehouseId || !formQuantity || formQuantity <= 0) {
      showToast('Please specify valid product, warehouse, and quantity', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createStockIssue({
        productId: formProductId,
        warehouseId: formWarehouseId,
        locationId: formLocationId || undefined,
        quantity: Number(formQuantity),
        reason: formReason || undefined,
      });
      showToast('Stock issue recorded successfully', 'success');
      closeModal();
      fetchInventoryData();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formReason.trim()) {
      showToast('Reason is strictly required for stock adjustments', 'error');
      return;
    }
    if (!formProductId || !formWarehouseId || !formQuantity || formQuantity <= 0) {
      showToast('Please select valid product, warehouse, and quantity', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createStockAdjustment({
        productId: formProductId,
        warehouseId: formWarehouseId,
        locationId: formLocationId || undefined,
        adjustmentType: formAdjustmentType,
        quantity: Number(formQuantity),
        unitCost: formUnitCost !== '' ? Number(formUnitCost) : undefined,
        reason: formReason,
      });
      showToast('Stock adjustment completed successfully', 'success');
      closeModal();
      fetchInventoryData();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProductId || !formWarehouseId || !formDestWarehouseId || !formQuantity || formQuantity <= 0) {
      showToast('Please select product, source warehouse, destination warehouse, and quantity', 'error');
      return;
    }
    if (formWarehouseId === formDestWarehouseId) {
      showToast('Source and destination warehouses must be different', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createStockTransfer({
        productId: formProductId,
        sourceWarehouseId: formWarehouseId,
        sourceLocationId: formLocationId || undefined,
        destinationWarehouseId: formDestWarehouseId,
        destinationLocationId: formDestLocationId || undefined,
        quantity: Number(formQuantity),
        reason: formReason || undefined,
      });
      showToast('Inter-warehouse stock transfer completed', 'success');
      closeModal();
      fetchInventoryData();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Operation failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWarehouseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim()) {
      showToast('Warehouse name is required', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createWarehouse({
        name: whName,
        city: whCity,
        state: whState,
        address: whAddress,
        isPrimary: whIsPrimary,
      });
      showToast('Warehouse created successfully', 'success');
      setWhName('');
      setWhCity('');
      setWhState('');
      setWhAddress('');
      setWhIsPrimary(false);
      closeModal();
      fetchWarehouses();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Failed to create warehouse', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWarehouse || !locCode.trim() || !locName.trim()) {
      showToast('Location code and name are required', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await InventoryService.createLocation(selectedWarehouse.id, {
        code: locCode.trim().toUpperCase(),
        name: locName.trim(),
      });
      showToast('Bin location added successfully', 'success');
      setLocCode('');
      setLocName('');
      closeModal();
      fetchWarehouses();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Failed to add bin location', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Real Inventory &amp; Warehousing Engine"
        description="PostgreSQL-backed real stock balances, multi-warehouse tracking, moving average valuation, and immutable stock ledger"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => openOperationModal('opening')}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Opening Stock</span>
            </button>
            <button
              onClick={() => openOperationModal('receipt')}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs font-medium transition"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Receive</span>
            </button>
            <button
              onClick={() => openOperationModal('issue')}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 text-amber-400 border border-amber-500/30 text-xs font-medium transition"
            >
              <TrendingDown className="w-3.5 h-3.5" />
              <span>Issue</span>
            </button>
            <button
              onClick={() => openOperationModal('adjustment')}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-400 border border-indigo-500/30 text-xs font-medium transition"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Adjust</span>
            </button>
            <button
              onClick={() => openOperationModal('transfer')}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>Transfer Stock</span>
            </button>
          </div>
        }
      />

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400 font-medium">Healthy Stock Items</p>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 mt-2">{metrics.healthyCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Sufficient inventory buffer</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400 font-medium">Low Stock Alerts</p>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-400 mt-2">{metrics.lowStockCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">At or below reorder level</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400 font-medium">Out of Stock</p>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-400 mt-2">{metrics.outOfStockCount}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Zero physical stock</p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400 font-medium">Total Inventory Value</p>
            <Boxes className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-white mt-2 font-mono">
            {currency === 'INR' ? '₹' : 'AED '}
            {metrics.totalInventoryValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Across {metrics.warehouseCount} active warehouses</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800 space-x-6 text-xs font-medium">
        <button
          onClick={() => setActiveTab('stock')}
          className={`pb-3 border-b-2 flex items-center space-x-2 transition ${
            activeTab === 'stock'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Boxes className="w-4 h-4" />
          <span>Stock Balances</span>
        </button>

        <button
          onClick={() => setActiveTab('warehouses')}
          className={`pb-3 border-b-2 flex items-center space-x-2 transition ${
            activeTab === 'warehouses'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <WarehouseIcon className="w-4 h-4" />
          <span>Warehouses &amp; Locations</span>
        </button>

        <button
          onClick={() => setActiveTab('ledger')}
          className={`pb-3 border-b-2 flex items-center space-x-2 transition ${
            activeTab === 'ledger'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Stock Movements Ledger</span>
        </button>

        <button
          onClick={() => setActiveTab('transfers')}
          className={`pb-3 border-b-2 flex items-center space-x-2 transition ${
            activeTab === 'transfers'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          <span>Stock Transfers</span>
        </button>
      </div>

      {/* TAB 1: Stock Balances */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by product name, SKU, or warehouse..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.warehouseCode})
                  </option>
                ))}
              </select>

              <select
                value={stockStatusFilter}
                onChange={(e) => setStockStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">All Stock Statuses</option>
                <option value="LOW">Low Stock Alerts</option>
                <option value="OUT">Out of Stock</option>
              </select>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : stocks.length === 0 ? (
            <EmptyState
              title="No Inventory Records Found"
              description={
                searchTerm
                  ? 'No inventory stock matches your search filter.'
                  : 'No inventory recorded yet. Use "Opening Stock" or "Receive" to initialize product balances.'
              }
              actionText={searchTerm ? undefined : 'Add Opening Stock'}
              onAction={searchTerm ? undefined : () => openOperationModal('opening')}
            />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Product / SKU</th>
                      <th className="py-3 px-4">Warehouse &amp; Location</th>
                      <th className="py-3 px-4 text-right">Physical On Hand</th>
                      <th className="py-3 px-4 text-right">Reorder Threshold</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4 text-right">Average Cost</th>
                      <th className="py-3 px-4 text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {stocks.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">{item.productName}</p>
                          <p className="font-mono text-[11px] text-indigo-400">{item.sku}</p>
                          <p className="text-[10px] text-slate-500">{item.categoryName}</p>
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-200">{item.warehouseName}</p>
                          <p className="font-mono text-[10px] text-slate-400">
                            {item.locationCode || 'Default Warehouse Floor'}
                          </p>
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-white">
                          {item.quantity} {item.unitSymbol}
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-slate-400">
                          {item.reorderLevel} {item.unitSymbol}
                        </td>

                        <td className="py-3 px-4 text-center">
                          {item.stockStatus === 'HEALTHY' && (
                            <StatusBadge status="HEALTHY" />
                          )}
                          {item.stockStatus === 'LOW_STOCK' && (
                            <StatusBadge status="LOW_STOCK" />
                          )}
                          {item.stockStatus === 'OUT_OF_STOCK' && (
                            <StatusBadge status="OUT_OF_STOCK" />
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-slate-300">
                          {item.currency === 'INR' ? '₹' : 'AED '}
                          {item.averageCost.toFixed(2)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                          {item.currency === 'INR' ? '₹' : 'AED '}
                          {item.inventoryValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Warehouses & Locations */}
      {activeTab === 'warehouses' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Company Warehouses</h3>
              <p className="text-xs text-slate-400">
                Manage physical storage facilities, distribution centers, and bin locations
              </p>
            </div>
            <button
              onClick={() => openOperationModal('warehouse')}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Warehouse</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {warehouses.map((w) => (
              <div key={w.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="font-semibold text-white text-sm">{w.name}</h4>
                      {w.isPrimary && (
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded-full">
                          PRIMARY
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-indigo-400 mt-0.5">{w.warehouseCode}</p>
                  </div>
                  <Building2 className="w-5 h-5 text-slate-500" />
                </div>

                <div className="space-y-1 text-xs text-slate-400 border-t border-slate-800/80 pt-2">
                  {w.city && (
                    <p className="flex items-center space-x-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-500" />
                      <span>
                        {w.city}
                        {w.state ? `, ${w.state}` : ''}
                      </span>
                    </p>
                  )}
                  <p className="text-slate-500">{w.address || 'No street address specified'}</p>
                </div>

                <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs">
                  <span className="text-slate-400">
                    Locations: <strong className="text-white">{w._count?.locations || 0}</strong>
                  </span>
                  <button
                    onClick={() => {
                      setSelectedWarehouse(w);
                      openOperationModal('location');
                    }}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium transition"
                  >
                    + Add Bin Location
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Immutable Stock Ledger */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Immutable Stock Ledger</h3>
              <p className="text-xs text-slate-400">
                Audit trail of chronological stock movements (Receipts, Issues, Adjustments &amp; Transfers)
              </p>
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : movements.length === 0 ? (
            <EmptyState
              title="No Stock Movements Recorded"
              description="Inventory movements will appear chronologically as receipts, issues, adjustments, and transfers occur."
            />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Date &amp; Time</th>
                      <th className="py-3 px-4">Movement Type</th>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Warehouse / Location</th>
                      <th className="py-3 px-4 text-right">Quantity</th>
                      <th className="py-3 px-4 text-right">Balance Before</th>
                      <th className="py-3 px-4 text-right">Balance After</th>
                      <th className="py-3 px-4">Reason / Notes</th>
                      <th className="py-3 px-4">Performed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {movements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                          {new Date(m.createdAt).toLocaleString()}
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              m.movementType === 'OPENING' || m.movementType === 'RECEIPT' || m.movementType === 'TRANSFER_IN' || m.movementType === 'ADJUSTMENT_IN'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            }`}
                          >
                            {m.movementType}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">{m.product?.name}</p>
                          <p className="font-mono text-[10px] text-indigo-400">{m.product?.sku}</p>
                        </td>

                        <td className="py-3 px-4 text-slate-300">
                          <p>{m.warehouse?.name}</p>
                          <p className="font-mono text-[10px] text-slate-400">
                            {m.location?.code || 'Main Floor'}
                          </p>
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-white">
                          {m.quantity}
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-slate-400">
                          {m.balanceBefore}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                          {m.balanceAfter}
                        </td>

                        <td className="py-3 px-4 text-slate-400 max-w-xs truncate">
                          {m.reason || '-'}
                        </td>

                        <td className="py-3 px-4 text-slate-400 font-medium">
                          {m.performedBy?.fullName || 'System'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Stock Transfers */}
      {activeTab === 'transfers' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Inter-Warehouse Stock Transfers</h3>
              <p className="text-xs text-slate-400">
                Logistics transfers between internal warehouse locations
              </p>
            </div>
            <button
              onClick={() => openOperationModal('transfer')}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>New Stock Transfer</span>
            </button>
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : transfers.length === 0 ? (
            <EmptyState
              title="No Stock Transfers Executed"
              description="Inter-warehouse stock movements will be logged here with unique transfer tracking codes."
              actionText="Create Stock Transfer"
              onAction={() => openOperationModal('transfer')}
            />
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                    <tr>
                      <th className="py-3 px-4">Transfer Code</th>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Source Warehouse</th>
                      <th className="py-3 px-4">Destination Warehouse</th>
                      <th className="py-3 px-4 text-right">Quantity</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4">Initiated By</th>
                      <th className="py-3 px-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {transfers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-mono font-bold text-indigo-400">
                          {t.transferCode}
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-semibold text-white">{t.product?.name}</p>
                          <p className="font-mono text-[10px] text-slate-400">{t.product?.sku}</p>
                        </td>

                        <td className="py-3 px-4 text-slate-300">
                          <p>{t.sourceWarehouse?.name}</p>
                          <p className="font-mono text-[10px] text-slate-500">
                            {t.sourceWarehouse?.warehouseCode}
                          </p>
                        </td>

                        <td className="py-3 px-4 text-slate-300">
                          <p>{t.destinationWarehouse?.name}</p>
                          <p className="font-mono text-[10px] text-slate-500">
                            {t.destinationWarehouse?.warehouseCode}
                          </p>
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-white">
                          {t.quantity}
                        </td>

                        <td className="py-3 px-4 text-center">
                          <StatusBadge status={t.status} />
                        </td>

                        <td className="py-3 px-4 text-slate-400">
                          {t.createdBy?.fullName || 'System'}
                        </td>

                        <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                          {new Date(t.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: Opening / Receipt / Issue / Adjustment / Transfer / Warehouse / Location */}
      {modalType && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-semibold text-white">
                {modalType === 'opening' && 'Record Opening Stock'}
                {modalType === 'receipt' && 'Receive Stock (Inward)'}
                {modalType === 'issue' && 'Issue Stock (Outward)'}
                {modalType === 'adjustment' && 'Perform Stock Adjustment'}
                {modalType === 'transfer' && 'Inter-Warehouse Stock Transfer'}
                {modalType === 'warehouse' && 'Add New Warehouse'}
                {modalType === 'location' && `Add Location to ${selectedWarehouse?.name}`}
              </h3>
              <button onClick={closeModal} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Warehouse Form */}
            {modalType === 'warehouse' && (
              <form onSubmit={handleWarehouseSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Warehouse Name *</label>
                  <input
                    type="text"
                    required
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="e.g. Central Logistics Hub"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">City</label>
                    <input
                      type="text"
                      value={whCity}
                      onChange={(e) => setWhCity(e.target.value)}
                      placeholder="e.g. Mumbai"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">State / Region</label>
                    <input
                      type="text"
                      value={whState}
                      onChange={(e) => setWhState(e.target.value)}
                      placeholder="e.g. Maharashtra"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Street Address</label>
                  <input
                    type="text"
                    value={whAddress}
                    onChange={(e) => setWhAddress(e.target.value)}
                    placeholder="Plot 45, Industrial Zone Phase 2"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex items-center space-x-2 pt-1">
                  <input
                    type="checkbox"
                    id="whPrimary"
                    checked={whIsPrimary}
                    onChange={(e) => setWhIsPrimary(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-800 text-blue-600 focus:ring-0"
                  />
                  <label htmlFor="whPrimary" className="text-slate-300">
                    Set as Primary Warehouse for this company
                  </label>
                </div>

                <div className="flex justify-end space-x-2 border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center space-x-1"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Create Warehouse</span>
                  </button>
                </div>
              </form>
            )}

            {/* Bin Location Form */}
            {modalType === 'location' && (
              <form onSubmit={handleLocationSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Location Code *</label>
                  <input
                    type="text"
                    required
                    value={locCode}
                    onChange={(e) => setLocCode(e.target.value)}
                    placeholder="e.g. A-B4-R2-B03"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Location Name *</label>
                  <input
                    type="text"
                    required
                    value={locName}
                    onChange={(e) => setLocName(e.target.value)}
                    placeholder="e.g. Aisle B4 Rack 2 Bin 03"
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex justify-end space-x-2 border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center space-x-1"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Location</span>
                  </button>
                </div>
              </form>
            )}

            {/* Inventory Operations Forms */}
            {(modalType === 'opening' ||
              modalType === 'receipt' ||
              modalType === 'issue' ||
              modalType === 'adjustment' ||
              modalType === 'transfer') && (
              <form
                onSubmit={
                  modalType === 'opening'
                    ? handleOpeningStockSubmit
                    : modalType === 'receipt'
                    ? handleReceiptSubmit
                    : modalType === 'issue'
                    ? handleIssueSubmit
                    : modalType === 'adjustment'
                    ? handleAdjustmentSubmit
                    : handleTransferSubmit
                }
                className="space-y-4 text-xs"
              >
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Select Product *</label>
                  <select
                    value={formProductId}
                    onChange={(e) => setFormProductId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">
                      {modalType === 'transfer' ? 'Source Warehouse *' : 'Warehouse *'}
                    </label>
                    <select
                      value={formWarehouseId}
                      onChange={(e) => setFormWarehouseId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.warehouseCode})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Bin Location</label>
                    <select
                      value={formLocationId}
                      onChange={(e) => setFormLocationId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500 font-mono"
                    >
                      <option value="">Default Warehouse Floor</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code} - {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {modalType === 'transfer' && (
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">
                      Destination Warehouse *
                    </label>
                    <select
                      value={formDestWarehouseId}
                      onChange={(e) => setFormDestWarehouseId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="">Select destination warehouse...</option>
                      {warehouses
                        .filter((w) => w.id !== formWarehouseId)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.warehouseCode})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {modalType === 'adjustment' && (
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Adjustment Type *</label>
                    <select
                      value={formAdjustmentType}
                      onChange={(e) => setFormAdjustmentType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="ADJUSTMENT_IN">ADJUSTMENT IN (+ Add Stock)</option>
                      <option value="ADJUSTMENT_OUT">ADJUSTMENT OUT (- Reduce Stock)</option>
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Quantity *</label>
                    <input
                      type="number"
                      required
                      min={modalType === 'opening' ? 0 : 0.0001}
                      step="any"
                      value={formQuantity}
                      onChange={(e) => setFormQuantity(e.target.value ? Number(e.target.value) : '')}
                      placeholder="e.g. 50"
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {(modalType === 'opening' ||
                    modalType === 'receipt' ||
                    (modalType === 'adjustment' && formAdjustmentType === 'ADJUSTMENT_IN')) && (
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">
                        Unit Cost ({currency})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={formUnitCost}
                        onChange={(e) => setFormUnitCost(e.target.value ? Number(e.target.value) : '')}
                        placeholder="e.g. 500.00"
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">
                    {modalType === 'adjustment' ? 'Reason (Required) *' : 'Reason / Notes'}
                  </label>
                  <input
                    type="text"
                    required={modalType === 'adjustment'}
                    value={formReason}
                    onChange={(e) => setFormReason(e.target.value)}
                    placeholder={
                      modalType === 'adjustment'
                        ? 'e.g. Annual physical count variance'
                        : 'Optional notes'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex justify-end space-x-2 border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center space-x-1"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Submit</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
