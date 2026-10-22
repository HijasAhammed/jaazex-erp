import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { TableSkeleton } from '../../components/ui/LoadingSkeleton';
import { MasterDataService } from '../../services/master-data.service';
import { Customer } from '../../types/master-data';
import {
  Search,
  Filter,
  Plus,
  Mail,
  Phone,
  Building2,
  User,
  Edit2,
  Trash2,
  CheckCircle2,
  Loader2,
  X,
  Save,
} from 'lucide-react';

export const Customers: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const defaultCurrency = company?.currency || 'INR';
  const defaultCountry = company?.country || 'INDIA';

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'ACTIVE' | 'INACTIVE'>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    legalName: '',
    customerType: 'BUSINESS' as 'BUSINESS' | 'INDIVIDUAL',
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
    creditLimit: '',
    paymentTermsDays: '30',
    notes: '',
  });

  const fetchCustomers = useCallback(async () => {
    try {
      setLoading(true);
      const res = await MasterDataService.listCustomers({
        q: searchTerm || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      });
      setCustomers(res.data);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load customers', 'error');
    } finally {
      setLoading(false);
    }
  }, [searchTerm, statusFilter, showToast]);

  useEffect(() => {
    fetchCustomers();
  }, [fetchCustomers]);

  const openCreateModal = () => {
    setEditingCustomer(null);
    setFormData({
      name: '',
      legalName: '',
      customerType: 'BUSINESS',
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
      creditLimit: '',
      paymentTermsDays: '30',
      notes: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setFormData({
      name: c.name || '',
      legalName: c.legalName || '',
      customerType: c.customerType || 'BUSINESS',
      email: c.email || '',
      phone: c.phone || '',
      alternatePhone: c.alternatePhone || '',
      website: c.website || '',
      billingAddress: c.billingAddress || '',
      shippingAddress: c.shippingAddress || '',
      city: c.city || '',
      state: c.state || '',
      postalCode: c.postalCode || '',
      country: c.country || defaultCountry,
      taxRegistrationNumber: c.taxRegistrationNumber || '',
      currency: c.currency || defaultCurrency,
      creditLimit: c.creditLimit !== null && c.creditLimit !== undefined ? String(c.creditLimit) : '',
      paymentTermsDays: String(c.paymentTermsDays ?? 30),
      notes: c.notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast('Customer name is required', 'error');
      return;
    }

    try {
      setSaving(true);
      const payload: any = {
        name: formData.name.trim(),
        legalName: formData.legalName.trim() || undefined,
        customerType: formData.customerType,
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
        creditLimit: formData.creditLimit !== '' ? Number(formData.creditLimit) : undefined,
        paymentTermsDays: Number(formData.paymentTermsDays) || 30,
        notes: formData.notes.trim() || undefined,
      };

      if (editingCustomer) {
        await MasterDataService.updateCustomer(editingCustomer.id, payload);
        showToast(`Customer "${formData.name}" updated successfully`, 'success');
      } else {
        await MasterDataService.createCustomer(payload);
        showToast(`Customer "${formData.name}" registered successfully`, 'success');
      }

      setIsModalOpen(false);
      await fetchCustomers();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to save customer', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (c: Customer) => {
    const nextState = !c.isActive;
    const actionLabel = nextState ? 'reactivate' : 'deactivate';

    if (!window.confirm(`Are you sure you want to ${actionLabel} customer "${c.name}"?`)) {
      return;
    }

    try {
      if (nextState) {
        await MasterDataService.updateCustomer(c.id, { isActive: true });
        showToast(`Customer "${c.name}" reactivated`, 'success');
      } else {
        await MasterDataService.deactivateCustomer(c.id);
        showToast(`Customer "${c.name}" deactivated`, 'warning');
      }
      await fetchCustomers();
    } catch (err: any) {
      showToast(err?.response?.data?.message || `Failed to ${actionLabel} customer`, 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <PageHeader
        title="Customer Directory"
        description="Enterprise client master accounts, credit limits, and tax profiles"
        actions={
          <button
            onClick={openCreateModal}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add Customer</span>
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
            placeholder="Search by customer code, name, email, or phone..."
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

      {/* Customer List */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <TableSkeleton rows={5} />
        ) : customers.length === 0 ? (
          <EmptyState
            title="No Customers Found"
            description={searchTerm ? "No customers match your search criteria." : "No customer accounts registered yet. Click 'Add Customer' to create one."}
            actionText={searchTerm ? undefined : "Add Customer"}
            onAction={searchTerm ? undefined : openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider font-semibold">
                  <th className="py-3 px-4">Customer / Code</th>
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
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        {c.customerType === 'BUSINESS' ? (
                          <Building2 className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        ) : (
                          <User className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        )}
                        <span>{c.name}</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 mt-0.5">{c.customerCode}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                        {c.customerType}
                      </span>
                    </td>

                    <td className="py-3 px-4 space-y-0.5">
                      {c.email && (
                        <div className="flex items-center space-x-1 text-slate-300">
                          <Mail className="w-3 h-3 text-slate-500" />
                          <span className="truncate max-w-[140px]">{c.email}</span>
                        </div>
                      )}
                      {c.phone && (
                        <div className="flex items-center space-x-1 text-slate-400 text-[11px]">
                          <Phone className="w-3 h-3 text-slate-500" />
                          <span>{c.phone}</span>
                        </div>
                      )}
                      {!c.email && !c.phone && <span className="text-slate-600">—</span>}
                    </td>

                    <td className="py-3 px-4">
                      <div className="text-slate-300">{c.city ? `${c.city}, ${c.country}` : c.country}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{c.currency}</div>
                    </td>

                    <td className="py-3 px-4 font-mono text-slate-300">
                      {c.taxRegistrationNumber || <span className="text-slate-600">—</span>}
                    </td>

                    <td className="py-3 px-4 text-slate-300">
                      <div>{c.paymentTermsDays} days</div>
                      {c.creditLimit !== null && c.creditLimit !== undefined && (
                        <div className="text-[10px] text-slate-400 font-mono">
                          Limit: {c.currency} {Number(c.creditLimit).toLocaleString()}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4">
                      <StatusBadge status={c.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center space-x-1">
                        <button
                          onClick={() => openEditModal(c)}
                          className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition"
                          title="Edit Customer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleToggleActive(c)}
                          className={`p-1.5 rounded transition ${
                            c.isActive
                              ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                              : 'text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10'
                          }`}
                          title={c.isActive ? 'Deactivate' : 'Reactivate'}
                        >
                          {c.isActive ? <Trash2 className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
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

      {/* Modal: Create/Edit Customer */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingCustomer ? `Edit Customer (${editingCustomer.customerCode})` : 'Register New Customer Account'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Customer Name <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Acme Industrial Logistics"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Legal / Registered Name</label>
                  <input
                    type="text"
                    value={formData.legalName}
                    onChange={(e) => setFormData({ ...formData, legalName: e.target.value })}
                    placeholder="Acme Industrial Pvt Ltd"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Account Type</label>
                  <select
                    value={formData.customerType}
                    onChange={(e: any) => setFormData({ ...formData, customerType: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="BUSINESS">Business / Corporate</option>
                    <option value="INDIVIDUAL">Individual Person</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Tax Registration Number (GSTIN/TRN)</label>
                  <input
                    type="text"
                    value={formData.taxRegistrationNumber}
                    onChange={(e) => setFormData({ ...formData, taxRegistrationNumber: e.target.value })}
                    placeholder={formData.country === 'INDIA' ? '27AAAAA0000A1Z5' : '100000000000003'}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="billing@acme.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Primary Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 98765 43210"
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
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Credit Limit ({formData.currency})</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.creditLimit}
                    onChange={(e) => setFormData({ ...formData, creditLimit: e.target.value })}
                    placeholder="100000"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">City</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    placeholder="Mumbai / Dubai"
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
                  placeholder="Street address, building, suite..."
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
                  <span>Save Customer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
