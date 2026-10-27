import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/LoadingSkeleton';
import { MasterDataService } from '../../services/master-data.service';
import { Product, ProductCategory, UnitOfMeasure } from '../../types/master-data';
import {
  Search,
  Filter,
  Plus,
  Boxes,
  Edit2,
  Trash2,
  CheckCircle2,
  Loader2,
  X,
  Save,
  Tag,
  Ruler,
} from 'lucide-react';

export const Products: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const defaultCurrency = company?.currency || 'INR';
  const taxOptions = company?.country === 'UAE'
    ? [
        { code: 'VAT_STANDARD', rate: 5, label: 'UAE VAT — Standard (5%)' },
        { code: 'VAT_ZERO_RATED', rate: 0, label: 'UAE VAT — Zero-rated (0%)' },
        { code: 'VAT_EXEMPT', rate: 0, label: 'UAE VAT — Exempt (0%)' },
      ]
    : [
        { code: 'GST_STANDARD', rate: 18, label: 'India GST — Standard (18%)' },
        { code: 'GST_REDUCED_5', rate: 5, label: 'India GST — 5%' },
        { code: 'GST_HIGH_40', rate: 40, label: 'India GST — Special (40%)' },
        { code: 'GST_ZERO_RATED', rate: 0, label: 'India GST — Zero-rated (0%)' },
        { code: 'GST_EXEMPT', rate: 0, label: 'India GST — Exempt (0%)' },
      ];

  const [activeTab, setActiveTab] = useState<'products' | 'categories' | 'units'>('products');

  // Products state
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [units, setUnits] = useState<UnitOfMeasure[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'INACTIVE'>('all');

  // Product Modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  const [productForm, setProductForm] = useState({
    sku: '',
    name: '',
    description: '',
    categoryId: '',
    unitId: '',
    productType: 'GOODS' as 'GOODS' | 'SERVICE',
    barcode: '',
    brand: '',
    purchasePrice: '0',
    sellingPrice: '0',
    reorderLevel: '0',
    isStockTracked: true,
    taxCategory: 'GST_STANDARD',
    defaultTaxRate: '18',
  });

  // Category Modal State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ProductCategory | null>(null);
  const [categoryForm, setCategoryForm] = useState({ code: '', name: '', description: '' });
  const [savingCategory, setSavingCategory] = useState(false);

  // Unit Modal State
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitOfMeasure | null>(null);
  const [unitForm, setUnitForm] = useState({ code: '', name: '', symbol: '', description: '' });
  const [savingUnit, setSavingUnit] = useState(false);

  const loadAllMasterData = useCallback(async () => {
    try {
      setLoading(true);
      const [productsRes, categoriesRes, unitsRes] = await Promise.all([
        MasterDataService.listProducts({
          q: searchTerm || undefined,
          categoryId: categoryFilter !== 'all' ? categoryFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        }),
        MasterDataService.listCategories(),
        MasterDataService.listUnits(),
      ]);

      setProducts(productsRes.data);
      setCategories(categoriesRes);
      setUnits(unitsRes);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load products master data', 'error');
    } finally {
      setLoading(false);
    }
  }, [searchTerm, categoryFilter, statusFilter, showToast]);

  useEffect(() => {
    loadAllMasterData();
  }, [loadAllMasterData]);

  // Product Handlers
  const openCreateProductModal = () => {
    if (categories.length === 0 || units.length === 0) {
      showToast('Please create at least one Category and Unit of Measure first', 'warning');
    }
    setEditingProduct(null);
    setProductForm({
      sku: '',
      name: '',
      description: '',
      categoryId: categories.find((c) => c.isActive)?.id || '',
      unitId: units.find((u) => u.isActive)?.id || '',
      productType: 'GOODS',
      barcode: '',
      brand: '',
      purchasePrice: '0',
      sellingPrice: '0',
      reorderLevel: '0',
      isStockTracked: true,
      taxCategory: taxOptions[0].code,
      defaultTaxRate: String(taxOptions[0].rate),
    });
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setProductForm({
      sku: p.sku || '',
      name: p.name || '',
      description: p.description || '',
      categoryId: p.categoryId,
      unitId: p.unitId,
      productType: p.productType || 'GOODS',
      barcode: p.barcode || '',
      brand: p.brand || '',
      purchasePrice: String(p.purchasePrice ?? 0),
      sellingPrice: String(p.sellingPrice ?? 0),
      reorderLevel: String(p.reorderLevel ?? 0),
      isStockTracked: p.isStockTracked ?? true,
      taxCategory: p.taxCategory || '',
      defaultTaxRate: String(p.defaultTaxRate ?? ''),
    });
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim()) {
      showToast('Product name is required', 'error');
      return;
    }
    if (!productForm.categoryId) {
      showToast('Please select a Category', 'error');
      return;
    }
    if (!productForm.unitId) {
      showToast('Please select a Unit of Measure', 'error');
      return;
    }

    try {
      setSavingProduct(true);
      const payload: any = {
        sku: productForm.sku.trim() || undefined,
        name: productForm.name.trim(),
        description: productForm.description.trim() || undefined,
        categoryId: productForm.categoryId,
        unitId: productForm.unitId,
        productType: productForm.productType,
        barcode: productForm.barcode.trim() || undefined,
        brand: productForm.brand.trim() || undefined,
        purchasePrice: Number(productForm.purchasePrice) || 0,
        sellingPrice: Number(productForm.sellingPrice) || 0,
        reorderLevel: Number(productForm.reorderLevel) || 0,
        isStockTracked: productForm.isStockTracked,
        taxCategory: productForm.taxCategory,
        defaultTaxRate: Number(productForm.defaultTaxRate),
        currency: defaultCurrency,
      };

      if (editingProduct) {
        await MasterDataService.updateProduct(editingProduct.id, payload);
        showToast(`Product "${productForm.name}" updated successfully`, 'success');
      } else {
        await MasterDataService.createProduct(payload);
        showToast(`Product "${productForm.name}" added to catalog`, 'success');
      }

      setIsProductModalOpen(false);
      await loadAllMasterData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to save product', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProductActive = async (p: Product) => {
    const nextState = !p.isActive;
    const actionLabel = nextState ? 'reactivate' : 'deactivate';

    if (!window.confirm(`Are you sure you want to ${actionLabel} product "${p.name}"?`)) {
      return;
    }

    try {
      if (nextState) {
        await MasterDataService.updateProduct(p.id, { isActive: true });
        showToast(`Product "${p.name}" reactivated`, 'success');
      } else {
        await MasterDataService.deactivateProduct(p.id);
        showToast(`Product "${p.name}" deactivated`, 'warning');
      }
      await loadAllMasterData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || `Failed to ${actionLabel} product`, 'error');
    }
  };

  // Category Handlers
  const openCreateCategoryModal = () => {
    setEditingCategory(null);
    setCategoryForm({ code: '', name: '', description: '' });
    setIsCategoryModalOpen(true);
  };

  const openEditCategoryModal = (cat: ProductCategory) => {
    setEditingCategory(cat);
    setCategoryForm({ code: cat.code, name: cat.name, description: cat.description || '' });
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryForm.name.trim()) {
      showToast('Category name is required', 'error');
      return;
    }

    try {
      setSavingCategory(true);
      if (editingCategory) {
        await MasterDataService.updateCategory(editingCategory.id, {
          name: categoryForm.name.trim(),
          description: categoryForm.description.trim() || undefined,
        });
        showToast(`Category "${categoryForm.name}" updated`, 'success');
      } else {
        await MasterDataService.createCategory({
          code: categoryForm.code.trim() || undefined,
          name: categoryForm.name.trim(),
          description: categoryForm.description.trim() || undefined,
        });
        showToast(`Category "${categoryForm.name}" created`, 'success');
      }
      setIsCategoryModalOpen(false);
      await loadAllMasterData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to save category', 'error');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleToggleCategoryActive = async (cat: ProductCategory) => {
    const nextState = !cat.isActive;
    const actionLabel = nextState ? 'reactivate' : 'deactivate';

    if (!window.confirm(`Are you sure you want to ${actionLabel} category "${cat.name}"?`)) {
      return;
    }

    try {
      if (nextState) {
        await MasterDataService.updateCategory(cat.id, { isActive: true });
        showToast(`Category "${cat.name}" reactivated`, 'success');
      } else {
        await MasterDataService.deactivateCategory(cat.id);
        showToast(`Category "${cat.name}" deactivated`, 'warning');
      }
      await loadAllMasterData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || `Failed to ${actionLabel} category`, 'error');
    }
  };

  // Unit Handlers
  const openCreateUnitModal = () => {
    setEditingUnit(null);
    setUnitForm({ code: '', name: '', symbol: '', description: '' });
    setIsUnitModalOpen(true);
  };

  const openEditUnitModal = (u: UnitOfMeasure) => {
    setEditingUnit(u);
    setUnitForm({ code: u.code, name: u.name, symbol: u.symbol, description: u.description || '' });
    setIsUnitModalOpen(true);
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitForm.code.trim() || !unitForm.name.trim() || !unitForm.symbol.trim()) {
      showToast('Unit code, name, and symbol are required', 'error');
      return;
    }

    try {
      setSavingUnit(true);
      if (editingUnit) {
        await MasterDataService.updateUnit(editingUnit.id, {
          code: unitForm.code.trim().toUpperCase(),
          name: unitForm.name.trim(),
          symbol: unitForm.symbol.trim(),
          description: unitForm.description.trim() || undefined,
        });
        showToast(`Unit "${unitForm.name}" updated`, 'success');
      } else {
        await MasterDataService.createUnit({
          code: unitForm.code.trim().toUpperCase(),
          name: unitForm.name.trim(),
          symbol: unitForm.symbol.trim(),
          description: unitForm.description.trim() || undefined,
        });
        showToast(`Unit "${unitForm.name}" created`, 'success');
      }
      setIsUnitModalOpen(false);
      await loadAllMasterData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to save unit of measure', 'error');
    } finally {
      setSavingUnit(false);
    }
  };

  const handleToggleUnitActive = async (u: UnitOfMeasure) => {
    const nextState = !u.isActive;
    const actionLabel = nextState ? 'reactivate' : 'deactivate';

    if (!window.confirm(`Are you sure you want to ${actionLabel} unit "${u.name}"?`)) {
      return;
    }

    try {
      if (nextState) {
        await MasterDataService.updateUnit(u.id, { isActive: true });
        showToast(`Unit "${u.name}" reactivated`, 'success');
      } else {
        await MasterDataService.deactivateUnit(u.id);
        showToast(`Unit "${u.name}" deactivated`, 'warning');
      }
      await loadAllMasterData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || `Failed to ${actionLabel} unit`, 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <PageHeader
        title="Products & Master Data Catalog"
        description="Master inventory SKU definitions, pricing, categories, and units of measure"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={openCreateCategoryModal}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Tag className="w-3.5 h-3.5 text-blue-400" />
              <span>New Category</span>
            </button>
            <button
              onClick={openCreateUnitModal}
              className="flex items-center space-x-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Ruler className="w-3.5 h-3.5 text-emerald-400" />
              <span>New Unit</span>
            </button>
            <button
              onClick={openCreateProductModal}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </button>
          </div>
        }
      />

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center space-x-1 border-b border-slate-800 text-xs font-medium">
        <button
          onClick={() => setActiveTab('products')}
          className={`flex items-center space-x-2 px-4 py-2.5 border-b-2 transition ${
            activeTab === 'products'
              ? 'border-blue-500 text-white font-bold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Boxes className="w-4 h-4 text-blue-400" />
          <span>Products Catalog ({products.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('categories')}
          className={`flex items-center space-x-2 px-4 py-2.5 border-b-2 transition ${
            activeTab === 'categories'
              ? 'border-blue-500 text-white font-bold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Tag className="w-4 h-4 text-amber-400" />
          <span>Product Categories ({categories.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('units')}
          className={`flex items-center space-x-2 px-4 py-2.5 border-b-2 transition ${
            activeTab === 'units'
              ? 'border-blue-500 text-white font-bold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Ruler className="w-4 h-4 text-emerald-400" />
          <span>Units of Measure ({units.length})</span>
        </button>
      </div>

      {/* TAB 1: PRODUCTS LIST */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by SKU, product name, barcode, or brand..."
                className="w-full pl-10 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="flex items-center space-x-2">
              <Filter className="w-4 h-4 text-slate-400" />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e: any) => setStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="all">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>
            </div>
          </div>

          {/* Products Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
            {loading ? (
              <TableSkeleton rows={5} />
            ) : products.length === 0 ? (
              <EmptyState
                title="No Products Found"
                description={
                  searchTerm || categoryFilter !== 'all'
                    ? 'No products match your filter criteria.'
                    : "No products added to catalog yet. Click 'Add Product' to create one."
                }
                actionText={searchTerm ? undefined : 'Add Product'}
                onAction={searchTerm ? undefined : openCreateProductModal}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider font-semibold">
                      <th className="py-3 px-4">Product / SKU</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Unit</th>
                      <th className="py-3 px-4 text-right">Purchase Price</th>
                      <th className="py-3 px-4 text-right">Selling Price</th>
                      <th className="py-3 px-4 text-center">Stock Tracked</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {products.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4">
                          <div className="font-bold text-white flex items-center gap-1.5">
                            <Boxes className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            <span>{p.name}</span>
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                            SKU: {p.sku} {p.brand ? `• ${p.brand}` : ''}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-slate-300">
                          <span className="font-medium">{p.category?.name || 'Unassigned'}</span>
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            {p.unit?.symbol || 'PCS'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right font-mono text-slate-400">
                          {p.currency} {Number(p.purchasePrice).toFixed(2)}
                        </td>

                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                          {p.currency} {Number(p.sellingPrice).toFixed(2)}
                        </td>

                        <td className="py-3 px-4 text-center">
                          {p.isStockTracked ? (
                            <span className="text-[10px] font-mono text-blue-400 bg-blue-500/10 px-2 py-0.5 rounded border border-blue-500/20">
                              Yes (Reorder: {p.reorderLevel})
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-500">Service</span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <StatusBadge status={p.isActive ? 'ACTIVE' : 'INACTIVE'} />
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center space-x-1">
                            <button
                              onClick={() => openEditProductModal(p)}
                              className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                              title="Edit Product"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleToggleProductActive(p)}
                              className={`p-1.5 rounded transition ${
                                p.isActive
                                  ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                                  : 'text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10'
                              }`}
                              title={p.isActive ? 'Deactivate' : 'Reactivate'}
                            >
                              {p.isActive ? <Trash2 className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CATEGORIES LIST */}
      {activeTab === 'categories' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 bg-slate-950/50 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              Product Categories Master Catalog
            </span>
            <button
              onClick={openCreateCategoryModal}
              className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Category</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider font-semibold">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Category Name</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-center">Products Count</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4 font-mono font-bold text-amber-400">{cat.code}</td>
                    <td className="py-3 px-4 font-bold text-white">{cat.name}</td>
                    <td className="py-3 px-4 text-slate-400">{cat.description || '—'}</td>
                    <td className="py-3 px-4 text-center font-mono text-slate-300">
                      {cat.productCount ?? 0} products
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={cat.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center space-x-1">
                        <button
                          onClick={() => openEditCategoryModal(cat)}
                          className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleCategoryActive(cat)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                        >
                          {cat.isActive ? <Trash2 className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: UNITS LIST */}
      {activeTab === 'units' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
          <div className="p-4 bg-slate-950/50 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              Units of Measure Master Catalog
            </span>
            <button
              onClick={openCreateUnitModal}
              className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Unit</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider font-semibold">
                  <th className="py-3 px-4">Unit Code</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Symbol</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-center">Products Count</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {units.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4 font-mono font-bold text-emerald-400">{u.code}</td>
                    <td className="py-3 px-4 font-bold text-white">{u.name}</td>
                    <td className="py-3 px-4 font-mono text-slate-300">{u.symbol}</td>
                    <td className="py-3 px-4 text-slate-400">{u.description || '—'}</td>
                    <td className="py-3 px-4 text-center font-mono text-slate-300">
                      {u.productCount ?? 0} products
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center space-x-1">
                        <button
                          onClick={() => openEditUnitModal(u)}
                          className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleUnitActive(u)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                        >
                          {u.isActive ? <Trash2 className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Create/Edit Product */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingProduct ? `Edit Product (${editingProduct.sku})` : 'Add New Catalog Product'}
              </h3>
              <button onClick={() => setIsProductModalOpen(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Product Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    placeholder="High Pressure Control Valve 2-inch"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    SKU Code (Auto-generated if blank)
                  </label>
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    placeholder="JZX-PRD-000001"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Category <span className="text-rose-400">*</span>
                  </label>
                  <select
                    required
                    value={productForm.categoryId}
                    onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select Category</option>
                    {categories
                      .filter((c) => c.isActive)
                      .map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name} ({cat.code})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Unit of Measure <span className="text-rose-400">*</span>
                  </label>
                  <select
                    required
                    value={productForm.unitId}
                    onChange={(e) => setProductForm({ ...productForm, unitId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select Unit</option>
                    {units
                      .filter((u) => u.isActive)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.symbol})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Purchase Price ({defaultCurrency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={productForm.purchasePrice}
                    onChange={(e) => setProductForm({ ...productForm, purchasePrice: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Selling Price ({defaultCurrency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={productForm.sellingPrice}
                    onChange={(e) => setProductForm({ ...productForm, sellingPrice: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Tax category (based on company country)</label>
                  <select
                    required
                    value={productForm.taxCategory}
                    onChange={(e) => {
                      const tax = taxOptions.find((option) => option.code === e.target.value);
                      if (tax) setProductForm({ ...productForm, taxCategory: tax.code, defaultTaxRate: String(tax.rate) });
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {!taxOptions.some((option) => option.code === productForm.taxCategory) && (
                      <option value={productForm.taxCategory} disabled>Old or incompatible tax category — please select a valid rate</option>
                    )}
                    {taxOptions.map((option) => (
                      <option key={option.code} value={option.code}>{option.label}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Tax rate: {productForm.defaultTaxRate}%. Confirm the product classification with your accountant.
                    {editingProduct && !taxOptions.some((option) => option.code === productForm.taxCategory) &&
                      ' This existing product has an incompatible regional tax configuration and must be corrected.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Product Type</label>
                  <select
                    value={productForm.productType}
                    onChange={(e: any) => setProductForm({ ...productForm, productType: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="GOODS">Goods (Physical Inventory)</option>
                    <option value="SERVICE">Service (Non-inventory)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Reorder Threshold Level</label>
                  <input
                    type="number"
                    min="0"
                    value={productForm.reorderLevel}
                    onChange={(e) => setProductForm({ ...productForm, reorderLevel: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Barcode / EAN (Optional)</label>
                  <input
                    type="text"
                    value={productForm.barcode}
                    onChange={(e) => setProductForm({ ...productForm, barcode: e.target.value })}
                    placeholder="8901234567890"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Manufacturer Brand (Optional)</label>
                  <input
                    type="text"
                    value={productForm.brand}
                    onChange={(e) => setProductForm({ ...productForm, brand: e.target.value })}
                    placeholder="Honeywell / Emerson"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={productForm.description}
                  onChange={(e) => setProductForm({ ...productForm, description: e.target.value })}
                  placeholder="Detailed specifications and technical attributes..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow transition"
                >
                  {savingProduct ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Product</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Category Create/Edit */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingCategory ? 'Edit Product Category' : 'Create Product Category'}
              </h3>
              <button onClick={() => setIsCategoryModalOpen(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Category Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={categoryForm.name}
                  onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
                  placeholder="Valves & Actuators"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {!editingCategory && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Category Code (Auto-generated if blank)
                  </label>
                  <input
                    type="text"
                    value={categoryForm.code}
                    onChange={(e) => setCategoryForm({ ...categoryForm, code: e.target.value })}
                    placeholder="JZX-CAT-000001"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={categoryForm.description}
                  onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value })}
                  placeholder="Category description..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCategoryModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow transition"
                >
                  {savingCategory ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Category</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Unit Create/Edit */}
      {isUnitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingUnit ? 'Edit Unit of Measure' : 'Create Unit of Measure'}
              </h3>
              <button onClick={() => setIsUnitModalOpen(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUnit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Unit Code (e.g., PCS, KG, BOX) <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={unitForm.code}
                  onChange={(e) => setUnitForm({ ...unitForm, code: e.target.value })}
                  placeholder="PCS"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Full Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={unitForm.name}
                  onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })}
                  placeholder="Pieces"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Symbol <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={unitForm.symbol}
                  onChange={(e) => setUnitForm({ ...unitForm, symbol: e.target.value })}
                  placeholder="pcs"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={unitForm.description}
                  onChange={(e) => setUnitForm({ ...unitForm, description: e.target.value })}
                  placeholder="Unit description..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsUnitModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUnit}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow transition"
                >
                  {savingUnit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Unit</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
