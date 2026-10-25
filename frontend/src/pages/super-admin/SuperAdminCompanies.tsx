import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SuperAdminService } from '../../services/super-admin.service';
import { CompanyListItem } from '../../types/super-admin';
import {
  Building2,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Layers,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { companyPlanLabel } from '../../utils/admin-display';

export const SuperAdminCompanies: React.FC = () => {
  const [companies, setCompanies] = useState<CompanyListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const { showToast } = useToast();

  const fetchCompanies = async () => {
    try {
      setLoading(true);
      const data = await SuperAdminService.listCompanies({
        q: search || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        country: countryFilter !== 'all' ? countryFilter : undefined,
      });
      setCompanies(data);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load companies', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, [statusFilter, countryFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCompanies();
  };

  const handleToggleStatus = async (company: CompanyListItem) => {
    const nextStatus = company.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const actionLabel = nextStatus === 'INACTIVE' ? 'suspend/deactivate' : 'reactivate';

    if (
      !window.confirm(
        `Are you sure you want to ${actionLabel} "${company.name}" (${company.companyCode})?\n\nIf deactivated, tenant users will immediately receive HTTP 403 COMPANY_INACTIVE on all protected API requests.`
      )
    ) {
      return;
    }

    try {
      setUpdatingId(company.id);
      await SuperAdminService.updateCompanyStatus(company.id, nextStatus);
      showToast(
        `Company ${company.companyCode} is now ${nextStatus}.`,
        nextStatus === 'ACTIVE' ? 'success' : 'warning'
      );
      setCompanies((prev) =>
        prev.map((c) => (c.id === company.id ? { ...c, status: nextStatus } : c))
      );
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to update company status', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Building2 className="w-6 h-6 text-indigo-400" />
            <span>Tenant Companies Directory</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Audit, monitor, and enforce subscription plans and module access across all enterprise tenants.
          </p>
        </div>

        <button
          onClick={fetchCompanies}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 font-medium transition self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-md flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <form onSubmit={handleSearchSubmit} className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by company name or code (e.g. JZX-IND-000001)..."
            className="w-full pl-10 pr-4 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
          />
        </form>

        <div className="flex items-center gap-2.5">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </div>

          {/* Country Filter */}
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span>Country:</span>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All Regions</option>
              <option value="INDIA">🇮🇳 India</option>
              <option value="UAE">🇦🇪 UAE</option>
            </select>
          </div>
        </div>
      </div>

      {/* Companies Table */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl shadow-lg overflow-hidden">
        {loading && companies.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-500 mb-2" />
            <p className="text-xs">Loading tenant companies...</p>
          </div>
        ) : companies.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Building2 className="w-10 h-10 mx-auto text-slate-600 mb-2" />
            <p className="text-sm font-semibold text-slate-300">No companies found</p>
            <p className="text-xs text-slate-500 mt-1">Try adjusting your search or filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/50 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4 font-semibold">Company / ID</th>
                  <th className="py-3 px-4 font-semibold">Region & Currency</th>
                  <th className="py-3 px-4 font-semibold">Subscription Plan</th>
                  <th className="py-3 px-4 font-semibold text-center">Users</th>
                  <th className="py-3 px-4 font-semibold text-center">Overrides</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {companies.map((company) => {
                  const isSuspended = company.status === 'INACTIVE';
                  const isUpdating = updatingId === company.id;

                  return (
                    <tr
                      key={company.id}
                      className={`hover:bg-slate-800/40 transition ${
                        isSuspended ? 'bg-rose-950/10' : ''
                      }`}
                    >
                      {/* Name & ID */}
                      <td className="py-3 px-4">
                        <Link
                          to={`/super-admin/companies/${company.id}`}
                          className="font-bold text-white hover:text-indigo-400 transition"
                        >
                          {company.name}
                        </Link>
                        <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                          {company.companyCode}
                        </div>
                      </td>

                      {/* Region */}
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-200">
                          {company.country === 'INDIA' ? '🇮🇳 India' : '🇦🇪 UAE'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {company.currency}
                        </div>
                      </td>

                      {/* Plan */}
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                          <Layers className="w-3 h-3 text-indigo-400" />
                          {companyPlanLabel(company.plan?.name)}
                        </span>
                      </td>

                      {/* Users Count */}
                      <td className="py-3 px-4 text-center">
                        <span className="font-mono font-bold text-slate-300">
                          {company.userCount}
                        </span>
                      </td>

                      {/* Overrides Count */}
                      <td className="py-3 px-4 text-center">
                        {company.overrideCount > 0 ? (
                          <span className="font-mono text-[11px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                            {company.overrideCount} active
                          </span>
                        ) : (
                          <span className="text-slate-500 font-mono text-[11px]">0</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase ${
                            company.status === 'ACTIVE'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {company.status === 'ACTIVE' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          {company.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {/* Toggle Status Button */}
                          <button
                            onClick={() => handleToggleStatus(company)}
                            disabled={isUpdating}
                            title={isSuspended ? 'Reactivate tenant' : 'Deactivate tenant'}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition ${
                              isSuspended
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20'
                            }`}
                          >
                            {isUpdating ? (
                              <Loader2 className="w-3 h-3 animate-spin inline" />
                            ) : isSuspended ? (
                              'Activate'
                            ) : (
                              'Deactivate'
                            )}
                          </button>

                          {/* Manage Link */}
                          <Link
                            to={`/super-admin/companies/${company.id}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-[11px] transition shadow"
                          >
                            <span>Manage</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

