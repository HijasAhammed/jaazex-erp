import React, { useEffect, useRef, useState } from 'react';
import { UserPlus, Shield } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { TenantUserService } from '../../services/tenant-user.service';
import { TenantUser, TenantRole, UpdateTenantUserInput } from '../../types/tenant-users';

const inputClass = 'w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-white focus:outline-none focus:border-blue-500';
function message(error: unknown) {
  return (error as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ||
    (error instanceof Error ? error.message : 'Request failed.');
}
export const UsersPage: React.FC = () => {
  const { user, company } = useAuth();
  if (!user || !company) return <p role="alert">Sign in to view company users.</p>;
  if (user.role !== 'SUPER_ADMIN' && !user.permissions.includes('users.read')) return <p role="alert">Access denied: users.read is required.</p>;
  return <CompanyUsers key={`${company.id}:${user.id}:${user.role}:${user.permissions.join(',')}`} />;
};

const CompanyUsers: React.FC = () => {
  const { user, company } = useAuth();
  const { showToast } = useToast();
  const companyId = company!.id;
  const platform = user!.role === 'SUPER_ADMIN';
  const admin = platform || user!.role === 'COMPANY_ADMIN';
  const has = (permission: string) => platform || user!.permissions.includes(permission);
  const [users, setUsers] = useState<TenantUser[]>([]);
  const [roles, setRoles] = useState<TenantRole[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<TenantUser | 'new' | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [status, setStatus] = useState<NonNullable<UpdateTenantUserInput['status']>>('ACTIVE');
  const live = useRef(false);
  const pending = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setUsers([]);
    void Promise.all([TenantUserService.list(companyId, page, query, controller.signal), TenantUserService.roles(controller.signal)])
      .then(([result, available]) => { if (!controller.signal.aborted) { setUsers(result.users); setTotalPages(result.totalPages); setRoles(available); } })
      .catch(reason => { if (!controller.signal.aborted) setError(message(reason)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [companyId, page, query, revision]);

  function open(target: TenantUser | 'new') {
    setEditing(target); setFormError(''); setPassword('');
    setFullName(target === 'new' ? '' : target.fullName);
    setEmail(target === 'new' ? '' : target.email);
    setRoleId(target === 'new' ? roles.find(role => role.assignable)?.id || '' : target.role.id);
    setStatus(target === 'new' ? 'ACTIVE' : target.status as typeof status);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing || pending.current) return;
    if (fullName.trim().length < 2 || fullName.trim().length > 100) { setFormError('Name must be between 2 and 100 characters.'); return; }
    if (editing === 'new' && (!roleId || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,128}$/.test(password))) {
      setFormError('Choose a role and a password of 8–128 characters with uppercase, lowercase, number and special character.'); return;
    }
    pending.current = true; setSaving(true); setFormError('');
    const initialPassword = password; setPassword('');
    try {
      if (editing === 'new') await TenantUserService.create(companyId, { fullName: fullName.trim(), email: email.trim().toLowerCase(), roleId, password: initialPassword });
      else {
        const patch: UpdateTenantUserInput = {};
        if (fullName.trim() !== editing.fullName) patch.fullName = fullName.trim();
        if (roleId !== editing.role.id) patch.roleId = roleId;
        if (status !== editing.status) patch.status = status;
        if (!Object.keys(patch).length) { setFormError('No changes to save.'); return; }
        await TenantUserService.update(companyId, editing.id, patch);
      }
      if (!live.current) return;
      showToast(editing === 'new' ? 'User created. No invitation email was sent.' : 'User updated.', 'success');
      setEditing(null); setRevision(value => value + 1);
    } catch (reason) {
      if (live.current) setFormError(`${message(reason)} If the outcome is uncertain, close this form and reload users before retrying.`);
    } finally { pending.current = false; if (live.current) setSaving(false); }
  }

  return <div className="space-y-6 max-w-7xl mx-auto">
    <PageHeader title="Team Members & Access Control" description="Manage company users and assign existing tenant roles" actions={admin && has('users.create') ?
      <button disabled={loading || !!error || saving} onClick={() => open('new')} className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs disabled:opacity-50"><UserPlus className="w-4 h-4" />Add User</button> : undefined} />
    <form onSubmit={e => { e.preventDefault(); setPage(1); setQuery(search.trim()); }} className="flex gap-2">
      <input aria-label="Search company users" value={search} maxLength={100} onChange={e => setSearch(e.target.value)} className={inputClass} placeholder="Search name or email" />
      <button className="px-3 rounded-lg bg-slate-800 text-white text-xs">Search</button>
      <button type="button" disabled={saving} onClick={() => setRevision(value => value + 1)} className="px-3 rounded-lg bg-slate-800 text-white text-xs">Reload</button>
    </form>
    {loading && <p role="status" className="text-slate-400 text-sm">Loading company users...</p>}
    {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
    {!loading && !error && <div className="overflow-x-auto bg-slate-900 border border-slate-800 rounded-xl">
      {!users.length ? <p className="p-6 text-slate-400 text-sm">No company users found.</p> : <table className="w-full text-left text-xs">
        <thead className="text-slate-400 border-b border-slate-800"><tr>{['Name / Email', 'Role / Permissions', 'Status', 'Joined', 'Actions'].map(title => <th key={title} className="p-4">{title}</th>)}</tr></thead>
        <tbody>{users.map(member => <tr key={member.id} className="border-b border-slate-800">
          <td className="p-4 text-white">{member.fullName}<div className="text-slate-400">{member.email}</div></td>
          <td className="p-4 text-slate-200"><span className="flex items-center gap-1"><Shield className="w-3 h-3" />{member.role.name}</span>
            <details className="mt-2 text-slate-400"><summary>Effective permissions ({member.permissions.length})</summary><ul>{member.permissions.map(permission => <li key={permission}>{permission}</li>)}</ul></details></td>
          <td className="p-4"><StatusBadge status={member.status} /></td>
          <td className="p-4 text-slate-400">{new Date(member.createdAt).toLocaleDateString()}</td>
          <td className="p-4">{member.id === user!.id ? <span className="text-slate-500">Signed in</span> : admin && has('users.update') && member.role.name !== 'SUPER_ADMIN' && (platform || member.permissions.every(p => has(p))) &&
            <button disabled={saving} onClick={() => open(member)} className="px-3 py-1 rounded bg-slate-800 text-slate-200 disabled:opacity-50">Manage</button>}</td>
        </tr>)}</tbody>
      </table>}
    </div>}
    {!loading && !error && <div className="flex justify-end items-center gap-3 text-xs text-slate-400">
      <button disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page} of {Math.max(1, totalPages)}</span>
      <button disabled={page >= totalPages} onClick={() => setPage(value => value + 1)}>Next</button>
    </div>}
    {editing && <form onSubmit={save} className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 text-xs">
      <h3 className="text-white font-bold">{editing === 'new' ? 'Add company user' : `Manage ${editing.fullName}`}</h3>
      {formError && <p role="alert" className="text-red-400">{formError}</p>}
      <fieldset disabled={saving} className="grid grid-cols-1 sm:grid-cols-2 gap-4 disabled:opacity-60">
        <label className="text-slate-400">Full name<input required minLength={2} maxLength={100} value={fullName} onChange={e => setFullName(e.target.value)} className={inputClass} /></label>
        <label className="text-slate-400">Email<input type="email" required maxLength={254} disabled={editing !== 'new'} value={email} onChange={e => setEmail(e.target.value)} className={inputClass} /></label>
        <label className="text-slate-400">Role<select required value={roleId} onChange={e => setRoleId(e.target.value)} className={inputClass}>
          <option value="" disabled>Select role</option>
          {editing !== 'new' && !roles.some(role => role.id === editing.role.id) && <option disabled value={editing.role.id}>{editing.role.name}</option>}
          {roles.filter(role => role.assignable || role.id === roleId).map(role => <option key={role.id} disabled={!role.assignable} value={role.id}>{role.name}</option>)}
        </select></label>
        {editing === 'new' ? <label className="text-slate-400">Initial password<input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} className={inputClass} /></label> :
          <label className="text-slate-400">Status<select value={status} onChange={e => setStatus(e.target.value as typeof status)} className={inputClass}>
            <option value="ACTIVE">Active</option><option disabled={!has('users.delete')} value="INACTIVE">Inactive</option><option disabled={!has('users.delete')} value="SUSPENDED">Suspended</option>
          </select></label>}
      </fieldset>
      {editing === 'new' && <p className="text-slate-400">Creates an active account using normal password login. Deliver the initial credentials securely yourself; no invitation or password-reset email is sent.</p>}
      <p className="text-slate-500">This screen assigns roles but does not edit global permission mappings or tenant-bound grants.</p>
      <div className="flex justify-end gap-3"><button type="button" disabled={saving} onClick={() => { setEditing(null); setPassword(''); }} className="px-4 py-2 rounded bg-slate-800 text-white">Cancel</button>
        <button disabled={saving} type="submit" className="px-4 py-2 rounded bg-blue-600 text-white disabled:opacity-50">{saving ? 'Saving...' : 'Save User'}</button></div>
    </form>}
  </div>;
};
