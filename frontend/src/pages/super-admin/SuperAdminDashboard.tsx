import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SuperAdminService } from '../../services/super-admin.service';
import { PlatformStats } from '../../types/super-admin';
import {
  Building2,
  Users,
  ShieldAlert,
  Layers,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Globe2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { auditIpLabel, subscriptionPlanCode } from '../../utils/admin-display';

export const SuperAdminDashboard: React.FC = () => {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const fetchStats = async () => {
    try {
      setLoading(true);
      const data = await SuperAdminService.getPlatformStats();
      setStats(data);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load platform stats', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  if (loading && !stats) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-3" />
        <p className="text-sm">Loading Platform Control Center...</p>
      </div>
    );
  }

  const metrics = stats?.metrics;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-3">
            <span>SaaS Platform Control Center</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30">
              LIVE
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Global multi-tenant governance, company onboarding management, and module entitlement enforcement.
          </p>
        </div>

        <button
          onClick={fetchStats}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 font-medium transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Metrics</span>
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Companies */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Tenant Companies
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-white">
            {metrics?.totalCompanies ?? 0}
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs">
            <span className="text-emerald-400 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {metrics?.activeCompanies ?? 0} Active
            </span>
            <span className="text-rose-400 font-medium flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5" />
              {metrics?.inactiveCompanies ?? 0} Inactive
            </span>
          </div>
        </div>

        {/* Global Regional Distribution */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Regional Operations
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Globe2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-white">
            {(metrics?.indiaCompanies ?? 0) + (metrics?.uaeCompanies ?? 0)}
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs">
            <span className="text-blue-400 font-medium">
              🇮🇳 {metrics?.indiaCompanies ?? 0} India (INR)
            </span>
            <span className="text-amber-400 font-medium">
              🇦🇪 {metrics?.uaeCompanies ?? 0} UAE (AED)
            </span>
          </div>
        </div>

        {/* Total Registered Users */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Platform Users
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-white">
            {metrics?.totalUsers ?? 0}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
            <span className="text-emerald-400 font-medium">
              {metrics?.activeUsers ?? 0}
            </span>
            <span>Active authenticated accounts</span>
          </div>
        </div>

        {/* Subscription Plans */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Active Plans
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-white">
            {stats?.planDistribution.length ?? 0}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-400 truncate">
            {stats?.planDistribution.map((p) => (
              <span key={p.code} className="font-mono text-[11px] text-slate-300">
                {p.name.split(' ')[0]}: <strong className="text-indigo-400">{p.companiesCount}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Two Column Layout: Plan Distribution & Recent Registrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Plan Distribution Breakdown */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400" />
              Subscription Distribution
            </h2>
            <Link
              to="/super-admin/plans"
              className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-medium"
            >
              Manage Plans <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-4">
            {stats?.planDistribution.map((plan) => {
              const total = metrics?.totalCompanies || 1;
              const pct = Math.round((plan.companiesCount / total) * 100);
              return (
                <div key={plan.code} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      {plan.name} ({plan.code})
                    </span>
                    <span className="text-slate-400 font-mono">
                      {plan.companiesCount} tenants ({pct}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        plan.code === 'ENTERPRISE'
                          ? 'bg-gradient-to-r from-indigo-500 to-purple-500'
                          : plan.code === 'PROFESSIONAL'
                          ? 'bg-gradient-to-r from-blue-500 to-indigo-500'
                          : 'bg-gradient-to-r from-slate-400 to-slate-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Company Registrations */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-400" />
              Recent Registrations
            </h2>
            <Link
              to="/super-admin/companies"
              className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-medium"
            >
              All Companies <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-slate-800/80">
            {stats?.recentRegistrations.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No companies registered yet.</p>
            ) : (
              stats?.recentRegistrations.map((comp) => (
                <div key={comp.id} className="py-3 flex items-center justify-between">
                  <div className="min-w-0 pr-4">
                    <Link
                      to={`/super-admin/companies/${comp.id}`}
                      className="text-xs font-bold text-white hover:text-indigo-400 transition truncate block"
                    >
                      {comp.name}
                    </Link>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-400 font-mono">
                      <span>{comp.companyCode}</span>
                      <span>•</span>
                      <span>{comp.country === 'INDIA' ? '🇮🇳 India' : '🇦🇪 UAE'}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        comp.status === 'ACTIVE'
                          ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                      }`}
                    >
                      {comp.status}
                    </span>
                    <span className="text-[10px] text-indigo-300 font-semibold bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                      {subscriptionPlanCode(comp.subscription?.plan?.code)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Security & Audit Events Feed */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-6 shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400" />
            Platform Security & Audit Stream
          </h2>
          <Link
            to="/super-admin/audit-logs"
            className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-medium"
          >
            Full Audit Logs <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="pb-3 font-semibold">Timestamp</th>
                <th className="pb-3 font-semibold">Event</th>
                <th className="pb-3 font-semibold">Company</th>
                <th className="pb-3 font-semibold">User</th>
                <th className="pb-3 font-semibold">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {stats?.recentAuditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5">
                    <span className="font-mono text-[11px] font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {log.event}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-200">
                    {log.company?.name ? (
                      <span>
                        {log.company.name}{' '}
                        <span className="font-mono text-slate-400 text-[10px]">
                          ({log.company.companyCode})
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-500 font-mono">Platform</span>
                    )}
                  </td>
                  <td className="py-2.5 text-slate-300 font-mono text-[11px]">
                    {log.user?.email || 'System'}
                  </td>
                  <td className="py-2.5 text-slate-400 font-mono text-[11px]">
                    {auditIpLabel(log.ipAddress)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

