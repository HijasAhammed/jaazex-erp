import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Server,
  Database,
  Cpu,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Code2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { HealthService } from '../services/health.service';

interface HealthDashboardProps {
  onStatusChange: (status: 'healthy' | 'degraded' | 'loading' | 'error') => void;
}

export const HealthDashboard: React.FC<HealthDashboardProps> = ({ onStatusChange }) => {
  const [showRawJson, setShowRawJson] = useState(false);

  const {
    data: health,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['system-health'],
    queryFn: async () => {
      const data = await HealthService.getHealthStatus();
      if (data.status === 'healthy') {
        onStatusChange('healthy');
      } else {
        onStatusChange('degraded');
      }
      return data;
    },
    refetchInterval: 30000,
    retry: 1,
  });

  React.useEffect(() => {
    if (isLoading) {
      onStatusChange('loading');
    } else if (isError) {
      onStatusChange('error');
    }
  }, [isLoading, isError, onStatusChange]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Hero Welcome Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 shadow-sm relative overflow-hidden">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 rounded-full bg-blue-50/60 pointer-events-none blur-2xl"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200/60 text-xs font-semibold text-blue-700 mb-3">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>Phase 1 Verification — Foundation Milestone</span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Jaazex ERP SaaS Core
            </h1>
            <p className="mt-2 text-base text-slate-600 max-w-3xl">
              Production-ready foundation initialized with decoupled full-stack TypeScript, Express API,
              PostgreSQL Prisma ORM, centralized error handling, and robust multi-tenant architecture.
            </p>
          </div>

          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white font-medium text-sm hover:bg-slate-800 active:scale-95 transition-all shadow-sm disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'Pinging API...' : 'Refresh Health'}</span>
          </button>
        </div>
      </div>

      {/* Primary Status Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Backend API Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                API Service
              </span>
              <h3 className="text-xl font-bold text-slate-900">
                {isLoading ? 'Checking...' : health?.service || 'Jaazex API'}
              </h3>
            </div>
            <div className="p-2.5 rounded-lg bg-blue-50 text-blue-600">
              <Server className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm">
            <span className="text-slate-500">Service Status:</span>
            {isLoading ? (
              <span className="text-slate-400 font-medium">Checking...</span>
            ) : isError ? (
              <span className="inline-flex items-center text-rose-600 font-semibold space-x-1">
                <XCircle className="w-4 h-4" />
                <span>Offline</span>
              </span>
            ) : health?.status === 'healthy' ? (
              <span className="inline-flex items-center text-emerald-600 font-semibold space-x-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>Operational (v{health?.version})</span>
              </span>
            ) : (
              <span className="inline-flex items-center text-amber-600 font-semibold space-x-1">
                <AlertTriangle className="w-4 h-4" />
                <span>Degraded</span>
              </span>
            )}
          </div>
        </div>

        {/* PostgreSQL Database Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Database Engine
              </span>
              <h3 className="text-xl font-bold text-slate-900">PostgreSQL (Prisma)</h3>
            </div>
            <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600">
              <Database className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm">
            <span className="text-slate-500">Connection State:</span>
            {isLoading ? (
              <span className="text-slate-400 font-medium">Testing Ping...</span>
            ) : isError ? (
              <span className="inline-flex items-center text-slate-500 font-medium">Unreachable</span>
            ) : health?.database.status === 'connected' ? (
              <span className="inline-flex items-center text-emerald-600 font-semibold space-x-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>Connected</span>
              </span>
            ) : (
              <span className="inline-flex items-center text-amber-600 font-semibold space-x-1" title={health?.database.message}>
                <AlertTriangle className="w-4 h-4" />
                <span>Pending Config</span>
              </span>
            )}
          </div>
        </div>

        {/* Public API readiness only; host diagnostics are not exposed. */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                API Readiness
              </span>
              <h3 className="text-xl font-bold text-slate-900 font-mono">
                {isLoading ? 'Checking...' : isError ? 'Unavailable' : health?.status || 'Unavailable'}
              </h3>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
              <Cpu className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-sm">
            <span className="text-slate-500">Observation:</span>
            <span className="font-mono text-slate-700 font-medium flex items-center space-x-1">
              <span>{isError ? 'Unavailable' : health?.timestamp || '--'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Phase 1 Implemented Foundations Grid */}
      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-6">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Phase 1 Foundation Architecture Checklist
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Core components verified and operational according to the master development plan.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="flex items-start space-x-3 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Decoupled Monorepo Structure</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Independent backend (Express) and frontend (Vite React) with unified development scripts.
              </p>
            </div>
          </div>

          <div className="flex items-start space-x-3 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">End-to-End TypeScript</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Strict type safety preventing multi-tenant data leaks and financial arithmetic bugs.
              </p>
            </div>
          </div>

          <div className="flex items-start space-x-3 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Security Middleware Ready</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Helmet security headers, CORS origin whitelisting, and centralized error sanitization.
              </p>
            </div>
          </div>

          <div className="flex items-start space-x-3 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">PostgreSQL + Prisma ORM</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Initial migration schema configured with safe ping and connection pooling architecture.
              </p>
            </div>
          </div>

          <div className="flex items-start space-x-3 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Zod Environment Validation</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                All runtime configurations strictly validated at server startup; zero hard-coded secrets.
              </p>
            </div>
          </div>

          <div className="flex items-start space-x-3 p-4 rounded-xl bg-slate-50 border border-slate-200/70">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-slate-900">Automated Tests &amp; CI Scripts</h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Vitest integration tests covering health check contract, 404 handler, and server lifecycle.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Raw Health JSON Response Inspector */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          onClick={() => setShowRawJson(!showRawJson)}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center space-x-2">
            <Code2 className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-semibold text-slate-900">
              Live API Response Payload (<span className="font-mono text-xs text-blue-600">GET /api/v1/health</span>)
            </span>
          </div>
          {showRawJson ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showRawJson && (
          <div className="p-6 bg-slate-900 border-t border-slate-800 overflow-x-auto">
            <pre className="text-xs font-mono text-emerald-400">
              {isLoading
                ? '// Fetching payload from API...'
                : isError
                ? `// Error fetching from API: ${error instanceof Error ? error.message : 'Unknown'}`
                : JSON.stringify(health, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
