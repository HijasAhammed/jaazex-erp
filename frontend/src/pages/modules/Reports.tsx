import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { demoReports, DemoReport } from '../../data/demoData';
import {
  Search,
  Filter,
  Calendar,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

export const Reports: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const categories = Array.from(new Set(demoReports.map((r: DemoReport) => r.category)));

  const filteredReports = demoReports.filter((r: DemoReport) => {
    const matchesSearch =
      r.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'all' || r.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const handleGenerate = (reportTitle: string) => {
    showToast(`Generating ${reportTitle} with real-time audit ledger data...`, 'success');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Financial &amp; Statutory Reports"
        description="Statutory tax filings (GST/VAT), P&amp;L statements, balance sheets, and operational audits"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={() => showToast('Batch report generation scheduled', 'info')}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Schedule Run</span>
            </button>
            <button
              onClick={() => showToast('Opening compliance report builder for Phase 4', 'info')}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Sparkles className="w-4 h-4" />
              <span>Custom Query</span>
            </button>
          </div>
        }
      />

      {/* Statutory Banner */}
      <div className="p-4 rounded-xl bg-gradient-to-r from-blue-900/40 via-indigo-900/30 to-slate-900 border border-blue-800/40 flex items-center justify-between">
        <div>
          <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">
            Statutory Engine Active:
          </span>
          <p className="text-sm font-semibold text-white mt-0.5">
            {company?.country === 'UAE'
              ? 'Federal Tax Authority (FTA) UAE VAT 201 Return Ready'
              : 'Goods & Services Tax Network (GSTN) GSTR-1 & GSTR-3B Ready'}
          </p>
        </div>
        <span className="px-3 py-1 rounded-lg text-xs font-mono font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
          {company?.currency || 'INR'} Ledger
        </span>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search report titles or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Classification:</span>
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Classifications</option>
            {categories.map((cat: string) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Reports Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredReports.map((report: DemoReport) => (
          <div
            key={report.id}
            className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-slate-700 transition flex flex-col justify-between group"
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  {report.category}
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  {report.frequency}
                </span>
              </div>

              <h3 className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors">
                {report.title}
              </h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {report.description}
              </p>
            </div>

            <div className="mt-5 pt-3.5 border-t border-slate-800/80 flex items-center justify-between">
              <span className="text-[10px] text-slate-500">
                Last run: {report.lastGenerated}
              </span>
              <button
                onClick={() => handleGenerate(report.title)}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-blue-600 text-slate-200 hover:text-white text-xs font-medium transition shadow-xs"
              >
                <span>Run</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

