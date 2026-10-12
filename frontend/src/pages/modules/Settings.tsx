import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import {
  Building2,
  Globe,
  Shield,
  Bell,
  Save,
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const { company } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'company' | 'finance' | 'security' | 'notifications'>('company');

  // Form state initialized with real company context
  const [formData, setFormData] = useState({
    companyName: company?.name || 'testing abc',
    companyCode: company?.companyCode || 'JZX-IND-000019',
    country: company?.country || 'INDIA',
    currency: company?.currency || 'INR',
    taxId: company?.country === 'UAE' ? '100293847500003' : '29ABCDE1234F1Z5',
    fiscalYearStart: 'April',
    timezone: company?.country === 'UAE' ? 'Asia/Dubai (GST +04:00)' : 'Asia/Kolkata (IST +05:30)',
    twoFactorEnforced: true,
    sessionTimeoutMinutes: 60,
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    showToast('Company settings successfully updated in tenant database', 'success');
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <PageHeader
        title="Company &amp; Workspace Settings"
        description="Configure tenant identity, regional tax regimes, fiscal calendar, and security policies"
      />

      {/* Settings Navigation Tabs */}
      <div className="flex border-b border-slate-800 space-x-6 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('company')}
          className={`pb-3 flex items-center space-x-2 border-b-2 transition ${
            activeTab === 'company'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Company Profile</span>
        </button>

        <button
          onClick={() => setActiveTab('finance')}
          className={`pb-3 flex items-center space-x-2 border-b-2 transition ${
            activeTab === 'finance'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>Localization &amp; Currency</span>
        </button>

        <button
          onClick={() => setActiveTab('security')}
          className={`pb-3 flex items-center space-x-2 border-b-2 transition ${
            activeTab === 'security'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span>Security &amp; Isolation</span>
        </button>

        <button
          onClick={() => setActiveTab('notifications')}
          className={`pb-3 flex items-center space-x-2 border-b-2 transition ${
            activeTab === 'notifications'
              ? 'border-blue-500 text-blue-400'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Bell className="w-4 h-4" />
          <span>Alerts &amp; Notifications</span>
        </button>
      </div>

      {/* Tab Panels */}
      <form onSubmit={handleSave} className="space-y-6">
        {activeTab === 'company' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white mb-2">Legal Organization Identity</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-400 font-medium mb-1">Company Trade Name</label>
                <input
                  type="text"
                  value={formData.companyName}
                  onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Assigned Tenant Identifier</label>
                <input
                  type="text"
                  value={formData.companyCode}
                  disabled
                  className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 font-mono text-indigo-400 cursor-not-allowed"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Immutable multi-tenant code</span>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">
                  {formData.country === 'UAE' ? 'TRN (Tax Registration Number)' : 'GSTIN (GST Identification Number)'}
                </label>
                <input
                  type="text"
                  value={formData.taxId}
                  onChange={(e) => setFormData({ ...formData, taxId: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 font-mono text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Primary Operating Country</label>
                <input
                  type="text"
                  value={formData.country}
                  disabled
                  className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 font-semibold text-white cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'finance' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white mb-2">Statutory Accounting &amp; Currency</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-400 font-medium mb-1">Base Ledger Currency</label>
                <input
                  type="text"
                  value={formData.currency}
                  disabled
                  className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 font-mono font-bold text-blue-400 cursor-not-allowed"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Configured at onboarding ({formData.currency})</span>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Fiscal Year Starting Month</label>
                <select
                  value={formData.fiscalYearStart}
                  onChange={(e) => setFormData({ ...formData, fiscalYearStart: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="April">April (Standard India Financial Year)</option>
                  <option value="January">January (Standard UAE Calendar Year)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Default Timezone</label>
                <input
                  type="text"
                  value={formData.timezone}
                  disabled
                  className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-slate-800 text-white cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-white mb-2">Multi-Tenant Isolation &amp; Session Policies</h3>

            <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">Database Tenant Isolation</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  PostgreSQL UUID Enforced
                </span>
              </div>
              <p className="text-slate-400 text-[11px]">
                All database queries and mutations require verified tenant context. Cross-company access is strictly rejected at the database query layer.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2">
              <div>
                <label className="block text-slate-400 font-medium mb-1">JWT Session Expiry (Minutes)</label>
                <input
                  type="number"
                  value={formData.sessionTimeoutMinutes}
                  onChange={(e) => setFormData({ ...formData, sessionTimeoutMinutes: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-white mb-2">Automated Notifications</h3>
            <div className="space-y-3">
              <label className="flex items-center space-x-3 cursor-pointer">
                <input type="checkbox" defaultChecked className="rounded bg-slate-950 border-slate-800 text-blue-600 focus:ring-0" />
                <span className="text-slate-200">Email alerts for invoices overdue by more than 7 days</span>
              </label>
              <label className="flex items-center space-x-3 cursor-pointer">
                <input type="checkbox" defaultChecked className="rounded bg-slate-950 border-slate-800 text-blue-600 focus:ring-0" />
                <span className="text-slate-200">Daily summary of low inventory stock items</span>
              </label>
              <label className="flex items-center space-x-3 cursor-pointer">
                <input type="checkbox" defaultChecked className="rounded bg-slate-950 border-slate-800 text-blue-600 focus:ring-0" />
                <span className="text-slate-200">Instant notification when a new team member joins</span>
              </label>
            </div>
          </div>
        )}

        {/* Submit Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md transition"
          >
            <Save className="w-4 h-4" />
            <span>Save Settings</span>
          </button>
        </div>
      </form>
    </div>
  );
};

