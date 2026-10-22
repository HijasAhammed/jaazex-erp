import React from 'react';
import { act, create, ReactTestRenderer, ReactTestRendererJSON } from 'react-test-renderer';
import { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Invoices } from '../src/pages/modules/Invoices';
import { apiClient } from '../src/services/api';

const { auth } = vi.hoisted(() => ({ auth: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../src/services/master-data.service', () => ({ MasterDataService: {
  listCustomers: async () => ({ data: [] }), listProducts: async () => ({ data: [] }),
} }));
vi.mock('../src/services/inventory.service', () => ({ InventoryService: { listWarehouses: async () => [] } }));

// Synthetic HTTP fixtures only. No server, PostgreSQL, or account mutation is used.
const originalAdapter = apiClient.defaults.adapter;
let renderer: ReactTestRenderer | undefined;
let requests: InternalAxiosRequestConfig[];
let session: ReturnType<typeof makeSession>;
function makeSession(id = 'tenant-a', permissions = ['invoices.read']) {
  return { isAuthenticated: true, isLoading: false, user: { id: `user-${id}`, companyId: id, permissions },
    company: { id, currency: 'INR', country: 'INDIA' } };
}
function invoice() {
  return { id: 'invoice-a', companyId: 'tenant-a', invoiceNumber: 'JZX-INV-000001', status: 'DRAFT',
    computedStatus: 'DRAFT', customerId: 'customer-a', customer: { name: 'Fixture Customer' },
    warehouse: { name: 'Dispatch Store', warehouseCode: 'WH-001' }, currency: 'INR',
    invoiceDate: '2026-10-13T10:00:00.000Z', dueDate: '2026-11-13T10:00:00.000Z',
    subtotal: '172.22', discountAmount: '11.11', taxableAmount: '161.11', totalTax: '29.00',
    totalAmount: '190.11', paidAmount: '10.02', balanceAmount: '180.09', notes: 'Inspect before dispatch.',
    pricingMode: 'TAX_EXCLUSIVE', taxRegime: 'GST', lines: [{ id: 'line-a',
      product: { name: 'Fixture Product', sku: 'SKU-001' }, description: 'Persisted description',
      quantity: '2.5000', unitPrice: '70.01', discountAmount: '3.03', taxableAmount: '138.31',
      taxRate: '18.00', totalTax: '24.90', cgstRate: '9.00', cgstAmount: '12.45',
      sgstRate: '9.00', sgstAmount: '12.45', igstRate: '0.00', igstAmount: '0.00',
      vatRate: '0.00', vatAmount: '0.00', lineTotal: '163.21',
    }] };
}
function response(config: InternalAxiosRequestConfig, data: unknown = invoice()) {
  return { status: 200, statusText: 'OK', headers: {}, config, data: { success: true, data } };
}
function text(node: ReactTestRendererJSON | ReactTestRendererJSON[] | string | null): string {
  if (typeof node === 'string') return node;
  if (!node) return '';
  return Array.isArray(node) ? node.map(text).join(' ') : (node.children || []).map(text).join('');
}
const content = () => text(renderer!.toJSON());
const dialog = () => renderer!.root.findByProps({ role: 'dialog' });
async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); }); }
function page() { return React.createElement(MemoryRouter, {
  initialEntries: ['/invoices'], future: { v7_startTransition: true, v7_relativeSplatPath: true },
}, React.createElement(Invoices)); }
async function mount() { await act(async () => { renderer = create(page()); }); await flush(); }
async function open(label = 'View invoice JZX-INV-000001') {
  await act(async () => { renderer!.root.findByProps({ 'aria-label': label }).props.onClick(); });
  await flush();
}
beforeEach(() => {
  session = makeSession(); requests = []; auth.mockImplementation(() => session);
  vi.stubGlobal('localStorage', { getItem: () => null });
  vi.stubGlobal('confirm', vi.fn(() => { throw new Error('Details must never finalize'); }));
  apiClient.defaults.adapter = async config => {
    requests.push(config);
    if (config.method !== 'get') throw new Error('Mutations forbidden');
    return response(config, config.url === '/invoices' ? [invoice()] : invoice());
  };
});
afterEach(async () => {
  if (renderer) await act(async () => { renderer!.unmount(); });
  renderer = undefined; apiClient.defaults.adapter = originalAdapter; vi.unstubAllGlobals(); vi.clearAllMocks();
});

describe('Read-only invoice details', () => {
  it.each(['View invoice JZX-INV-000001', 'View details for JZX-INV-000001'])('opens using %s and never mutates financial data', async label => {
    await mount(); await open(label);
    expect(dialog()).toBeDefined();
    const result = content();
    for (const value of ['JZX-INV-000001', 'Fixture Customer', 'Dispatch Store', 'WH-001',
      '13/10/2026', '13/11/2026', 'Fixture Product', 'SKU-001', '2.5000', '70.01', '3.03',
      '18.00%', '24.90', 'CGST 9.00%', 'SGST 9.00%', '12.45', '163.21',
      '172.22', '161.11', '29.00', '190.11', '10.02', '180.09', 'Inspect before dispatch.']) expect(result).toContain(value);
    expect(dialog().findAllByType('button')).toHaveLength(1);
    expect(requests.map(request => request.url)).toEqual(['/invoices', '/invoices/invoice-a']);
    expect(requests.every(request => request.method === 'get' && !request.data && !request.params?.companyId)).toBe(true);
    expect(globalThis.confirm).not.toHaveBeenCalled();
  });

  it('displays the stored DRAFT status and missing optional fields without invented values', async () => {
    apiClient.defaults.adapter = async config => {
      const data = invoice() as any;
      if (config.url !== '/invoices') {
        data.computedStatus = 'OVERDUE'; data.warehouse = null; data.notes = null; data.customer = null;
        data.lines[0] = { id: 'line-empty', product: null, quantity: '0.0000', unitPrice: '0.00', discountAmount: '0.00' };
      }
      return response(config, config.url === '/invoices' ? [data] : data);
    };
    await mount(); await open();
    const nodes = dialog();
    expect(nodes.findAllByType('span').some(node => node.children.includes('draft'))).toBe(true);
    for (const value of ['Not assigned', 'No notes provided.', 'Unavailable product', 'SKU unavailable', 'Unavailable', '0.0000']) expect(content()).toContain(value);
    expect(nodes.findAllByType('input')).toHaveLength(0);
  });

  it('shows loading, cancels on close and ignores a late response', async () => {
    let pending!: InternalAxiosRequestConfig; let resolve!: (value: ReturnType<typeof response>) => void;
    apiClient.defaults.adapter = config => {
      requests.push(config);
      if (config.url === '/invoices') return Promise.resolve(response(config, [invoice()]));
      pending = config; return new Promise(done => { resolve = done; });
    };
    await mount(); await open();
    expect(content()).toContain('Loading invoice details');
    await act(async () => { dialog().findByType('button').props.onClick(); });
    expect(pending.signal?.aborted).toBe(true);
    await act(async () => { resolve(response(pending)); }); await flush();
    expect(renderer!.root.findAllByProps({ role: 'dialog' })).toHaveLength(0);
    expect(content()).not.toContain('Inspect before dispatch.');
  });

  it.each([403, 404, 500])('handles HTTP %s safely and supports read-only retry', async status => {
    let fail = true;
    apiClient.defaults.adapter = async config => {
      requests.push(config);
      if (config.url !== '/invoices' && fail) throw new AxiosError('Fixture denial', 'ERR_BAD_RESPONSE', config, undefined,
        { status, statusText: 'Failure', headers: {}, config, data: {} });
      return response(config, config.url === '/invoices' ? [invoice()] : invoice());
    };
    await mount(); await open();
    expect(dialog().findByProps({ role: 'alert' })).toBeDefined();
    expect(content()).not.toContain('Inspect before dispatch.');
    if (status === 403) expect(content()).toContain('unavailable for your permissions');
    if (status === 404) expect(content()).toContain('unavailable for this company');
    fail = false;
    await act(async () => { dialog().findAllByType('button')[1].props.onClick(); }); await flush();
    expect(content()).toContain('Inspect before dispatch.');
    expect(requests.filter(request => request.url === '/invoices')).toHaveLength(1);
    expect(requests.every(request => request.method === 'get')).toBe(true);
  });

  it('rejects a response belonging to another tenant', async () => {
    apiClient.defaults.adapter = async config => response(config, config.url === '/invoices' ? [invoice()] : { ...invoice(), companyId: 'tenant-b', notes: 'OTHER TENANT SECRET' });
    await mount(); await open();
    expect(content()).toContain('Invoice details could not be loaded');
    expect(content()).not.toContain('OTHER TENANT SECRET');
  });

  it.each(['company', 'permissions', 'signout'])('closes and cancels pending details on %s change', async change => {
    let pending!: InternalAxiosRequestConfig; let resolve!: (value: ReturnType<typeof response>) => void;
    apiClient.defaults.adapter = config => {
      if (config.url === '/invoices') return Promise.resolve(response(config, [invoice()]));
      pending = config; return new Promise(done => { resolve = done; });
    };
    await mount(); await open();
    session = change === 'company' ? makeSession('tenant-b') : change === 'permissions' ? makeSession('tenant-a', []) : { ...session, isAuthenticated: false };
    await act(async () => { renderer!.update(page()); });
    expect(pending.signal?.aborted).toBe(true);
    await act(async () => { resolve(response(pending)); }); await flush();
    expect(renderer!.root.findAllByProps({ role: 'dialog' })).toHaveLength(0);
    expect(content()).not.toContain('Inspect before dispatch.');
    expect(renderer!.root.findByProps({ 'aria-label': 'View invoice JZX-INV-000001' }).props.disabled).toBe(true);
  });

  it('formats AED and preserves persisted cents without recalculating totals', async () => {
    session.company.currency = 'AED'; session.company.country = 'UAE';
    apiClient.defaults.adapter = async config => response(config, config.url === '/invoices' ? [invoice()] : {
      ...invoice(), currency: 'AED', totalAmount: '9999999999999.99', lines: [],
    });
    await mount(); await open();
    expect(content()).toContain('AED 9,999,999,999,999.99');
    expect(content()).toContain('No line items available.');
  });
});
