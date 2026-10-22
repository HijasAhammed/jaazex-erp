import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UsersPage } from '../src/pages/modules/Users';
const m = vi.hoisted(() => ({ auth: vi.fn(), toast: vi.fn(), list: vi.fn(), roles: vi.fn(), create: vi.fn(), update: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: m.auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: m.toast }) }));
vi.mock('../src/services/tenant-user.service', () => ({ TenantUserService: m }));
let renderer: ReactTestRenderer | undefined;
let tenant: string, permissions: string[];
const employee = () => ({ id: 'target', companyId: tenant, fullName: 'Synthetic Employee', email: 'employee@example.test',
  status: 'ACTIVE', role: { id: 'employee-role', name: 'EMPLOYEE' }, permissions: ['users.read'], createdAt: '2026-10-01T00:00:00Z', lastLoginAt: null });
const element = () => React.createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, React.createElement(UsersPage));
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
async function mount() { await act(async () => { renderer = create(element()); }); await flush(); }
const content = () => JSON.stringify(renderer!.toJSON());
async function click(text: string) {
  const button = renderer!.root.findAllByType('button').find(node => node.children.includes(text))!;
  await act(async () => button.props.onClick()); await flush();
}
async function field(label: string, value: string) {
  const node = renderer!.root.findAllByType('label').find(node => node.children.includes(label))!;
  const input = node.findAllByType('input')[0] || node.findByType('select');
  await act(async () => input.props.onChange({ target: { value } }));
}
const submit = () => act(async () => { await renderer!.root.findAllByType('form')[1].props.onSubmit({ preventDefault() {} }); });
beforeEach(() => {
  vi.resetAllMocks(); tenant = 'tenant-a'; permissions = ['users.read', 'users.create', 'users.update', 'users.delete'];
  m.auth.mockImplementation(() => ({ company: { id: tenant }, user: { id: 'admin', role: 'COMPANY_ADMIN', permissions } }));
  m.list.mockImplementation(async () => ({ users: [employee()], totalPages: 1 }));
  m.roles.mockResolvedValue([{ id: 'employee-role', name: 'EMPLOYEE', permissions: ['users.read'], assignable: true }]);
  m.create.mockImplementation(async () => employee()); m.update.mockImplementation(async () => employee());
});
afterEach(async () => { if (renderer) await act(async () => renderer!.unmount()); renderer = undefined; });
describe('Tenant Users screen with mocked services', () => {
  it('loads actual supplied users, role and effective permissions without demo members', async () => {
    await mount();
    expect(content()).toContain('Synthetic Employee'); expect(content()).toContain('users.read');
    expect(content()).not.toContain('Vikram'); expect(content()).not.toContain('Fatima');
    expect(m.list).toHaveBeenCalledWith(tenant, 1, '', expect.any(AbortSignal));
  });
  it('does not request users when read permission is missing', async () => {
    permissions = []; await mount(); expect(content()).toContain('Access denied'); expect(m.list).not.toHaveBeenCalled();
  });
  it('creates with a manually supplied initial password and confirms no invitation was sent', async () => {
    await mount(); await click('Add User');
    await field('Full name', 'Created Employee'); await field('Email', 'created@example.test'); await field('Initial password', 'Synthetic-42!Password');
    await submit();
    expect(m.create).toHaveBeenCalledWith(tenant, { fullName: 'Created Employee', email: 'created@example.test', roleId: 'employee-role', password: 'Synthetic-42!Password' });
    expect(m.toast).toHaveBeenCalledWith('User created. No invitation email was sent.', 'success');
  });
  it('updates only changed fields and shows backend rejection without success', async () => {
    await mount(); await click('Manage'); await field('Status', 'INACTIVE');
    m.update.mockRejectedValue(new Error('Last administrator required'));
    await submit();
    expect(m.update).toHaveBeenCalledWith(tenant, 'target', { status: 'INACTIVE' });
    expect(content()).toContain('Last administrator required'); expect(m.toast).not.toHaveBeenCalled();
  });
  it('assigns an available role and reports success only after the update resolves', async () => {
    m.roles.mockResolvedValue([
      { id: 'employee-role', name: 'EMPLOYEE', permissions: ['users.read'], assignable: true },
      { id: 'manager-role', name: 'MANAGER', permissions: ['users.read'], assignable: true },
    ]);
    await mount(); await click('Manage'); await field('Role', 'manager-role');
    let resolve!: (result: unknown) => void;
    m.update.mockReturnValue(new Promise(yes => { resolve = yes; }));
    await act(async () => { void renderer!.root.findAllByType('form')[1].props.onSubmit({ preventDefault() {} }); });
    expect(m.toast).not.toHaveBeenCalled(); expect(content()).toContain('Saving...');
    expect(m.update).toHaveBeenCalledWith(tenant, 'target', { roleId: 'manager-role' });
    await act(async () => resolve(employee())); await flush();
    expect(m.toast).toHaveBeenCalledWith('User updated.', 'success');
  });
  it('shows loading/error states with explicit reload', async () => {
    let reject!: (reason: Error) => void;
    m.list.mockReturnValueOnce(new Promise((_, no) => { reject = no; }));
    await mount(); expect(content()).toContain('Loading company users');
    await act(async () => reject(new Error('Offline'))); expect(content()).toContain('Offline');
    await click('Reload'); expect(content()).toContain('Synthetic Employee');
  });
  it('discards an old tenant save completion and reloads the new scope', async () => {
    await mount(); await click('Manage'); await field('Full name', 'Changed Name');
    let resolve!: (result: unknown) => void;
    m.update.mockReturnValue(new Promise(yes => { resolve = yes; }));
    await act(async () => { void renderer!.root.findAllByType('form')[1].props.onSubmit({ preventDefault() {} }); });
    tenant = 'tenant-b'; await act(async () => renderer!.update(element())); await flush();
    await act(async () => resolve(employee())); await flush();
    expect(m.toast).not.toHaveBeenCalled();
    expect(m.list).toHaveBeenLastCalledWith('tenant-b', 1, '', expect.any(AbortSignal));
  });
});
