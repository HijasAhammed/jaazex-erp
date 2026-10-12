import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  Search,
  Filter,
  UserPlus,
  Shield,
} from 'lucide-react';

interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INVITED' | 'INACTIVE';
  joinedDate: string;
  isCurrentUser?: boolean;
}

export const UsersPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const members: TeamMember[] = [
    {
      id: user?.id || 'usr-current',
      fullName: user?.fullName || 'Current Administrator',
      email: user?.email || 'admin@jaazex.com',
      role: user?.role || 'COMPANY_ADMIN',
      status: 'ACTIVE',
      joinedDate: '2026-10-06',
      isCurrentUser: true,
    },
    {
      id: 'usr-2',
      fullName: 'Vikram Sethi',
      email: 'vikram.sethi@jaazexcorp.com',
      role: 'ACCOUNTANT',
      status: 'ACTIVE',
      joinedDate: '2026-10-06',
    },
    {
      id: 'usr-3',
      fullName: 'Fatima Al-Nuaimi',
      email: 'fatima.n@jaazexcorp.com',
      role: 'SALES_MANAGER',
      status: 'ACTIVE',
      joinedDate: '2026-10-06',
    },
    {
      id: 'usr-4',
      fullName: 'Rahul Sharma',
      email: 'rahul.s@jaazexcorp.com',
      role: 'INVENTORY_MANAGER',
      status: 'INVITED',
      joinedDate: '2026-10-06',
    },
  ];

  const filteredMembers = members.filter((m: TeamMember) => {
    const matchesSearch =
      m.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === 'all' || m.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        title="Team Members &amp; Access Control"
        description="Manage company user logins, assigned RBAC roles, and invitation states"
        actions={
          <button
            onClick={() => showToast('Team invitation modal ready for Phase 4', 'info')}
            className="flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>Invite Team Member</span>
          </button>
        }
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Tenant Team Seats</p>
          <p className="text-2xl font-bold text-white mt-1">4 of 10 Seats Active</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Active Logins</p>
          <p className="text-2xl font-bold text-emerald-400 mt-1">3 Users</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-400 font-medium">Pending Activations</p>
          <p className="text-2xl font-bold text-amber-400 mt-1">1 Invitation</p>
        </div>
      </div>

      {/* Filters and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search team member by name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
          <div className="flex items-center space-x-1.5 text-xs text-slate-400">
            <Filter className="w-3.5 h-3.5" />
            <span>Role:</span>
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Roles</option>
            <option value="COMPANY_ADMIN">Company Administrator</option>
            <option value="ACCOUNTANT">Accountant</option>
            <option value="SALES_MANAGER">Sales Manager</option>
            <option value="INVENTORY_MANAGER">Inventory Manager</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {filteredMembers.length === 0 ? (
        <EmptyState
          title="No team members match criteria"
          description="Adjust your search filters or invite new team members."
          actionText="Clear Filter"
          onAction={() => {
            setSearchTerm('');
            setRoleFilter('all');
          }}
        />
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-slate-400 border-b border-slate-800 text-[11px] uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Account Status</th>
                  <th className="py-3 px-4">Onboarded</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredMembers.map((m: TeamMember) => (
                  <tr key={m.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {m.fullName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-white">{m.fullName}</span>
                            {m.isCurrentUser && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                You
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">{m.email}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-blue-500/10 text-blue-300 border border-blue-500/20 w-fit text-[11px] font-semibold">
                        <Shield className="w-3 h-3 text-blue-400" />
                        <span>{m.role}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <StatusBadge status={m.status === 'INVITED' ? 'PENDING' : m.status} />
                    </td>

                    <td className="py-3.5 px-4 text-slate-400">
                      {m.joinedDate}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      {m.isCurrentUser ? (
                        <span className="text-[11px] text-slate-500 italic">Signed In</span>
                      ) : (
                        <button
                          onClick={() => showToast(`Managing permissions for ${m.fullName}`, 'info')}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition text-xs font-medium"
                        >
                          Manage
                        </button>
                      )}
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

