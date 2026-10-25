import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { SuperAdminService } from '../../services/super-admin.service';
import { CompanyDetail, SubscriptionPlan, ModuleEntitlement } from '../../types/super-admin';
import {
  Building2,
  ArrowLeft,
  ShieldAlert,
  Layers,
  Boxes,
  Users,
  History,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RotateCcw,
  SlidersHorizontal,
  Loader2,
  Save,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { auditIpLabel } from '../../utils/admin-display';

export const SuperAdminCompanyDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<CompanyDetail | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('');
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [updatingModuleId, setUpdatingModuleId] = useState<string | null>(null);

  // Override Modal state
  const [overrideModal, setOverrideModal] = useState<{
    open: boolean;
    module: ModuleEntitlement | null;
    targetState: boolean;
    reason: string;
  }>({
    open: false,
    module: null,
    targetState: true,
    reason: '',
  });

  const { showToast } = useToast();

  const loadData = async () => {
    if (!id) return;
    try {
      setLoading(true);
      const [companyData, availablePlans] = await Promise.all([
        SuperAdminService.getCompanyDetail(id),
        SuperAdminService.listPlans(),
      ]);
      setData(companyData);
      setPlans(availablePlans);
      if (companyData.subscription?.plan?.id) {
        setSelectedPlanId(companyData.subscription.plan.id);
      }
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load company details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const handleToggleStatus = async () => {
    if (!data) return;
    const nextStatus = data.company.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const warning =
      nextStatus === 'INACTIVE'
        ? `Are you sure you want to suspend "${data.company.name}"?\nAll tenant users will be blocked with HTTP 403 COMPANY_INACTIVE immediately.`
        : `Reactivate "${data.company.name}"?\nTenant users will regain access to their workspace.`;

    if (!window.confirm(warning)) return;

    try {
      setIsUpdatingStatus(true);
      await SuperAdminService.updateCompanyStatus(data.company.id, nextStatus);
      showToast(
        `Company status changed to ${nextStatus}.`,
        nextStatus === 'ACTIVE' ? 'success' : 'warning'
      );
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to update company status', 'error');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleAssignPlan = async () => {
    if (!data || !selectedPlanId) return;
    try {
      setIsUpdatingPlan(true);
      await SuperAdminService.assignCompanyPlan(data.company.id, selectedPlanId);
      showToast('Subscription plan updated successfully.', 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to update plan', 'error');
    } finally {
      setIsUpdatingPlan(false);
    }
  };

  const openOverrideModal = (module: ModuleEntitlement, targetState: boolean) => {
    setOverrideModal({
      open: true,
      module,
      targetState,
      reason: '',
    });
  };

  const handleApplyOverride = async () => {
    if (!data || !overrideModal.module) return;
    try {
      setUpdatingModuleId(overrideModal.module.moduleId);
      await SuperAdminService.updateCompanyModuleOverride(
        data.company.id,
        overrideModal.module.moduleId,
        {
          enabled: overrideModal.targetState,
          reason: overrideModal.reason.trim() || undefined,
        }
      );
      showToast(
        `Module "${overrideModal.module.moduleName}" overridden to ${
          overrideModal.targetState ? 'ENABLED' : 'DISABLED'
        }.`,
        'success'
      );
      setOverrideModal({ open: false, module: null, targetState: true, reason: '' });
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to set module override', 'error');
    } finally {
      setUpdatingModuleId(null);
    }
  };

  const handleResetOverride = async (module: ModuleEntitlement) => {
    if (!data) return;
    if (
      !window.confirm(
        `Revert module "${module.moduleName}" to plan default (${
          module.planEnabled ? 'ENABLED' : 'DISABLED'
        })?`
      )
    ) {
      return;
    }

    try {
      setUpdatingModuleId(module.moduleId);
      await SuperAdminService.updateCompanyModuleOverride(data.company.id, module.moduleId, {
        resetToPlan: true,
      });
      showToast(`Module "${module.moduleName}" reset to plan default.`, 'info');
      await loadData();
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to reset module override', 'error');
    } finally {
      setUpdatingModuleId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-3" />
        <p className="text-sm">Loading tenant company details...</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-400">Company not found.</p>
        <Link
          to="/super-admin/companies"
          className="mt-4 inline-flex items-center gap-2 text-indigo-400 hover:text-indigo-300 text-xs font-semibold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Companies Directory
        </Link>
      </div>
    );
  }

  const { company, subscription, users, entitlements, recentAuditLogs } = data;
  const isSuspended = company.status === 'INACTIVE';

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center space-x-3">
          <Link
            to="/super-admin/companies"
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-extrabold text-white tracking-tight">
                {company.name}
              </h1>
              <span className="font-mono text-xs px-2.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                {company.companyCode}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Registered on {new Date(company.createdAt).toLocaleDateString()}
            </p>
          </div>
        </div>

        {/* Status Action */}
        <div className="flex items-center gap-3">
          <button
            onClick={handleToggleStatus}
            disabled={isUpdatingStatus}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs border transition ${
              isSuspended
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border-rose-500/30'
            }`}
          >
            {isUpdatingStatus ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isSuspended ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            <span>{isSuspended ? 'Reactivate Company' : 'Deactivate / Suspend Company'}</span>
          </button>
        </div>
      </div>

      {/* Inactive Warning Alert */}
      {isSuspended && (
        <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-4 flex items-start gap-3 text-rose-200 text-xs">
          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">COMPANY CURRENTLY SUSPENDED:</span> All tenant user
            sessions are blocked with HTTP 403 `COMPANY_INACTIVE`. Super Admin operations remain
            fully accessible. Reactivate to restore employee access.
          </div>
        </div>
      )}

      {/* Grid: Company Profile & Plan Subscription */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Company Profile Details */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-400" />
            Tenant Context
          </h2>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-800/80">
              <span className="text-slate-400">Jurisdiction</span>
              <span className="font-semibold text-white">
                {company.country === 'INDIA' ? '🇮🇳 India (GST)' : '🇦🇪 UAE (VAT)'}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800/80">
              <span className="text-slate-400">Operational Currency</span>
              <span className="font-mono font-bold text-white">{company.currency}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800/80">
              <span className="text-slate-400">Account Status</span>
              <span
                className={`font-bold ${
                  company.status === 'ACTIVE' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {company.status}
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800/80">
              <span className="text-slate-400">Active Users</span>
              <span className="font-mono text-white">{users.length} registered</span>
            </div>
          </div>
        </div>

        {/* Subscription Plan Card */}
        <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              Subscription Plan & Tier
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
              {subscription?.plan?.name || 'No Plan Assigned'}
            </span>
          </div>

          <p className="text-xs text-slate-400">
            Assigned plan defines the baseline feature set for all users in this tenant company.
            Changing the plan updates module entitlements automatically.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="flex-1">
              <select
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 text-slate-100 text-xs rounded-lg px-3.5 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.code}) — {p.description}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={handleAssignPlan}
              disabled={isUpdatingPlan || selectedPlanId === subscription?.plan?.id}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-800 disabled:text-slate-600 text-white font-semibold text-xs transition shadow"
            >
              {isUpdatingPlan ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Apply Plan Changes</span>
            </button>
          </div>
        </div>
      </div>

      {/* Module Entitlement Matrix (16 Modules) */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl shadow-lg overflow-hidden space-y-4 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Boxes className="w-4 h-4 text-indigo-400" />
              Module Entitlement Hierarchy Matrix (16 Modules)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Security invariant: Plan Module &rarr; Company Override &rarr; User Permission &rarr;
              API Access.
            </p>
          </div>
          <div className="text-xs text-slate-400 font-mono">
            Active: <strong className="text-emerald-400">{entitlements.filter((e) => e.effectiveEnabled).length}</strong> / 16
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4 font-semibold">Module</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold text-center">Plan Baseline</th>
                <th className="py-3 px-4 font-semibold text-center">Company Override</th>
                <th className="py-3 px-4 font-semibold text-center">Effective Access</th>
                <th className="py-3 px-4 font-semibold text-right">Administrative Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {entitlements.map((mod) => {
                const isBusy = updatingModuleId === mod.moduleId;

                return (
                  <tr key={mod.moduleId} className="hover:bg-slate-800/30 transition">
                    {/* Name & Code */}
                    <td className="py-3 px-4">
                      <div className="font-bold text-white">{mod.moduleName}</div>
                      <div className="font-mono text-[10px] text-slate-400">{mod.moduleCode}</div>
                    </td>

                    {/* Category */}
                    <td className="py-3 px-4">
                      <span className="font-mono text-[10px] uppercase text-slate-300 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                        {mod.category}
                      </span>
                    </td>

                    {/* Plan Default */}
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                          mod.planEnabled ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {mod.planEnabled ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        {mod.planEnabled ? 'Included' : 'Excluded'}
                      </span>
                    </td>

                    {/* Override Status */}
                    <td className="py-3 px-4 text-center">
                      {mod.hasOverride ? (
                        <div className="inline-flex flex-col items-center">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              mod.overrideEnabled
                                ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            Forced {mod.overrideEnabled ? 'Enabled' : 'Disabled'}
                          </span>
                          {mod.overrideReason && (
                            <span className="text-[10px] text-slate-400 italic mt-0.5 max-w-[130px] truncate" title={mod.overrideReason}>
                              "{mod.overrideReason}"
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-600 font-mono text-[11px]">— None —</span>
                      )}
                    </td>

                    {/* Effective Access */}
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          mod.effectiveEnabled
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {mod.effectiveEnabled ? 'Active' : 'Disabled'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                        ) : mod.hasOverride ? (
                          <button
                            onClick={() => handleResetOverride(mod)}
                            title="Revert to Plan default"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium border border-slate-700 transition"
                          >
                            <RotateCcw className="w-3 h-3 text-amber-400" />
                            <span>Reset to Plan</span>
                          </button>
                        ) : (
                          <>
                            {mod.planEnabled ? (
                              <button
                                onClick={() => openOverrideModal(mod, false)}
                                className="px-2 py-1 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-[11px] font-medium border border-rose-500/20 transition"
                              >
                                Override: Disable
                              </button>
                            ) : (
                              <button
                                onClick={() => openOverrideModal(mod, true)}
                                className="px-2 py-1 rounded bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 text-[11px] font-medium border border-indigo-500/20 transition"
                              >
                                Override: Enable
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Users & Audit Logs in 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Company Users Directory */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-400" />
            Tenant Users ({users.length})
          </h2>

          <div className="divide-y divide-slate-800/80 text-xs">
            {users.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">{u.fullName}</div>
                  <div className="font-mono text-slate-400 text-[11px]">{u.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                    {u.role}
                  </span>
                  <span
                    className={`text-[10px] font-bold ${
                      u.status === 'ACTIVE' ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {u.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Company Audit Logs */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400" />
            Tenant Audit Trail
          </h2>

          <div className="divide-y divide-slate-800/80 text-xs">
            {recentAuditLogs.length === 0 ? (
              <p className="text-slate-500 py-4">No audit logs recorded for this tenant yet.</p>
            ) : (
              recentAuditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-mono text-[11px] font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                      {log.event}
                    </span>
                    <div className="text-[10px] text-slate-400 font-mono mt-1">
                      {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300 font-mono text-right max-w-[200px] truncate">
                    {auditIpLabel(log.ipAddress)}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal: Set Module Override */}
      {overrideModal.open && overrideModal.module && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  overrideModal.targetState
                    ? 'bg-indigo-500/20 text-indigo-400'
                    : 'bg-rose-500/20 text-rose-400'
                }`}
              >
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  Override {overrideModal.module.moduleName}
                </h3>
                <p className="text-xs text-slate-400 font-mono">
                  Target: {overrideModal.targetState ? 'FORCE ENABLED' : 'FORCE DISABLED'}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              This will override the plan default for this specific company. This decision will be
              recorded in the security audit log.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Reason / Justification (Optional)
              </label>
              <input
                type="text"
                value={overrideModal.reason}
                onChange={(e) =>
                  setOverrideModal({ ...overrideModal, reason: e.target.value })
                }
                placeholder="e.g. Promotional pilot, Add-on purchase, Regulatory exception..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() =>
                  setOverrideModal({ open: false, module: null, targetState: true, reason: '' })
                }
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleApplyOverride}
                className={`px-4 py-2 rounded-lg font-bold text-xs text-white shadow ${
                  overrideModal.targetState
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                Apply Module Override
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

