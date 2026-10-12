import React, { useEffect, useState, useCallback } from 'react';
import { SuperAdminService } from '../../services/super-admin.service';
import { ActivationCodeItem } from '../../types/super-admin';
import { useToast } from '../../context/ToastContext';
import {
  KeyRound,
  Plus,
  RefreshCw,
  Copy,
  Check,
  Calendar,
  Building2,
  Ban,
  CheckCircle2,
  AlertTriangle,
  Filter,
} from 'lucide-react';

export const SuperAdminActivationCodes: React.FC = () => {
  const { showToast } = useToast();

  const [codes, setCodes] = useState<ActivationCodeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Form state
  const [maxUses, setMaxUses] = useState(1);
  const [expiresInDays, setExpiresInDays] = useState<string>('30');

  // Just-generated code display modal
  const [newlyCreatedCode, setNewlyCreatedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchCodes = useCallback(async () => {
    try {
      setLoading(true);
      const data = await SuperAdminService.listActivationCodes({
        status: filterStatus === 'all' ? undefined : filterStatus,
      });
      setCodes(data);
    } catch (err: unknown) {
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      showToast(errObj.response?.data?.error?.message || 'Failed to fetch activation codes', 'error');
    } finally {
      setLoading(false);
    }
  }, [filterStatus, showToast]);

  useEffect(() => {
    fetchCodes();
  }, [fetchCodes]);

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsGenerating(true);
      const res = await SuperAdminService.createActivationCode({
        maxUses: Number(maxUses) || 1,
        expiresInDays: expiresInDays ? Number(expiresInDays) : undefined,
      });

      setNewlyCreatedCode(res.code);
      setIsCreateModalOpen(false);
      setMaxUses(1);
      setExpiresInDays('30');
      showToast('Activation code generated successfully', 'success');
      await fetchCodes();
    } catch (err: unknown) {
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      showToast(errObj.response?.data?.error?.message || 'Failed to generate activation code', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    if (!window.confirm('Are you sure you want to revoke this activation code? It will immediately become unusable for customer onboarding.')) {
      return;
    }

    try {
      await SuperAdminService.revokeActivationCode(id);
      showToast('Activation code revoked', 'success');
      await fetchCodes();
    } catch (err: unknown) {
      const errObj = err as { response?: { data?: { error?: { message?: string } } } };
      showToast(errObj.response?.data?.error?.message || 'Failed to revoke activation code', 'error');
    }
  };

  const handleCopyCode = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    showToast('Activation code copied to clipboard!', 'info');
    setTimeout(() => setCopied(false), 2500);
  };

  // Metrics
  const totalCodes = codes.length;
  const activeCodes = codes.filter((c) => c.status === 'ACTIVE').length;
  const consumedCodes = codes.filter((c) => c.status === 'CONSUMED').length;
  const revokedOrExpired = codes.filter((c) => ['REVOKED', 'EXPIRED'].includes(c.status)).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <KeyRound className="w-6 h-6 text-amber-400" />
            <span>Customer Activation Codes</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Generate and manage cryptographic tenant onboarding codes. Required for customer registration.
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => {
              fetchCodes();
              showToast('Refreshed activation codes', 'info');
            }}
            disabled={loading}
            className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-medium border border-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center space-x-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-400 text-slate-950 font-bold text-xs shadow-lg shadow-amber-600/20 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Generate Code</span>
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Total Generated</p>
          <p className="text-2xl font-bold text-white mt-1">{totalCodes}</p>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Active & Available</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">{activeCodes}</p>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Consumed / Onboarded</p>
          <p className="text-2xl font-bold text-indigo-400 mt-1">{consumedCodes}</p>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Revoked / Expired</p>
          <p className="text-2xl font-bold text-rose-400 mt-1">{revokedOrExpired}</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
        <div className="flex items-center space-x-2 text-xs text-slate-400">
          <Filter className="w-3.5 h-3.5" />
          <span>Filter Status:</span>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-500"
          >
            <option value="all">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="CONSUMED">Consumed</option>
            <option value="EXPIRED">Expired</option>
            <option value="REVOKED">Revoked</option>
          </select>
        </div>

        <span className="text-xs text-slate-500">
          Showing {codes.length} code{codes.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Codes Table */}
      {loading ? (
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-12 text-center text-slate-400 text-xs flex flex-col items-center justify-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-amber-500" />
          <span>Loading activation codes...</span>
        </div>
      ) : codes.length === 0 ? (
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-12 text-center text-slate-400">
          <KeyRound className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-white">No activation codes found</h3>
          <p className="text-xs text-slate-400 mt-1 mb-4">
            {filterStatus !== 'all'
              ? 'No codes matched the selected status filter.'
              : 'Generate your first customer activation code to allow customer onboarding.'}
          </p>
          {filterStatus === 'all' && (
            <button
              onClick={() => setIsCreateModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md transition"
            >
              Generate First Code
            </button>
          )}
        </div>
      ) : (
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Identifier / Hash</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Usage</th>
                  <th className="py-3 px-4">Expires</th>
                  <th className="py-3 px-4">Consumed By Company</th>
                  <th className="py-3 px-4">Created Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {codes.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 font-mono font-medium text-slate-200">
                      <div className="flex items-center space-x-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="truncate max-w-[140px]" title={c.codeHash}>
                          {c.codeHash.slice(0, 16)}...
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          c.status === 'ACTIVE'
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                            : c.status === 'CONSUMED'
                            ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30'
                            : c.status === 'EXPIRED'
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-slate-300">
                      {c.usedCount} / {c.maxUses}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {c.expiresAt ? (
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          {new Date(c.expiresAt).toLocaleDateString()}
                        </span>
                      ) : (
                        <span className="text-slate-500">Never</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      {c.consumedByCompany ? (
                        <div className="flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span className="text-white font-medium">
                            {c.consumedByCompany.name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            ({c.consumedByCompany.companyCode})
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-500 italic">Not yet consumed</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {new Date(c.createdAt).toLocaleDateString()}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      {c.status === 'ACTIVE' ? (
                        <button
                          onClick={() => handleRevoke(c.id)}
                          className="px-2.5 py-1 rounded bg-rose-950/60 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 transition text-xs font-medium inline-flex items-center space-x-1"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      ) : (
                        <span className="text-slate-600 text-xs">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GENERATE CODE MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span>Generate New Activation Code</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Creates a cryptographically secure onboarding code for a customer tenant.
                </p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCode} className="space-y-4 pt-1">
              <p className="text-xs text-slate-400">Codes use 128 bits of cryptographic randomness and are shown once.</p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Max Uses *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    required
                    value={maxUses}
                    onChange={(e) => setMaxUses(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono text-white focus:outline-none focus:border-amber-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    1 for single-tenant invitation.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Expires In (Days)
                  </label>
                  <select
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="7">7 Days</option>
                    <option value="14">14 Days</option>
                    <option value="30">30 Days</option>
                    <option value="90">90 Days</option>
                    <option value="">Never Expires</option>
                  </select>
                </div>
              </div>

              <div className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 text-xs text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  The plaintext code will only be displayed <strong>once</strong> immediately following generation. Only a salted HMAC-SHA256 hash is permanently stored in the database.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  disabled={isGenerating}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold shadow-md transition disabled:opacity-50"
                >
                  {isGenerating ? 'Generating...' : 'Confirm & Generate Code'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CODE GENERATED SUCCESS MODAL */}
      {newlyCreatedCode && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4">
            <div className="text-center space-y-1.5">
              <div className="w-12 h-12 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto border border-amber-500/30">
                <CheckCircle2 className="w-6 h-6 text-amber-400" />
              </div>
              <h3 className="text-base font-bold text-white">Activation Code Ready</h3>
              <p className="text-xs text-slate-400">
                Provide this onboarding key to the customer organization to complete registration.
              </p>
            </div>

            <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-4 flex items-center justify-between">
              <span className="font-mono text-lg font-extrabold tracking-wider text-amber-300 select-all">
                {newlyCreatedCode}
              </span>
              <button
                onClick={() => handleCopyCode(newlyCreatedCode)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow transition"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400 text-center leading-relaxed">
              Customers can verify this code at <span className="text-indigo-400 font-mono">/activate</span> and register their company at <span className="text-blue-400 font-mono">/register</span>.
            </p>

            <button
              onClick={() => setNewlyCreatedCode(null)}
              className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs transition"
            >
              Done & Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

