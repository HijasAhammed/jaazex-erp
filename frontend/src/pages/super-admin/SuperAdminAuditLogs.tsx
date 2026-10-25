import React, { useEffect, useState } from 'react';
import { SuperAdminService } from '../../services/super-admin.service';
import { SuperAdminAuditLog } from '../../types/super-admin';
import {
  History,
  Filter,
  ShieldAlert,
  Loader2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { auditIpLabel } from '../../utils/admin-display';

export const SuperAdminAuditLogs: React.FC = () => {
  const [logs, setLogs] = useState<SuperAdminAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventFilter, setEventFilter] = useState('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const { showToast } = useToast();

  const fetchLogs = async () => {
    try {
      setLoading(true);
      const data = await SuperAdminService.listAuditLogs({
        event: eventFilter !== 'all' ? eventFilter : undefined,
        limit: 100,
      });
      setLogs(data);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load audit logs', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [eventFilter]);

  const toggleExpand = (id: string) => {
    setExpandedLogId(expandedLogId === id ? null : id);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <History className="w-6 h-6 text-indigo-400" />
            <span>Platform Security & Audit Stream</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Immutable, cross-tenant audit log recording administrative actions, security transitions, and access changes.
          </p>
        </div>

        <button
          onClick={fetchLogs}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 font-medium transition self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Stream</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 shadow-md flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Filter className="w-4 h-4 text-slate-400" />
          <span>Filter by Event:</span>
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
          >
            <option value="all">ALL EVENTS</option>
            <option value="COMPANY_ACTIVATED">COMPANY_ACTIVATED</option>
            <option value="COMPANY_DEACTIVATED">COMPANY_DEACTIVATED</option>
            <option value="PLAN_ASSIGNED">PLAN_ASSIGNED</option>
            <option value="MODULE_OVERRIDE_SET">MODULE_OVERRIDE_SET</option>
            <option value="MODULE_OVERRIDE_REMOVED">MODULE_OVERRIDE_REMOVED</option>
            <option value="PLAN_CREATED">PLAN_CREATED</option>
            <option value="PLAN_UPDATED">PLAN_UPDATED</option>
            <option value="USER_LOGIN">USER_LOGIN</option>
            <option value="USER_LOGOUT">USER_LOGOUT</option>
            <option value="COMPANY_REGISTERED">COMPANY_REGISTERED</option>
          </select>
        </div>

        <div className="text-xs text-slate-500 font-mono">
          Showing {logs.length} latest events
        </div>
      </div>

      {/* Audit Logs Table */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-xl shadow-lg overflow-hidden">
        {loading && logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-500 mb-2" />
            <p className="text-xs">Loading audit stream...</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <ShieldAlert className="w-10 h-10 mx-auto text-slate-600 mb-2" />
            <p className="text-sm font-semibold text-slate-300">No audit events match this filter</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Event</th>
                  <th className="py-3 px-4 font-semibold">Tenant Context</th>
                  <th className="py-3 px-4 font-semibold">Actor</th>
                  <th className="py-3 px-4 font-semibold">IP Address</th>
                  <th className="py-3 px-4 font-semibold text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {logs.map((log) => {
                  const isExpanded = expandedLogId === log.id;

                  return (
                    <React.Fragment key={log.id}>
                      <tr className="hover:bg-slate-800/30 transition">
                        <td className="py-3 px-4 text-slate-400 text-[11px] whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 text-[11px]">
                            {log.event}
                          </span>
                        </td>

                        <td className="py-3 px-4 font-sans">
                          {log.company?.name ? (
                            <div>
                              <span className="font-semibold text-slate-200">
                                {log.company.name}
                              </span>
                              <div className="font-mono text-slate-400 text-[10px]">
                                {log.company.companyCode}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500 font-mono text-[11px]">
                              — Platform / Global —
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-slate-300 text-[11px]">
                          {log.user?.email || 'SYSTEM'}
                        </td>

                        <td className="py-3 px-4 text-slate-400 text-[11px]">
                          {auditIpLabel(log.ipAddress)}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => toggleExpand(log.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 font-sans"
                          >
                            <span>Payload</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-950/80">
                          <td colSpan={6} className="py-3 px-6">
                            <pre className="text-[11px] text-slate-300 bg-slate-950 p-3 rounded-lg border border-slate-800 overflow-x-auto whitespace-pre-wrap">
                              {JSON.stringify(log.details, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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

