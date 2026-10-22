import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { Dashboard } from '../src/pages/Dashboard';
import { Sidebar } from '../src/components/layout/Sidebar';
import { apiClient, tokenStorage } from '../src/services/api';

vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

// Mirror the existing backend login/profile contract, including its separate company object.
const profile = {
  user: { id: 'fixture-user', email: 'owner@example.test', fullName: 'Fixture Administrator', role: 'COMPANY_ADMIN', status: 'ACTIVE', permissions: [] },
  company: { id: 'fixture-company', companyCode: 'FIXTURE-ONLY', name: 'Fixture Workspace', country: 'INDIA', currency: 'INR', status: 'ACTIVE' },
};
let auth: ReturnType<typeof useAuth>;
let renderer: ReactTestRenderer;
let client: QueryClient;
let requested: string[];
const originalAdapter = apiClient.defaults.adapter;
function CaptureAuth() { auth = useAuth(); return null; }
function storage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
}
async function mount() {
  await act(async () => {
    renderer = create(React.createElement(QueryClientProvider, { client },
      React.createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        React.createElement(AuthProvider, { children: React.createElement(React.Fragment, null,
          React.createElement(CaptureAuth), React.createElement(Dashboard),
          React.createElement(Sidebar, { isCollapsed: false, setIsCollapsed: vi.fn(), mobileOpen: false, setMobileOpen: vi.fn() })) }))));
  });
}
async function expectEmptyDashboard() {
  await vi.waitFor(async () => {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    const tree = JSON.stringify(renderer.toJSON());
    expect(tree).toContain('No invoices yet for this company');
    expect(tree).toContain('No active customers yet');
    expect(tree).not.toContain('Loading workspace');
  });
}
beforeEach(() => {
  client = new QueryClient(); requested = [];
  vi.stubGlobal('localStorage', storage()); vi.stubGlobal('sessionStorage', storage()); vi.stubGlobal('window', new EventTarget());
  tokenStorage.setTokens('mock-contract-access', 'mock-contract-refresh');
  apiClient.defaults.adapter = async config => {
    const url = config.url!; requested.push(url);
    let data: unknown;
    if (url === '/auth/me') data = profile;
    else if (url === '/auth/login') data = { ...profile, tokens: { accessToken: 'mock-contract-login-access', refreshToken: 'mock-contract-login-refresh' } };
    else if (url === '/customers' || url === '/products') return { status: 200, statusText: 'OK', headers: {}, config, data: { success: true, data: [], meta: { total: 0 } } };
    else if (url === '/inventory') return { status: 200, statusText: 'OK', headers: {}, config, data: { success: true, data: [], metrics: { totalItems: 0, healthyCount: 0, lowStockCount: 0, outOfStockCount: 0, warehouseCount: 0, totalInventoryValue: 0 } } };
    else if (url === '/invoices') data = [];
    else throw new Error('Unexpected fixture request');
    return { status: 200, statusText: 'OK', headers: {}, config, data: { success: true, data } };
  };
});
afterEach(async () => {
  if (renderer) await act(async () => { renderer.unmount(); });
  client.clear(); apiClient.defaults.adapter = originalAdapter; vi.unstubAllGlobals();
});

describe('Dashboard with the real AuthProvider and mocked backend contract', () => {
  it('loads an empty tenant after profile restoration without requiring user.companyId', async () => {
    await mount(); await expectEmptyDashboard();
    expect(auth.user?.companyId).toBeUndefined();
    expect(requested).toEqual(expect.arrayContaining(['/auth/me', '/customers', '/products', '/inventory', '/invoices']));
  });
  it('loads an empty tenant after a fresh login using the actual authentication context', async () => {
    tokenStorage.clearTokens(); await mount();
    await act(async () => { await auth.login({ email: 'owner@example.test', password: '<mock-only-input>' }); });
    await expectEmptyDashboard();
    expect(auth.user?.companyId).toBeUndefined();
    expect(requested).toContain('/auth/login');
    expect(requested).not.toContain('/auth/me');
  });
  it('renders the Customers navigation link without a fabricated count', async () => {
    await mount(); await expectEmptyDashboard();
    const customerLink = renderer.root.findAllByType('a').find(link => link.props.href === '/customers');
    expect(customerLink).toBeDefined();
    expect(customerLink!.findAllByType('span').map(node => node.children.join(''))).toEqual(['Customers']);
    expect(JSON.stringify(renderer.toJSON())).not.toContain('1,248');
  });
});
