import React from 'react';
import { act, create, ReactTestRenderer, ReactTestRendererJSON } from 'react-test-renderer';
import { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PurchaseOrderReceiving } from '../src/components/PurchaseOrderReceiving';
import { apiClient } from '../src/services/api';
import { receiptStorageKey } from '../src/utils/receipt-operation';
import { Purchases } from '../src/pages/modules/Purchases';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { INVENTORY_CHANGED } from '../src/services/inventory-updates';
import { MemoryRouter } from 'react-router-dom';

const { auth, toast } = vi.hoisted(() => ({ auth: vi.fn(), toast: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: toast }) }));
vi.mock('../src/services/master-data.service', () => ({ MasterDataService: {
  listSuppliers: async () => ({ data: [] }), listProducts: async () => ({ data: [] }),
} }));
// Synthetic HTTP fixtures only: no server requests or database mutations.
const originalAdapter = apiClient.defaults.adapter;
const permissions = ['purchase_orders.read', 'purchase_orders.update', 'inventory.read', 'inventory.create', 'warehouses.read'];
let renderer: ReactTestRenderer | undefined;
let session: any; let order: any; let summary: any; let stored: Map<string, string>;
let requests: InternalAxiosRequestConfig[]; let post: (config: InternalAxiosRequestConfig) => Promise<any>;
const onReceived = vi.fn(async () => {});
const key = receiptStorageKey('tenant-a', 'user-a', 'po-a');
function response(config: InternalAxiosRequestConfig, data: unknown) {
  return { status: 200, statusText: 'OK', headers: {}, config, data: { success: true, data } };
}
function failure(config: InternalAxiosRequestConfig, status?: number) {
  return new AxiosError('Synthetic failure', 'ERR_TEST', config, undefined,
    status ? { ...response(config, null), status } : undefined);
}
function complete(config: InternalAxiosRequestConfig, replayed = false) {
  const payload = JSON.parse(config.data);
  const receipt = { id: 'grn-a', companyId: 'tenant-a', purchaseOrderId: 'po-a', requestId: payload.requestId,
    warehouseId: payload.warehouseId, warehouse: { id: 'wh-a', name: 'Main Store', warehouseCode: 'WH-001' },
    grnNumber: 'GRN-001', receiptDate: '2026-10-13T12:00:00Z', status: 'COMPLETED', notes: payload.notes,
    lines: payload.lines.map((line: any) => ({ ...line, receivedQuantity: line.quantity, lineTotal: '4.5617',
      product: { id: 'product-a', name: 'Fixture Product', sku: 'SKU-001' } })) };
  summary.receipts = [receipt]; summary.lines[0].receivedQuantity = payload.lines[0].quantity;
  summary.lines[0].remainingQuantity = payload.lines[0].quantity === '2.0000' ? '0.0000' : '1.5000';
  summary.status = summary.lines[0].remainingQuantity === '0.0000' ? 'RECEIVED' : 'PARTIALLY_RECEIVED';
  return response(config, { receipt, replayed });
}
function text(node: ReactTestRendererJSON | ReactTestRendererJSON[] | string | null): string {
  if (typeof node === 'string') return node;
  if (!node) return '';
  return Array.isArray(node) ? node.map(text).join(' ') : (node.children || []).map(text).join('');
}
const content = () => text(renderer!.toJSON());
const buttons = (label: string) => renderer!.root.findAllByType('button').filter(node => text(node.children as any) === label);
async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); }); }
async function click(label: string) {
  await act(async () => { const button = buttons(label)[0]; expect(button, label).toBeDefined(); button.props.onClick(); }); await flush();
}
async function input(label: string, value: string) {
  await act(async () => { renderer!.root.findByProps({ 'aria-label': label }).props.onChange({ target: { value } }); });
}
const page = () => React.createElement(PurchaseOrderReceiving, { order, onReceived });
async function mount() { await act(async () => { renderer = create(page()); }); await flush(); }
async function prepare(quantity = '0.5000') {
  await click('Receive Goods'); await input('Receiving warehouse', 'wh-a');
  await input('Receive quantity for SKU-001', quantity); await click('Review receipt');
}
const posts = () => requests.filter(row => row.method === 'post');
beforeEach(() => {
  session = { isAuthenticated: true, isLoading: false, company: { id: 'tenant-a', currency: 'INR' },
    user: { id: 'user-a', companyId: 'tenant-a', permissions: [...permissions] } };
  order = { id: 'po-a', companyId: 'tenant-a', status: 'CONFIRMED', currency: 'INR', poNumber: 'PO-001', supplier: { name: 'Fixture Supplier' } };
  summary = { purchaseOrderId: 'po-a', poNumber: 'PO-001', status: 'CONFIRMED', currency: 'INR', receipts: [],
    lines: [{ purchaseOrderLineId: 'line-a', productId: 'product-a', product: { id: 'product-a', name: 'Fixture Product', sku: 'SKU-001' },
      orderedQuantity: '2.0000', receivedQuantity: '0.0000', remainingQuantity: '2.0000', unitCost: '9.1234' }] };
  auth.mockImplementation(() => session); stored = new Map(); requests = []; onReceived.mockClear();
  const storage = { getItem: (k: string) => stored.get(k) || null, setItem: (k: string, value: string) => stored.set(k, value), removeItem: (k: string) => stored.delete(k) };
  vi.stubGlobal('localStorage', storage); vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('window', new EventTarget());
  let queue: Promise<unknown> = Promise.resolve();
  vi.stubGlobal('navigator', { locks: { request: (_key: string, action: () => Promise<unknown>) => {
    const result = queue.then(action); queue = result.catch(() => {}); return result;
  } } });
  post = async config => complete(config);
  apiClient.defaults.adapter = async config => {
    requests.push(config);
    if (config.method === 'post') return post(config);
    if (config.url?.endsWith('/receipts')) return response(config, structuredClone(summary));
    if (config.url === '/warehouses') return response(config, [
      { id: 'wh-a', companyId: 'tenant-a', isActive: true, name: 'Main Store', warehouseCode: 'WH-001' },
      { id: 'wh-b', companyId: 'tenant-b', isActive: true, name: 'Other Tenant', warehouseCode: 'SECRET-WH' },
      { id: 'wh-inactive', companyId: 'tenant-a', isActive: false, name: 'Inactive', warehouseCode: 'INACTIVE-WH' },
    ]);
    throw new Error('Unexpected request');
  };
});
afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount()); renderer = undefined;
  apiClient.defaults.adapter = originalAdapter; vi.unstubAllGlobals(); vi.clearAllMocks();
});

describe('PO goods receiving', () => {
  it.each(['0.5000', '2.0000'])('explicitly confirms partial/full quantity %s with exact server cost', async quantity => {
    await mount(); expect(content()).toContain('No goods receipts'); expect(posts()).toHaveLength(0);
    await prepare(quantity); expect(posts()).toHaveLength(0);
    expect(content()).toContain('Confirm goods receiving');
    await click('Confirm Receive Goods');
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0].data)).toMatchObject({ warehouseId: 'wh-a', notes: null,
      lines: [{ purchaseOrderLineId: 'line-a', productId: 'product-a', quantity, unitCost: '9.1234' }] });
    expect(JSON.parse(posts()[0].data).requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(content()).toContain('GRN-001'); expect(content()).toContain(quantity === '2.0000' ? 'RECEIVED' : 'PARTIALLY_RECEIVED');
    expect(stored.has(key)).toBe(false); expect(onReceived).toHaveBeenCalledTimes(1);
    expect(requests.every(row => !row.params?.companyId)).toBe(true);
  });
  it('fills remaining quantities and lists only active tenant warehouses', async () => {
    await mount(); await click('Receive Goods');
    expect(content()).not.toContain('SECRET-WH'); expect(content()).not.toContain('INACTIVE-WH');
    await input('Receiving warehouse', 'wh-a'); await click('Fill remaining quantities'); await click('Review receipt');
    expect(JSON.parse(stored.get(key)!).payload.lines[0].quantity).toBe('2.0000'); expect(posts()).toHaveLength(0);
  });
  it.each(['2.0001', '-1', '1.00001', 'abc', '0'])('rejects invalid or excessive quantity %s without POST', async quantity => {
    await mount(); await prepare(quantity); expect(buttons('Confirm Receive Goods')).toHaveLength(0);
    expect(posts()).toHaveLength(0); expect(stored.has(key)).toBe(false);
  });
  it('rejects a warehouse not present in the active tenant list', async () => {
    await mount(); await click('Receive Goods'); await input('Receiving warehouse', 'wh-b');
    await input('Receive quantity for SKU-001', '1'); await click('Review receipt');
    expect(content()).toContain('Choose an active receiving warehouse'); expect(stored.has(key)).toBe(false);
  });
  it.each(['DRAFT', 'RECEIVED', 'CLOSED', 'CANCELLED'])('hides receiving for %s orders', async status => {
    order.status = status; summary.status = status; await mount(); expect(buttons('Receive Goods')).toHaveLength(0);
  });
  it.each(permissions)('enforces missing %s permission', async missing => {
    session.user.permissions = permissions.filter(value => value !== missing); await mount();
    expect(buttons('Receive Goods')).toHaveLength(0); expect(posts()).toHaveLength(0);
    if (missing === 'inventory.read' || missing === 'purchase_orders.read') expect(requests).toHaveLength(0);
  });
  it('blocks rapid duplicate confirmation clicks', async () => {
    let finish!: () => void; post = config => new Promise(resolve => { finish = () => resolve(complete(config)); });
    await mount(); await prepare();
    const button = buttons('Confirm Receive Goods')[0];
    await act(async () => { button.props.onClick(); button.props.onClick(); }); await flush();
    expect(posts()).toHaveLength(1); await act(async () => finish()); await flush(); expect(onReceived).toHaveBeenCalledTimes(1);
  });
  it('persists an uncertain payload across remount and retries the identical request ID and bytes', async () => {
    post = async config => { throw failure(config); }; await mount(); await prepare(); await click('Confirm Receive Goods');
    const original = posts()[0].data; expect(content()).toContain('outcome is uncertain');
    expect(buttons('Edit rejected receipt')).toHaveLength(0);
    await act(async () => renderer!.unmount()); renderer = undefined; await mount();
    post = async config => complete(config, true); await click('Retry same receipt');
    expect(posts()).toHaveLength(2); expect(posts()[1].data).toBe(original);
    expect(content()).toContain('No duplicate stock movement'); expect(stored.has(key)).toBe(false);
  });
  it('resolves a committed receipt after a lost response using GET without a second POST', async () => {
    post = async config => { complete(config); throw failure(config); };
    await mount(); await prepare(); await click('Confirm Receive Goods');
    expect(posts()).toHaveLength(1); expect(content()).toContain('already recorded');
    expect(stored.has(key)).toBe(false); expect(onReceived).toHaveBeenCalledTimes(1);
  });
  it('preserves conflicting IDs and disallows editing', async () => {
    post = async config => { throw failure(config, 409); };
    await mount(); await prepare(); await click('Confirm Receive Goods');
    expect(content()).toContain('Request ID conflict'); expect(stored.has(key)).toBe(true);
    expect(buttons('Edit rejected receipt')).toHaveLength(0);
  });
  it('permits editing a definite initial rejection after GET verifies no completed receipt', async () => {
    post = async config => { throw failure(config, 400); };
    await mount(); await prepare(); await click('Confirm Receive Goods'); await click('Edit rejected receipt');
    expect(stored.has(key)).toBe(false); expect(buttons('Review receipt')).toHaveLength(1);
  });
  it('never discards an uncertain operation even if a later retry is rejected', async () => {
    post = async config => { throw failure(config); }; await mount(); await prepare(); await click('Confirm Receive Goods');
    const original = posts()[0].data;
    post = async config => { throw failure(config, 400); }; await click('Retry same receipt');
    expect(posts()[1].data).toBe(original); expect(buttons('Edit rejected receipt')).toHaveLength(0);
    expect(JSON.parse(stored.get(key)!).uncertainEver).toBe(true);
  });
  it('aborts on a tenant switch, retains the pending request and hides prior tenant data', async () => {
    let config!: InternalAxiosRequestConfig; let finish!: () => void;
    post = row => { config = row; return new Promise(resolve => { finish = () => resolve(complete(row)); }); };
    await mount(); await prepare(); await click('Confirm Receive Goods');
    session = { ...session, company: { id: 'tenant-b', currency: 'AED' }, user: { id: 'user-b', companyId: 'tenant-b', permissions } };
    await act(async () => renderer!.update(page()));
    expect(config.signal?.aborted).toBe(true); expect(content()).not.toContain('Fixture Supplier');
    expect(JSON.parse(stored.get(key)!).uncertainEver).toBe(true);
    await act(async () => finish()); await flush(); expect(onReceived).not.toHaveBeenCalled(); expect(stored.has(key)).toBe(true);
  });
  it('remounts on user/permission changes and makes pending retry unavailable without write access', async () => {
    post = async config => { throw failure(config); }; await mount(); await prepare(); await click('Confirm Receive Goods');
    session.user.permissions = ['purchase_orders.read', 'inventory.read'];
    await act(async () => renderer!.update(page())); await flush();
    expect(buttons('Retry same receipt')).toHaveLength(0); expect(stored.has(key)).toBe(true);
    session.user = { ...session.user, id: 'different-user' };
    await act(async () => renderer!.update(page())); await flush(); expect(content()).not.toContain('Request reference:');
  });
  it('shows loading, GET permission errors and retry without mutation', async () => {
    const adapter = apiClient.defaults.adapter as any;
    apiClient.defaults.adapter = async config => { if (config.url?.endsWith('/receipts')) throw failure(config, 403); return adapter(config); };
    await mount(); expect(content()).toContain('unavailable for your permissions');
    apiClient.defaults.adapter = adapter; await click('Retry receiving data'); expect(content()).toContain('No goods receipts'); expect(posts()).toHaveLength(0);
  });
  it('fails closed if durable storage or browser coordination is unavailable', async () => {
    await mount(); await click('Receive Goods'); await input('Receiving warehouse', 'wh-a'); await input('Receive quantity for SKU-001', '1');
    vi.stubGlobal('navigator', {}); await click('Review receipt'); expect(content()).toContain('coordination is unavailable');
    expect(posts()).toHaveLength(0); expect(stored.has(key)).toBe(false);
  });
  it('does not POST when protected operation storage cannot be written', async () => {
    await mount(); await click('Receive Goods'); await input('Receiving warehouse', 'wh-a'); await input('Receive quantity for SKU-001', '1');
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('Storage unavailable'); } });
    await click('Review receipt'); expect(content()).toContain('Storage unavailable'); expect(posts()).toHaveLength(0);
  });
  it('renders a loading state until the receipt summary resolves', async () => {
    const adapter = apiClient.defaults.adapter as any; let resolve!: () => void;
    apiClient.defaults.adapter = config => config.url?.endsWith('/receipts') ? new Promise(done => {
      resolve = () => done(response(config, summary));
    }) : adapter(config);
    await mount(); expect(content()).toContain('Loading receiving quantities'); expect(buttons('Receive Goods')).toHaveLength(0);
    await act(async () => resolve()); await flush(); expect(buttons('Receive Goods')).toHaveLength(1);
  });
  it('rejects a mismatched completion response and retains the request for investigation', async () => {
    post = async config => {
      const result = complete(config); summary.receipts = []; summary.lines[0].receivedQuantity = '0.0000'; summary.lines[0].remainingQuantity = '2.0000';
      result.data.data.receipt.warehouseId = 'wrong-warehouse'; return result;
    };
    await mount(); await prepare(); await click('Confirm Receive Goods');
    expect(stored.has(key)).toBe(true); expect(onReceived).not.toHaveBeenCalled(); expect(buttons('Retry same receipt')).toHaveLength(1);
  });
  it('rejects a cross-tenant GRN response before rendering its history', async () => {
    summary.receipts = [{ id: 'other-grn', companyId: 'tenant-b', purchaseOrderId: 'po-a', grnNumber: 'PRIVATE-GRN', lines: [] }];
    await mount(); expect(content()).not.toContain('PRIVATE-GRN'); expect(content()).toContain('could not be verified'); expect(posts()).toHaveLength(0);
  });
  it('uses AED and exact decimal strings without floating point conversion', async () => {
    order.currency = 'AED'; summary.currency = 'AED'; summary.lines[0].unitCost = '99999999999.9999';
    await mount(); await prepare(); expect(content()).toContain('AED 99999999999.9999');
    expect(JSON.parse(stored.get(key)!).payload.lines[0].unitCost).toBe('99999999999.9999');
  });
  it('connects the Purchasing details modal and refreshes PO, inventory and dashboard after confirmation', async () => {
    order = { ...order, supplierId: 'supplier-a', orderDate: '2026-10-13', subtotal: '18.25', discountAmount: '0', totalAmount: '18.25',
      supplier: { id: 'supplier-a', name: 'Fixture Supplier', supplierCode: 'SUP-001' }, lines: [] };
    const adapter = apiClient.defaults.adapter as any;
    apiClient.defaults.adapter = async config => {
      if (config.url === '/purchase-orders' || config.url === '/purchase-orders/po-a' || config.url === '/inventory') {
        requests.push(config);
        return response(config, config.url === '/purchase-orders' ? [{ ...order, status: summary.status }]
          : config.url === '/inventory' ? [] : { ...order, status: summary.status });
      }
      return adapter(config);
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const changed = vi.fn(); window.addEventListener(INVENTORY_CHANGED, changed);
    const workspace = () => React.createElement(MemoryRouter, { initialEntries: ['/purchases'], future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      React.createElement(QueryClientProvider, { client }, React.createElement(Purchases)));
    await act(async () => { renderer = create(workspace()); });
    await flush();
    await act(async () => renderer!.root.findByProps({ title: 'View PO Details' }).props.onClick()); await flush();
    await prepare(); await click('Confirm Receive Goods');
    expect(posts()).toHaveLength(1); expect(content()).toContain('GRN-001');
    expect(requests.filter(row => row.url === '/purchase-orders/po-a')).toHaveLength(2);
    expect(requests.filter(row => row.url === '/purchase-orders')).toHaveLength(2);
    expect(requests.some(row => row.url === '/inventory')).toBe(true);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['customer-dashboard', 'tenant-a'] });
    expect(changed).toHaveBeenCalledTimes(1);
    session.company = { id: 'tenant-b', currency: 'AED' }; session.user = { ...session.user, id: 'user-b', companyId: 'tenant-b' };
    await act(async () => renderer!.update(workspace())); await flush();
    expect(content()).not.toContain('GRN-001'); expect(buttons('Receive Goods')).toHaveLength(0);
    client.clear();
  });
});
