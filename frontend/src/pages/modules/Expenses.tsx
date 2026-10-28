import React, { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { ExpenseService } from '../../services/expense.service';
import { apiClient } from '../../services/api';
import { ApiResponse } from '../../types';
import { Expense, ExpenseCategory, ExpenseDetail, ExpenseFilters, ExpenseInput } from '../../types/expenses';
import { formatFinancialCurrency } from '../../utils/financial-format';

const inputClass = 'w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500';
const buttonClass = 'px-3 py-2 rounded-lg bg-slate-800 text-slate-200 text-xs disabled:opacity-50';
const blank = (): ExpenseInput => ({ categoryId: '', supplierId: null, amount: '', expenseDate: '', description: '', reference: null });
type SupplierOption = { id: string; companyId: string; name: string; supplierCode: string };
function errorText(error: unknown) {
  return (error as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ||
    (error instanceof Error ? error.message : 'Expense request failed.');
}
function validDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const Expenses: React.FC = () => {
  const { user, company } = useAuth();
  if (!user || !company) return <p role="alert">Sign in to view expenses.</p>;
  if (user.role !== 'SUPER_ADMIN' && !user.permissions.includes('expenses.read')) {
    return (
      <section role="alert" className="max-w-2xl bg-slate-900 rounded-xl border border-amber-700/50 p-6 space-y-3">
        <h2 className="text-lg font-semibold text-white">Expenses access is not enabled for this account</h2>
        <p className="text-sm text-slate-300">
          This account does not currently have the <code>expenses.read</code> permission.
          The Expenses page cannot override company security permissions.
        </p>
        <p className="text-xs text-slate-400">
          A platform operator must review the Company Admin role mapping or grant access through an authorized
          tenant-scoped permission process. Your existing expense records have not been changed.
        </p>
      </section>
    );
  }
  return <CompanyExpenses key={`${company.id}:${user.id}:${user.role}:${user.permissions.join(',')}`} />;
};

const CompanyExpenses: React.FC = () => {
  const { user, company } = useAuth();
  const { showToast } = useToast();
  const companyId = company!.id, currency = company!.currency;
  const has = (permission: string) => user!.role === 'SUPER_ADMIN' || user!.permissions.includes(permission);
  const [rows, setRows] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [filters, setFilters] = useState<ExpenseFilters>({ page: 1 });
  const [search, setSearch] = useState(''), [category, setCategory] = useState('');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [pages, setPages] = useState(0), [total, setTotal] = useState(0), [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [form, setForm] = useState<ExpenseInput>(blank);
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [saving, setSaving] = useState(false), [formError, setFormError] = useState('');
  const [pendingCreate, setPendingCreate] = useState<(ExpenseInput & { requestId: string }) | null>(null);
  const [detail, setDetail] = useState<ExpenseDetail | null>(null), [detailBusy, setDetailBusy] = useState(false), [detailError, setDetailError] = useState('');
  const [categoryForm, setCategoryForm] = useState(false), [categoryCode, setCategoryCode] = useState(''), [categoryName, setCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]), [supplierQuery, setSupplierQuery] = useState(''), [supplierError, setSupplierError] = useState('');
  const live = useRef(false), inFlight = useRef(false);
  const detailRequest = useRef<AbortController | null>(null), supplierRequest = useRef<AbortController | null>(null);
  useEffect(() => { live.current = true; return () => { live.current = false; detailRequest.current?.abort(); supplierRequest.current?.abort(); }; }, []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setRows([]);
    void Promise.all([ExpenseService.list(companyId, currency, filters, controller.signal), ExpenseService.categories(companyId, controller.signal)])
      .then(([list, values]) => { if (!controller.signal.aborted) { setRows(list.expenses); setPages(list.totalPages); setTotal(list.total); setCategories(values); } })
      .catch(reason => { if (!controller.signal.aborted) setError(errorText(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [companyId, currency, filters, revision]);

  async function view(id: string) {
    detailRequest.current?.abort(); const controller = new AbortController(); detailRequest.current = controller;
    setDetail(null); setDetailError(''); setDetailBusy(true); setEditing(null);
    try { const result = await ExpenseService.detail(companyId, currency, id, controller.signal); if (!controller.signal.aborted) setDetail(result); }
    catch (reason) { if (live.current && !controller.signal.aborted) setDetailError(errorText(reason)); }
    finally { if (live.current && !controller.signal.aborted) setDetailBusy(false); }
  }
  function start(target: Expense | 'new') {
    setEditing(target); setFormError(''); setPendingCreate(null); setSupplierError(''); setSuppliers([]);
    setForm(target === 'new' ? blank() : { categoryId: target.category.id, supplierId: target.supplier?.id || null,
      amount: target.amount, expenseDate: target.expenseDate, description: target.description, reference: target.reference });
  }
  async function searchSuppliers() {
    if (!has('suppliers.read')) return;
    supplierRequest.current?.abort(); const controller = new AbortController(); supplierRequest.current = controller;
    setSupplierError('');
    try {
      const response = await apiClient.get<ApiResponse<SupplierOption[]>>('/suppliers', { params: { q: supplierQuery, status: 'ACTIVE', page: 1, limit: 20 }, signal: controller.signal });
      if (response.data.success !== true || !Array.isArray(response.data.data) || response.data.data.some(row => row.companyId !== companyId)) throw new Error('Invalid company supplier response.');
      if (!controller.signal.aborted) setSuppliers(response.data.data);
    } catch (reason) { if (live.current && !controller.signal.aborted) setSupplierError(errorText(reason)); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (!editing || inFlight.current) return;
    if (!pendingCreate && (!form.categoryId || !/^\d{1,13}(\.\d{1,2})?$/.test(form.amount) || !/[1-9]/.test(form.amount) ||
        !validDate(form.expenseDate) || form.description.trim().length < 2 || form.description.trim().length > 1000 || (form.reference?.trim().length || 0) > 100)) {
      setFormError('Choose a category, a real date, a positive amount with at most two decimals, and a description (2–1000 characters).'); return;
    }
    const payload = { ...form, description: form.description.trim(), reference: form.reference?.trim() || null };
    inFlight.current = true; setSaving(true); setFormError('');
    try {
      let saved: Expense;
      if (editing === 'new') {
        const request = pendingCreate || { ...payload, requestId: crypto.randomUUID() };
        setPendingCreate(request);
        saved = await ExpenseService.create(companyId, currency, request);
      } else saved = await ExpenseService.update(companyId, currency, editing.id, { ...payload, version: editing.version });
      if (!live.current) return;
      showToast(editing === 'new' ? 'Expense recorded.' : 'Expense updated.', 'success');
      setEditing(null); setPendingCreate(null); setRevision(value => value + 1);
      // Re-read the detail and its audit history; no optimistic financial result.
      void view(saved.id);
    } catch (reason) {
      if (!live.current) return;
      const status = (reason as { response?: { status?: number } }).response?.status;
      if (status && [400, 401, 403, 404, 409, 422].includes(status)) setPendingCreate(null);
      setFormError(`${errorText(reason)} If the outcome is uncertain, retry the same expense request or reload and check existing records before recording another.`);
    } finally { inFlight.current = false; if (live.current) setSaving(false); }
  }
  async function addCategory(event: React.FormEvent) {
    event.preventDefault(); if (inFlight.current) return;
    inFlight.current = true; setSaving(true); setCategoryError('');
    try {
      await ExpenseService.createCategory(companyId, { code: categoryCode.trim().toUpperCase(), name: categoryName.trim() });
      if (!live.current) return;
      showToast('Expense category created.', 'success'); setCategoryForm(false); setCategoryCode(''); setCategoryName(''); setRevision(value => value + 1);
    } catch (reason) { if (live.current) setCategoryError(errorText(reason)); }
    finally { inFlight.current = false; if (live.current) setSaving(false); }
  }

  return <div className="space-y-6 max-w-7xl mx-auto">
    <PageHeader title="Expenses" description="Company expense records; recording does not make a payment or accounting posting" actions={has('expenses.create') ?
      <div className="flex gap-2"><button disabled={saving || loading || !!error || !!editing || categoryForm} onClick={() => { setCategoryForm(true); setCategoryError(''); }} className={buttonClass}>Add Category</button>
        <button disabled={saving || loading || !!error || !!editing || categoryForm} onClick={() => start('new')} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs disabled:opacity-50"><Plus className="w-4 h-4" />Add Expense</button></div> : undefined} />
    <form onSubmit={event => { event.preventDefault(); if (from && to && from > to) { setError('From date must not follow To date.'); return; }
      setFilters({ page: 1, search: search || undefined, categoryId: category || undefined, from: from || undefined, to: to || undefined }); }} className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-900 border border-slate-800 rounded-xl p-4 text-xs">
      <label className="text-slate-400">Search<input maxLength={100} value={search} onChange={e => setSearch(e.target.value)} className={inputClass} /></label>
      <label className="text-slate-400">Category filter<select value={category} onChange={e => setCategory(e.target.value)} className={inputClass}><option value="">All categories</option>{categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label className="text-slate-400">From date<input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inputClass} /></label>
      <label className="text-slate-400">To date<input type="date" value={to} onChange={e => setTo(e.target.value)} className={inputClass} /></label>
      <button className={buttonClass}>Apply filters</button><button type="button" disabled={saving} onClick={() => setRevision(value => value + 1)} className={buttonClass}>Reload</button>
    </form>
    {loading && <p role="status" className="text-slate-400 text-sm">Loading expenses...</p>}
    {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
    {!loading && !error && <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-x-auto">
      {!rows.length ? <p className="p-6 text-sm text-slate-400">No expenses found. Create a category before recording your first expense.</p> : <table className="w-full text-xs text-left text-slate-300">
        <thead className="bg-slate-950 text-slate-400"><tr>{['Expense / Reference', 'Category', 'Description', 'Date', 'Amount', 'Details'].map(title => <th key={title} className="p-4">{title}</th>)}</tr></thead>
        <tbody>{rows.map(row => <tr key={row.id} className="border-t border-slate-800"><td className="p-4 font-mono">{row.expenseNumber}<div>{row.reference}</div></td><td className="p-4">{row.category.name}</td><td className="p-4">{row.description}</td><td className="p-4">{row.expenseDate}</td><td className="p-4">{formatFinancialCurrency(row.amount, row.currency)}</td>
          <td className="p-4"><button disabled={saving || !!editing} className={buttonClass} onClick={() => { void view(row.id); }}>View</button></td></tr>)}</tbody></table>}
      <div className="flex justify-end gap-4 p-4 text-xs text-slate-400"><span>{total} records · Page {filters.page} of {Math.max(1, pages)}</span><button disabled={filters.page <= 1} onClick={() => setFilters(value => ({ ...value, page: value.page - 1 }))}>Previous</button><button disabled={filters.page >= pages} onClick={() => setFilters(value => ({ ...value, page: value.page + 1 }))}>Next</button></div>
    </div>}
    {categoryForm && <form onSubmit={addCategory} className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
      <h3 className="font-bold text-white">New expense category</h3>{categoryError && <p role="alert" className="text-red-400">{categoryError}</p>}
      <fieldset disabled={saving} className="grid sm:grid-cols-2 gap-4"><label className="text-slate-400">Category code<input required pattern="[A-Za-z0-9][A-Za-z0-9_-]{0,29}" maxLength={30} value={categoryCode} onChange={e => setCategoryCode(e.target.value)} className={inputClass} /></label>
        <label className="text-slate-400">Category name<input required minLength={2} maxLength={100} value={categoryName} onChange={e => setCategoryName(e.target.value)} className={inputClass} /></label></fieldset>
      <button disabled={saving} className={buttonClass}>Save Category</button><button type="button" disabled={saving} onClick={() => setCategoryForm(false)} className={buttonClass}>Cancel category</button>
    </form>}
    {detailBusy && <p role="status" className="text-sm text-slate-400">Loading expense detail...</p>}{detailError && <p role="alert" className="text-sm text-red-400">{detailError}</p>}
    {detail && <section className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-3">
      <h3 className="font-bold text-white">{detail.expense.expenseNumber} · {formatFinancialCurrency(detail.expense.amount, detail.expense.currency)}</h3>
      <p>{detail.expense.expenseDate} · {detail.expense.category.name} · {detail.expense.supplier?.name || 'No supplier association'}</p>
      <p>{detail.expense.description}</p><p>Reference: {detail.expense.reference || '—'} · Version {detail.expense.version}</p>
      {has('expenses.update') && <button disabled={saving || !!editing || categoryForm} onClick={() => start(detail.expense)} className={buttonClass}>Edit Expense</button>}
      <details><summary>Audit history (latest 50)</summary>{detail.history.map(entry => <div key={entry.id} className="border-t border-slate-800 py-2">
        <p>{entry.createdAt} · {entry.event} · Actor {entry.userId || 'unavailable'}</p>
        {entry.details.before && <p>Before: {entry.details.before.expenseDate} · {formatFinancialCurrency(entry.details.before.amount, entry.details.before.currency)} · {entry.details.before.category.name} · {entry.details.before.description} · {entry.details.before.reference || '—'}</p>}
        {entry.details.after && <p>After: {entry.details.after.expenseDate} · {formatFinancialCurrency(entry.details.after.amount, entry.details.after.currency)} · {entry.details.after.category.name} · {entry.details.after.description} · {entry.details.after.reference || '—'}</p>}
      </div>)}{detail.hasMoreHistory && <p>Older audit entries are retained but not included in this view.</p>}</details>
    </section>}
    {editing && <form onSubmit={save} className="p-6 rounded-xl bg-slate-900 border border-slate-800 space-y-4 text-xs">
      <h3 className="font-bold text-white">{editing === 'new' ? 'Record Expense' : `Edit ${editing.expenseNumber}`}</h3>
      {formError && <p role="alert" className="text-red-400">{formError}</p>}
      <fieldset disabled={saving || !!pendingCreate} className="grid sm:grid-cols-2 gap-4 disabled:opacity-60">
        <label className="text-slate-400">Expense category<select required value={form.categoryId} onChange={e => setForm({ ...form, categoryId: e.target.value })} className={inputClass}><option value="">Select category</option>{categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
        <label className="text-slate-400">Amount ({currency})<input type="text" inputMode="decimal" required maxLength={16} value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} className={inputClass} /></label>
        <label className="text-slate-400">Expense date<input type="date" required value={form.expenseDate} onChange={e => setForm({ ...form, expenseDate: e.target.value })} className={inputClass} /></label>
        <label className="text-slate-400">Reference<input maxLength={100} value={form.reference || ''} onChange={e => setForm({ ...form, reference: e.target.value })} className={inputClass} /></label>
        <label className="text-slate-400 sm:col-span-2">Description<textarea required minLength={2} maxLength={1000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inputClass} /></label>
        <label className="text-slate-400">Optional supplier<select value={form.supplierId || ''} disabled={!has('suppliers.read')} onChange={e => setForm({ ...form, supplierId: e.target.value || null })} className={inputClass}>
          <option value="">No supplier</option>{editing !== 'new' && editing.supplier && !suppliers.some(row => row.id === editing.supplier!.id) && <option value={editing.supplier.id}>{editing.supplier.name}</option>}
          {suppliers.map(row => <option key={row.id} value={row.id}>{row.supplierCode} · {row.name}</option>)}</select></label>
        {has('suppliers.read') && <div><label className="text-slate-400">Supplier search<input value={supplierQuery} maxLength={100} onChange={e => setSupplierQuery(e.target.value)} className={inputClass} /></label><button type="button" onClick={() => { void searchSuppliers(); }} className={buttonClass}>Find suppliers</button><p className="text-slate-500">First 20 active matches; refine search.</p></div>}
      </fieldset>
      {supplierError && <p role="alert" className="text-red-400">{supplierError}</p>}
      <p className="text-slate-500">Recording only: no payment, approval, recoverable tax or general-ledger entry is created.</p>
      <div className="flex justify-end gap-3"><button type="button" disabled={saving} onClick={() => { setEditing(null); setPendingCreate(null); }} className={buttonClass}>{pendingCreate ? 'Close and check records' : 'Cancel'}</button>
        <button type="submit" disabled={saving} className="px-4 py-2 rounded bg-blue-600 text-white disabled:opacity-50">{saving ? 'Saving...' : pendingCreate ? 'Retry same expense request' : 'Save Expense'}</button></div>
    </form>}
  </div>;
};
