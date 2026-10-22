import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/LoadingSkeleton';
import { MasterDataService } from '../../services/master-data.service';
import { Supplier } from '../../types/master-data';
import {
  Search,
  Filter,
  Plus,
  Mail,
  Phone,
  Edit2,
  Trash2,
  CheckCircle2,
  Loader2,
  X,
  Save,
  PackageCheck,
} from 'lucide-react';

export const Suppliers: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const defaultCurrency = company?.currency || 'INR';
  const defaultCountry = company?.country || 'INDIA';

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'INACTIVE'>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    legalName: '',
    supplierType: 'BUSINESS' as 'BUSINESS' | 'INDIVIDUAL',
    email: '',
    phone: '',
    alternatePhone: '',
    website: '',
    billingAddress: '',
    shippingAddress: '',
    city: '',
    state: '',
    postalCode: '',
    country: defaultCountry,
    taxRegistrationNumber: '',
    currency: defaultCurrency,
    paymentTermsDays: '30',
    notes: '',
  });

  const fetchSuppliers = useCallback(async () => {
    try {
      setLoading(true);
      const res = await MasterDataService.listSuppliers({
        q: searchTerm || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      setSuppliers(res.data);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load suppliers', 'error');
    } finally {
      setLoading(false);
    }
  }, [searchTerm, statusFilter, showToast]);

  useEffect(() => {
    fetchSuppliers();
  }, [fetchSuppliers]);

  const openCreateModal = () => {
    setEditingSupplier(null);
    setFormData({
      name: '',
      legalName: '',
      supplierType: 'BUSINESS',
      email: '',
      phone: '',
      alternatePhone: '',
      website: '',
      billingAddress: '',
      shippingAddress: '',
      city: '',
      state: '',
      postalCode: '',
      country: defaultCountry,
      taxRegistrationNumber: '',
      currency: defaultCurrency,
      paymentTermsDays: '30',
      notes: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (s: Supplier) => {
    setEditingSupplier(s);
    setFormData({
      name: s.name || '',
      legalName: s.legalName || '',
      supplierType: s.supplierType || 'BUSINESS',
      email: s.email || '',
      phone: s.phone || '',
      alternatePhone: s.alternatePhone || '',
      website: s.website || '',
      billingAddress: s.billingAddress || '',
      shippingAddress: s.shippingAddress || '',
      city: s.city || '',
      state: s.state || '',
      postalCode: s.postalCode || '',
      country: s.country || defaultCountry,
      taxRegistrationNumber: s.taxRegistrationNumber || '',
      currency: s.currency || defaultCurrency,
      paymentTermsDays: String(s.paymentTermsDays ?? 30),
      notes: s.notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast('Supplier name is required', 'error');
      return;
    }

    try {
      setSaving(true);
      const payload: any = {
        name: formData.name.trim(),
        legalName: formData.legalName.trim() || undefined,
        supplierType: formData.supplierType,
        email: formData.email.trim() || undefined,
        phone: formData.phone.trim() || undefined,
        alternatePhone: formData.alternatePhone.trim() || undefined,
        website: formData.website.trim() || undefined,
        billingAddress: formData.billingAddress.trim() || undefined,
        shippingAddress: formData.shippingAddress.trim() || undefined,
        city: formData.city.trim() || undefined,
        state: formData.state.trim() || undefined,
        postalCode: formData.postalCode.trim() || undefined,
        country: formData.country,
        taxRegistrationNumber: formData.taxRegistrationNumber.trim() || undefined,
        currency: formData.currency,
        paymentTermsDays: Number(formData.paymentTermsDays) || 30,
        notes: formData.notes.trim() || undefined,
      };

      if (editingSupplier) {
        await MasterDataService.updateSupplier(editingSupplier.id, payload);
        showToast(`Supplier "${formData.name}" updated successfully`, 'success');
      } else {
        await MasterDataService.createSupplier(payload);
        showToast(`Supplier "${formData.name}" registered successfully`, 'success');
      }

      setIsModalOpen(false);
      await fetchSuppliers();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to save supplier', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (s: Supplier) => {
    const nextState = !s.isActive;
    const actionLabel = nextState ? 'reactivate' : 'deactivate';

    if (!window.confirm(`Are you sure you want to ${actionLabel} supplier "${s.name}"?`)) {
      return;
    }

    try {
      if (nextState) {
        await MasterDataService.updateSupplier(s.id, { isActive: true });
        showToast(`Supplier "${s.name}" reactivated`, 'success');
      } else {
        await MasterDataService.deactivateSupplier(s.id);
        showToast(`Supplier "${s.name}" deactivated`, 'warning');
      }
      await fetchSuppliers();
    } catch (err: any) {
      showToast(err?.response?.data?.message || `Failed to ${actionLabel} supplier`, 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <PageHeader
        title="Supplier Directory"
        description="Vendor master records, procurement accounts, and tax profiles"
        actions={
          <button
            onClick={openCreateModal}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Supplier</span>
          </button>
        }
      />

      {/* Search & Filter Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by supplier code, name, email, or phone..."
            className="w-full pl-10 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="flex items-center space-x-2">
          <Filter className="w-4 h-4 text-slate-400" />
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

      {/* Supplier List Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} />
        ) : suppliers.length === 0 ? (
          <EmptyState
            title="No Suppliers Found"
            description={searchTerm ? "No suppliers match your search criteria." : "No supplier accounts registered yet. Click 'Add Supplier' to create one."}
            actionText={searchTerm ? undefined : "Add Supplier"}
            onAction={searchTerm ? undefined : openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider font-semibold">
                  <th className="py-3 px-4">Supplier / Code</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Tax ID</th>
                  <th className="py-3 px-4">Terms</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <PackageCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{s.name}</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 mt-0.5">{s.supplierCode}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {s.supplierType}
                      </span>
                    </td>

                    <td className="py-3 px-4 space-y-0.5">
                      {s.email && (
                        <div className="flex items-center space-x-1 text-slate-300">
                          <Mail className="w-3 h-3 text-slate-500" />
                          <span className="truncate max-w-[140px]">{s.email}</span>
                        </div>
                      )}
                      {s.phone && (
                        <div className="flex items-center space-x-1 text-slate-400 text-[11px]">
                          <Phone className="w-3 h-3 text-slate-500" />
                          <span>{s.phone}</span>
                        </div>
                      )}
                      {!s.email && !s.phone && <span className="text-slate-600">—</span>}
                    </td>

                    <td className="py-3 px-4">
                      <div className="text-slate-300">{s.city ? `${s.city}, ${s.country}` : s.country}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{s.currency}</div>
                    </td>

                    <td className="py-3 px-4 font-mono text-slate-300">
                      {s.taxRegistrationNumber || <span className="text-slate-600">—</span>}
                    </td>

                    <td className="py-3 px-4 text-slate-300">
                      <div>{s.paymentTermsDays} days</div>
                    </td>

                    <td className="py-3 px-4">
                      <StatusBadge status={s.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center space-x-1">
                        <button
                          onClick={() => openEditModal(s)}
                          className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                          title="Edit Supplier"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleActive(s)}
                          className={`p-1.5 rounded transition ${
                            s.isActive
                              ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                              : 'text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10'
                          }`}
                          title={s.isActive ? 'Deactivate' : 'Reactivate'}
                        >
                          {s.isActive ? <Trash2 className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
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

      {/* Modal: Create/Edit Supplier */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingSupplier ? `Edit Supplier (${editingSupplier.supplierCode})` : 'Register New Vendor Account'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Supplier / Vendor Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Global Industrial Components"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Legal / Registered Name</label>
                  <input
                    type="text"
                    value={formData.legalName}
                    onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                    placeholder="Global Industrial Components FZE"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Vendor Type</label>
                  <select
                    value={formData.supplierType}
                    onChange={(e: any) => setFormData({ ...formData, supplierType: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="BUSINESS">Business / Corporate</option>
                    <option value="INDIVIDUAL">Individual Contractor</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Tax Reg Number (GSTIN/TRN)</label>
                  <input
                    type="text"
                    value={formData.taxRegistrationNumber}
                    onChange={(e) => setFormData({ ...formData, taxRegistrationNumber: e.target.value })}
                    placeholder={formData.country === 'INDIA' ? '27BBBBB0000B1Z5' : '100000000000009'}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="sales@globalcomponents.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Primary Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+971 4 123 4567"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Country</label>
                  <select
                    value={formData.country}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        country: e.target.value,
                        currency: e.target.value === 'UAE' ? 'AED' : 'INR',
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="INDIA">India (INR)</option>
                    <option value="UAE">UAE (AED)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Payment Terms (Days)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.paymentTermsDays}
                    onChange={(e) => setFormData({ ...formData, paymentTermsDays: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">City</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    placeholder="Jebel Ali / Pune"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Billing Address</label>
                <textarea
                  rows={2}
                  value={formData.billingAddress}
                  onChange={(e) => setFormData({ ...formData, billingAddress: e.target.value })}
                  placeholder="Vendor facility address..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow transition"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Supplier</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

