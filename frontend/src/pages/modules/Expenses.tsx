import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../data/demoData';
import {
  Search,
  Filter,
  Plus,
  Download,
} from 'lucide-react';

interface ExpenseRecord {
  id: string;
  refNumber: string;
  category: string;
  description: string;
  expenseDate: string;
  amount: number;
  paymentMethod: string;
  status: 'PAID' | 'PENDING' | 'OVERDUE';
}

const demoExpenses: ExpenseRecord[] = [
  {
    id: 'exp-1',
    refNumber: 'EXP-2026-012',
    category: 'Cloud Infrastructure & SaaS',
    description: 'AWS Cloud Hosting & Database Instances',
    expenseDate: '2026-10-02',
    amount: 85000,
    paymentMethod: 'Corporate Credit Card',
    status: 'PAID',
  },
  {
    id: 'exp-2',
    refNumber: 'EXP-2026-013',
    category: 'Logistics & Freight',
    description: 'Cross-border container handling & clearance',
    expenseDate: '2026-10-03',
    amount: 145000,
    paymentMethod: 'Bank Wire',
    status: 'PAID',
  },
  {
    id: 'exp-3',
    refNumber: 'EXP-2026-014',
    category: 'Facility & Office Lease',
    description: 'Commercial facility monthly rental',
    expenseDate: '2026-10-05',
    amount: 220000,
    paymentMethod: 'Bank Transfer',
    status: 'PENDING',
  },
  {
    id: 'exp-4',
    refNumber: 'EXP-2026-015',
    category: 'Compliance & Legal',
    description: 'Quarterly statutory audit & tax consultation',
    expenseDate: '2026-10-06',
    amount: 95000,
    paymentMethod: 'Cheque',
    status: 'PAID',
  },
];

export const Expenses: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();
  const currency = company?.currency || 'INR';

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const categories = Array.from(new Set(demoExpenses.map((e) => e.category)));

  const filteredExpenses = demoExpenses.filter((e: ExpenseRecord) => {
    const matchesSearch =
      e.refNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'all' || e.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const totalBurn = demoExpenses.reduce((acc: number, e: ExpenseRecord) => acc + e.amount, 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Operating Expenses &amp; Petty Cash"
        description="Track operational disbursements, recurring software subscriptions, and compliance fees"
        actions={
          <div className="flex items-center space-x-2">
            <button
              onClick={() => showToast('Exporting expense ledger...', 'info')}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              onClick={() => showToast('Expense voucher form ready for Phase 4', 'info')}
              className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>Log Expense</span>
            </button>
          </div>
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Monthly Operating Outflow</p>
          <p className="text-2xl font-bold text-white mt-1">
            {formatCurrency(totalBurn, currency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Pending Vouchers</p>
          <p className="text-2xl font-bold text-amber-400 mt-1">
            {demoExpenses.filter((e: ExpenseRecord) => e.status === 'PENDING').length} Vouchers
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Approved &amp; Cleared</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">
            {demoExpenses.filter((e: ExpenseRecord) => e.status === 'PAID').length} Vouchers
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search expense ref or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Category:</span>
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Categories</option>
            {categories.map((c: string) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      {filteredExpenses.length === 0 ? (
        <EmptyState
          title="No expense vouchers found"
          description="Adjust your search filters or record an expense voucher."
          actionText="Clear Filter"
          onAction={() => {
            setSearchTerm('');
            setCategoryFilter('all');
          }}
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">Ref #</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Payment Method</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredExpenses.map((e: ExpenseRecord) => (
                  <tr key={e.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-white">
                      {e.refNumber}
                    </td>

                    <td className="py-3.5 px-4 text-slate-200">
                      <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700/80 text-[11px]">
                        {e.category}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-slate-300 truncate max-w-[200px]">
                      {e.description}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {e.expenseDate}
                    </td>

                    <td className="py-3.5 px-4 text-slate-300">
                      {e.paymentMethod}
                    </td>

                    <td className="py-3.5 px-4 font-semibold text-rose-400">
                      {formatCurrency(e.amount, currency)}
                    </td>

                    <td className="py-3.5 px-4">
                      <StatusBadge status={e.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

