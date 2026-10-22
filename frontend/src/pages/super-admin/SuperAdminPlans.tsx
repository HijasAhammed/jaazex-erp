import React, { useEffect, useState } from 'react';
import { SuperAdminService } from '../../services/super-admin.service';
import { SubscriptionPlan, MasterModule } from '../../types/super-admin';
import {
  Layers,
  CheckCircle2,
  XCircle,
  Plus,
  Edit2,
  Building2,
  Loader2,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export const SuperAdminPlans: React.FC = () => {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [modules, setModules] = useState<MasterModule[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [formData, setFormData] = useState<{
    code: string;
    name: string;
    description: string;
    moduleCodes: string[];
  }>({
    code: '',
    name: '',
    description: '',
    moduleCodes: [],
  });
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  const loadData = async () => {
    try {
      setLoading(true);
      const [plansData, modulesData] = await Promise.all([
        SuperAdminService.listPlans(),
        SuperAdminService.listModules(),
      ]);
      setPlans(plansData);
      setModules(modulesData);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load subscription plans', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openCreateModal = () => {
    setEditingPlan(null);
    setFormData({
      code: '',
      name: '',
      description: '',
      moduleCodes: modules.map((m) => m.code),
    });
    setModalOpen(true);
  };

  const openEditModal = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    setFormData({
      code: plan.code,
      name: plan.name,
      description: plan.description || '',
      moduleCodes: plan.modules.filter((m) => m.enabled).map((m) => m.code),
    });
    setModalOpen(true);
  };

  const toggleModule = (code: string) => {
    setFormData((prev) => ({
      ...prev,
      moduleCodes: prev.moduleCodes.includes(code)
        ? prev.moduleCodes.filter((c) => c !== code)
        : [...prev.moduleCodes, code],
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast('Plan name is required', 'error');
      return;
    }

    try {
      setSaving(true);
      if (editingPlan) {
        await SuperAdminService.updatePlan(editingPlan.id, {
          name: formData.name,
          description: formData.description,
          moduleCodes: formData.moduleCodes,
        });
        showToast(`Plan "${formData.name}" updated successfully.`, 'success');
      } else {
        if (!formData.code.trim()) {
          showToast('Plan code is required', 'error');
          return;
        }
        await SuperAdminService.createPlan({
          code: formData.code.toUpperCase().replace(/\s+/g, '_'),
          name: formData.name,
          description: formData.description,
          moduleCodes: formData.moduleCodes,
        });
        showToast(`Plan "${formData.name}" created successfully.`, 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to save plan', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Layers className="w-6 h-6 text-indigo-400" />
            <span>Subscription Plans & Tiers</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Configure default module entitlements bundled with each subscription tier.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 font-medium transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs transition shadow"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Plan</span>
          </button>
        </div>
      </div>

      {/* Plans Cards Grid */}
      {loading && plans.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-2" />
          <p className="text-xs">Loading plans...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plans.map((plan) => {
            const enabledModuleCodes = new Set(
              plan.modules.filter((m) => m.enabled).map((m) => m.code)
            );

            return (
              <div
                key={plan.id}
                className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg flex flex-col justify-between space-y-5"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-500/10 px-2.5 py-0.5 rounded border border-indigo-500/20">
                      {plan.code}
                    </span>
                    <button
                      onClick={() => openEditModal(plan)}
                      className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded transition"
                      title="Edit Plan"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <h3 className="text-lg font-bold text-white">{plan.name}</h3>
                  <p className="text-xs text-slate-400 mt-1 min-h-[32px]">
                    {plan.description || 'Standard plan tier for business operations.'}
                  </p>

                  <div className="mt-4 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-500" />
                      Active Tenants:
                    </span>
                    <span className="font-mono font-bold text-white">
                      {plan.companiesCount} companies
                    </span>
                  </div>

                  {/* Modules Checklist */}
                  <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                      <span>Included Modules</span>
                      <span className="font-mono text-indigo-400">
                        {enabledModuleCodes.size} / {modules.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                      {modules.map((m) => {
                        const isIncluded = enabledModuleCodes.has(m.code);
                        return (
                          <div
                            key={m.code}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[10px] ${
                              isIncluded
                                ? 'bg-slate-950 text-slate-200 font-medium'
                                : 'text-slate-600 line-through'
                            }`}
                          >
                            {isIncluded ? (
                              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="w-3 h-3 text-slate-600 shrink-0" />
                            )}
                            <span className="truncate">{m.name}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => openEditModal(plan)}
                  className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs border border-slate-700 transition"
                >
                  Configure Modules
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Plan Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-xl w-full p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white">
                {editingPlan ? `Edit Plan: ${editingPlan.name}` : 'Create Subscription Plan'}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              {!editingPlan && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Plan Code (e.g. GROWTH_TIER)
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white uppercase font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="ENTERPRISE_PLUS"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Plan Display Name
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Enterprise Plus"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Description of target customer segment and capacity..."
                />
              </div>

              {/* Modules Selector */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-300">
                    Included ERP Modules ({formData.moduleCodes.length} selected)
                  </label>
                  <div className="flex gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          moduleCodes: modules.map((m) => m.code),
                        })
                      }
                      className="text-indigo-400 hover:underline"
                    >
                      Select All
                    </button>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, moduleCodes: [] })}
                      className="text-slate-400 hover:underline"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 bg-slate-950 p-3 rounded-lg border border-slate-800 max-h-48 overflow-y-auto">
                  {modules.map((m) => {
                    const checked = formData.moduleCodes.includes(m.code);
                    return (
                      <label
                        key={m.code}
                        className={`flex items-center gap-2 p-1.5 rounded cursor-pointer text-xs transition ${
                          checked ? 'bg-indigo-950/40 text-white' : 'text-slate-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleModule(m.code)}
                          className="rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span className="truncate">{m.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Save Plan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

