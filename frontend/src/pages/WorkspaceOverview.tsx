import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Building2,
  ShieldCheck,
  Copy,
  Check,
  User,
  Globe,
  Coins,
  Lock,
} from 'lucide-react';

export const WorkspaceOverview: React.FC = () => {
  const { user, company } = useAuth();
  const [copied, setCopied] = useState(false);

  const copyCompanyId = () => {
    if (company?.companyCode) {
      navigator.clipboard.writeText(company.companyCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-blue-900/40 via-slate-900 to-indigo-900/40 border border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-xs font-semibold uppercase tracking-wider text-blue-400 mb-1">
              <ShieldCheck className="w-4 h-4" />
              <span>Phase 2: Authentication &amp; Multi-Tenant Security</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">
              Welcome, {user?.fullName}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              You are signed in as{' '}
              <span className="text-blue-300 font-semibold">{user?.role}</span> for{' '}
              <span className="text-white font-medium">{company?.name}</span>.
            </p>
          </div>

          {/* Company ID Card */}
          <div className="bg-slate-900/90 border border-blue-500/30 rounded-xl p-4 flex flex-col items-start min-w-[240px]">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Permanent Company ID
            </span>
            <div className="flex items-center justify-between w-full mt-1">
              <span className="font-mono text-xl font-bold text-white tracking-wider">
                {company?.companyCode}
              </span>
              <button
                type="button"
                onClick={copyCompanyId}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                title="Copy Company ID"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
            <span className="text-[10px] text-emerald-400 mt-1 flex items-center space-x-1">
              <span>●</span>
              <span>Tenant Logical Isolation Active</span>
            </span>
          </div>
        </div>
      </div>

      {/* Tenant Metadata Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Organization Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center space-x-3 text-blue-400">
            <Building2 className="w-5 h-5" />
            <h3 className="font-semibold text-white text-sm">Tenant Information</h3>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Legal Entity</span>
              <span className="font-medium text-white">{company?.name}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Region</span>
              <span className="font-medium text-white flex items-center space-x-1">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>{company?.country}</span>
              </span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Base Currency</span>
              <span className="font-mono font-medium text-white flex items-center space-x-1">
                <Coins className="w-3.5 h-3.5 text-slate-400" />
                <span>{company?.currency}</span>
              </span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-400">Tenant Status</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-semibold uppercase text-[10px]">
                {company?.status || 'ACTIVE'}
              </span>
            </div>
          </div>
        </div>

        {/* User Account Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center space-x-3 text-indigo-400">
            <User className="w-5 h-5" />
            <h3 className="font-semibold text-white text-sm">User Identity</h3>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Full Name</span>
              <span className="font-medium text-white">{user?.fullName}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Email Address</span>
              <span className="font-medium text-white truncate max-w-[150px]">{user?.email}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Assigned Role</span>
              <span className="font-semibold text-indigo-400">{user?.role}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-400">Account Status</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-semibold uppercase text-[10px]">
                {user?.status || 'ACTIVE'}
              </span>
            </div>
          </div>
        </div>

        {/* Security Parameters Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center space-x-3 text-emerald-400">
            <Lock className="w-5 h-5" />
            <h3 className="font-semibold text-white text-sm">Security Controls</h3>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Password Hashing</span>
              <span className="font-mono text-emerald-400">Argon2id (OWASP)</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Session Security</span>
              <span className="font-medium text-white">Rotated JWTs (15m/7d)</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800">
              <span className="text-slate-400">Multi-Tenancy Mode</span>
              <span className="font-medium text-white">Row-Level Logical Isolation</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-400">Sequences</span>
              <span className="font-medium text-white">PostgreSQL Atomic</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
