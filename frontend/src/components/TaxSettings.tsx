import React, { useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { TaxService } from '../services/tax.service';
import { CompanyTaxConfig, UpdateTaxConfigInput } from '../types/tax';
import { ApiResponse } from '../types';
import { INDIAN_STATES } from '../utils/indian-states';
import { GstReviewNotice } from './GstReviewNotice';

const textFields = [
  ['state', 'State', 100], ['gstin', 'GSTIN', 20], ['trn', 'TRN', 20],
  ['taxRegistrationType', 'Registration type', 50], ['defaultTaxCategory', 'Default tax category code', 50],
] as const;
const inputClass = 'w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500';

function editable(config: CompanyTaxConfig, country: string): UpdateTaxConfigInput {
  return {
    taxRegime: config.taxRegime, state: config.state ?? null, gstin: config.gstin ?? null,
    trn: config.trn ?? null, taxRegistrationType: config.taxRegistrationType ?? null,
    taxRegistrationStatus: config.taxRegistrationStatus as UpdateTaxConfigInput['taxRegistrationStatus'],
    taxInclusivePricing: config.taxInclusivePricing, defaultTaxCategory: config.defaultTaxCategory ?? null,
    isRegistered: country === 'INDIA' ? Boolean(config.isRegistered && config.gstin) : config.isRegistered,
  };
}

function confirmed(response: ApiResponse<CompanyTaxConfig>, companyId: string, country: string) {
  const data = response.data;
  if (response.success !== true || !data || data.companyId !== companyId ||
      typeof data.id !== 'string' || !['GST', 'VAT', 'NONE'].includes(data.taxRegime) ||
      !['ACTIVE', 'INACTIVE', 'PENDING'].includes(data.taxRegistrationStatus) ||
      typeof data.isRegistered !== 'boolean' || typeof data.taxInclusivePricing !== 'boolean' ||
      textFields.some(([key, , max]) => data[key] != null &&
        (typeof data[key] !== 'string' || data[key]!.length > max))) {
    throw new Error('The server did not return a valid tax configuration for this company.');
  }
  return editable(data, country);
}

function errorMessage(error: unknown): string {
  const apiError = error as { response?: { data?: { error?: { message?: string } } } };
  return apiError.response?.data?.error?.message ||
    (error instanceof Error ? error.message : 'Tax settings request failed.');
}

// Remount on company/user/permission changes so stale requests cannot populate another scope.
export const TaxSettings: React.FC = () => {
  const { user, company } = useAuth();
  const allowed = user?.role === 'SUPER_ADMIN' || user?.permissions?.includes('settings.manage');
  if (!company || !user) return <p role="alert">Sign in to manage tax settings.</p>;
  if (!allowed) return <p role="alert" className="text-sm text-amber-400">Tax settings require settings.manage permission.</p>;
  return <TaxSettingsForm key={`${company.id}:${user.id}:${user.role}:${user.permissions.join(',')}`} companyId={company.id} country={company.country} />;
};

const TaxSettingsForm: React.FC<{ companyId: string; country: string }> = ({ companyId, country }) => {
  const isIndia = country === 'INDIA';
  const { showToast } = useToast();
  const { refreshProfile } = useAuth();
  const [draft, setDraft] = useState<UpdateTaxConfigInput | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    setLoading(true); setDraft(null); setError(''); setSuccess('');
    void TaxService.getTaxConfig(controller.signal).then(response => {
      if (!controller.signal.aborted) setDraft(confirmed(response, companyId, country));
    }).catch(reason => {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => { mounted.current = false; controller.abort(); };
  }, [companyId, country, attempt]);

  function change(values: UpdateTaxConfigInput) {
    setDraft(current => current ? { ...current, ...values } : current);
    setError(''); setSuccess('');
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft || loading || inFlight.current) return;
    const payload: UpdateTaxConfigInput = { ...draft };
    for (const [key, label, max] of textFields) {
      const value = draft[key]?.trim() || null;
      if (value && value.length > max) { setError(`${label} must be at most ${max} characters.`); return; }
      payload[key] = value;
    }
    if (!['GST', 'VAT', 'NONE'].includes(payload.taxRegime || '') ||
        !['ACTIVE', 'INACTIVE', 'PENDING'].includes(payload.taxRegistrationStatus || '')) {
      setError('Select a valid tax regime and registration status.'); return;
    }
    if (isIndia && draft.isRegistered && !payload.gstin?.trim()) {
      setError('Enter a valid business GSTIN before enabling GST billing.');
      return;
    }
    if (isIndia) payload.taxRegime = 'GST';
    inFlight.current = true; setSaving(true); setError(''); setSuccess('');
    try {
      const response = await TaxService.updateTaxConfig(payload);
      const saved = confirmed(response, companyId, country);
      if (!mounted.current) return;
      setDraft(saved);
      setSuccess('Tax settings saved.');
      showToast('Tax settings saved.', 'success');
      // Refresh company.state/GSTIN in the signed-in profile. Invoice quick-add
      // uses this state as the default place of supply for local customers.
      await refreshProfile();
    } catch (reason) {
      if (mounted.current) setError(`${errorMessage(reason)} Save was not confirmed; reload tax settings before retrying if the outcome is uncertain.`);
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return <form onSubmit={save} className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4">
    <h3 className="text-sm font-bold text-white">Tax Settings</h3>
    <p className="text-xs text-slate-400">{isIndia ? 'Manage your shop state and GST registration here; you can add a GSTIN after onboarding.' : 'Manage UAE VAT settings.'}</p>
    {loading && <p role="status" className="text-sm text-slate-400">Loading tax configuration...</p>}
    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    {success && <p role="status" className="text-sm text-emerald-400">{success}</p>}
    {!loading && <button type="button" disabled={saving} onClick={() => setAttempt(value => value + 1)} className="text-xs text-blue-400 disabled:opacity-50">Reload tax settings</button>}
    {draft && <>
      {isIndia && <GstReviewNotice companyId={companyId} reloadKey={`${attempt}:${success}`} />}
      <fieldset disabled={saving || loading} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs disabled:opacity-60">
        <div className="space-y-1 text-slate-400">Country tax system
          <p className={`${inputClass} py-2`}>{isIndia ? 'India — GST' : 'UAE — VAT'}</p>
        </div>
        <label className="space-y-1 text-slate-400">Registration status
          <select className={inputClass} value={draft.taxRegistrationStatus} onChange={e => change({ taxRegistrationStatus: e.target.value as UpdateTaxConfigInput['taxRegistrationStatus'] })}>
            <option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="PENDING">Pending</option>
          </select>
        </label>
        {isIndia ? (
          <>
            <label className="space-y-1 text-slate-400">Business state / Union Territory
              <select className={inputClass} required value={draft.state || ''}
                onChange={e => change({ state: e.target.value })}>
                <option value="">Select state</option>
                {INDIAN_STATES.map(state => <option key={state} value={state}>{state}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-slate-400">Business GSTIN {draft.isRegistered ? '*' : '(optional until registered)'}
              <input className={inputClass} maxLength={15} value={draft.gstin || ''}
                onChange={e => change({ gstin: e.target.value.toUpperCase() })} placeholder="32ABCDE1234F1Z5" />
            </label>
            <label className="flex items-center gap-2 text-slate-200">
              <input type="checkbox" checked={Boolean(draft.isRegistered)}
                onChange={e => change({ isRegistered: e.target.checked,
                  taxRegistrationStatus: e.target.checked ? 'ACTIVE' : 'INACTIVE' })} />
              GST registered — enable GST billing only after obtaining your GSTIN
            </label>
            {!draft.isRegistered && <p className="sm:col-span-2 text-xs text-amber-300">
              GST collection is disabled. New bills are commercial invoices without GST. Once your GSTIN is issued,
              enter it above and enable GST registration here.
            </p>}
            <p className="sm:col-span-2 text-xs text-slate-400">
              Registration thresholds vary by activities, state and statutory exceptions. Turnover recorded in this ERP may
              not include other branches, entities with the same PAN, or sales entered elsewhere.
            </p>
          </>
        ) : (
          <label className="space-y-1 text-slate-400">UAE TRN
            <input className={inputClass} value={draft.trn ?? ''} maxLength={20}
              onChange={e => change({ trn: e.target.value })} />
          </label>
        )}
        {textFields.filter(([key]) => !['state','gstin','trn','taxRegistrationType','defaultTaxCategory'].includes(key)).map(([key,label,max]) =>
          <label key={key} className="space-y-1 text-slate-400">{label}
            <input className={inputClass} value={draft[key] ?? ''} maxLength={max} onChange={e => change({ [key]: e.target.value })} />
          </label>
        )}
        {!isIndia && <label className="flex items-center gap-2 text-slate-200"><input type="checkbox" checked={Boolean(draft.isRegistered)} onChange={e => change({ isRegistered: e.target.checked })} />Registered for VAT</label>}
        <label className="flex items-center gap-2 text-slate-200"><input type="checkbox" checked={draft.taxInclusivePricing} onChange={e => change({ taxInclusivePricing: e.target.checked })} />Tax-inclusive pricing</label>
      </fieldset>
      <div className="flex justify-end"><button type="submit" disabled={saving || loading} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50">
        <Save className="w-4 h-4" />{saving ? 'Saving...' : 'Save Tax Settings'}
      </button></div>
    </>}
  </form>;
};
