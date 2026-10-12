import React, { useEffect, useState } from 'react';
import { SuperAdminService } from '../../services/super-admin.service';
import { MasterModule } from '../../types/super-admin';
import { Boxes, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export const SuperAdminModules: React.FC = () => {
  const [modules, setModules] = useState<MasterModule[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  const loadModules = async () => {
    try {
      setLoading(true);
      const data = await SuperAdminService.listModules();
      setModules(data);
    } catch (err: any) {
      showToast(err?.response?.data?.message || 'Failed to load modules', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadModules();
  }, []);

  // Group modules by category
  const categories = Array.from(new Set(modules.map((m) => m.category)));

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2">
            <Boxes className="w-6 h-6 text-indigo-400" />
            <span>Platform ERP Modules Catalog</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Master catalog of all 16 Jaazex ERP modular capabilities governable via subscription tiers and overrides.
          </p>
        </div>

        <button
          onClick={loadModules}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 hover:bg-slate-800 text-xs text-slate-300 font-medium transition self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && modules.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-2" />
          <p className="text-xs">Loading modules catalog...</p>
        </div>
      ) : (
        <div className="space-y-8">
          {categories.map((category) => {
            const categoryModules = modules.filter((m) => m.category === category);
            return (
              <div key={category} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded border border-amber-500/20">
                    {category}
                  </span>
                  <span className="text-xs text-slate-500 font-mono">
                    ({categoryModules.length} modules)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {categoryModules.map((mod) => (
                    <div
                      key={mod.id}
                      className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 shadow-lg flex flex-col justify-between space-y-3 hover:border-slate-700 transition"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-mono text-[11px] font-bold text-indigo-400">
                            {mod.code}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-white">{mod.name}</h3>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                          {mod.description}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-800 text-[10px] font-mono text-slate-500 flex items-center justify-between">
                        <span>Identifier: {mod.id.slice(0, 8)}...</span>
                        <span>Multi-Tenant Governed</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

