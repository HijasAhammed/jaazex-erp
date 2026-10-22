import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { InvoiceDetails } from '../src/components/InvoiceDetails';
import { apiClient } from '../src/services/api';

// All invoice/warehouse records are synthetic HTTP responses, never live records.
const originalAdapter = apiClient.defaults.adapter;
let renderer: ReactTestRenderer | undefined;
let requests: InternalAxiosRequestConfig[];
let data: ReturnType<typeof invoice>;
function invoice() { return { id: 'draft-a', companyId: 'company-a', status: 'DRAFT', invoiceNumber: 'TEST-DRAFT',
  currency: 'INR', warehouseId: null as string | null, warehouse: null as null | { name: string; warehouseCode: string },
  customer: { name: 'Synthetic Customer' }, invoiceDate: '2026-10-13', dueDate: '2026-11-13',
  subtotal: '100.00', totalTax: '18.00', totalAmount: '118.00', paidAmount: '0.00', balanceAmount: '118.00', notes: 'Keep me', lines: [],
}; }
const warehouses = [
  { id: 'warehouse-a', companyId: 'company-a', isActive: true, warehouseCode: 'JZX-WH-000001', name: 'Active Store' },
  { id: 'warehouse-inactive', companyId: 'company-a', isActive: false, warehouseCode: 'INACTIVE', name: 'Inactive Store' },
  { id: 'warehouse-b', companyId: 'company-b', isActive: true, warehouseCode: 'OTHER-TENANT', name: 'Other Store' },
];
function response(config: InternalAxiosRequestConfig, payload: unknown) { return { config, status: 200, statusText: 'OK', headers: {}, data: { success: true, data: payload } }; }
async function adapter(config: InternalAxiosRequestConfig) {
  requests.push(config);
  if (config.url === '/warehouses') return response(config, warehouses);
  if (config.method === 'patch') {
    data = { ...data, warehouseId: 'warehouse-a', warehouse: { name: 'Active Store', warehouseCode: 'JZX-WH-000001' } };
  }
  return response(config, data);
}
const root = () => renderer!.root;
async function flush() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); }); }
async function mount(canUpdateWarehouse = true) {
  await act(async () => { renderer = create(React.createElement(InvoiceDetails, {
    invoiceId: 'draft-a', companyId: 'company-a', country: 'INDIA', canUpdateWarehouse, onClose: () => {},
  })); });
  await vi.waitFor(async () => {
    await flush();
    expect(root().findByType('h2').children.join('')).toContain('TEST-DRAFT');
    expect(JSON.stringify(renderer!.toJSON())).not.toContain('Loading active warehouses');
  });
}
async function select(id = 'warehouse-a') { await act(async () => { root().findByType('select').props.onChange({ target: { value: id } }); }); }
function saveButton() { return root().findAllByType('button').find(node => node.children.includes('Save warehouse'))!; }
beforeEach(() => { data = invoice(); requests = []; apiClient.defaults.adapter = adapter;
  vi.stubGlobal('localStorage', { getItem: () => null });
});
afterEach(async () => { if (renderer) await act(async () => renderer!.unmount()); renderer = undefined; apiClient.defaults.adapter = originalAdapter; vi.unstubAllGlobals(); });

describe('Draft invoice warehouse assignment', () => {
  it('offers only active current-tenant warehouses and PATCHes only the selected ID', async () => {
    await mount();
    expect(root().findAllByType('option').map(node => node.props.value)).toEqual(['', 'warehouse-a']);
    expect(requests.find(req => req.url === '/warehouses')?.params).toEqual({ isActive: true });
    const before = { ...data };
    await select(); await act(async () => { saveButton().props.onClick(); }); await flush();
    const writes = requests.filter(req => req.method !== 'get');
    expect(writes).toHaveLength(1);
    expect(writes[0].method).toBe('patch'); expect(writes[0].url).toBe('/invoices/draft-a');
    expect(JSON.parse(writes[0].data)).toEqual({ warehouseId: 'warehouse-a' });
    expect(data).toEqual({ ...before, warehouseId: 'warehouse-a', warehouse: { name: 'Active Store', warehouseCode: 'JZX-WH-000001' } });
    expect(root().findAllByProps({ role: 'status' }).some(node => node.children.includes('Warehouse saved. Invoice remains DRAFT; no stock moved.'))).toBe(true);
    expect(requests.some(req => /finalize|inventory|stock/.test(req.url!))).toBe(false);
  });
  it.each(['FINALIZED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'])('does not offer changes for %s', async status => {
    data.status = status; await mount();
    expect(root().findAllByType('select')).toHaveLength(0);
    expect(requests.some(req => req.url === '/warehouses')).toBe(false);
  });
  it('does not offer warehouse editing without invoice update permission', async () => {
    await mount(false); expect(root().findAllByType('select')).toHaveLength(0);
    expect(requests.every(req => req.method === 'get')).toBe(true);
  });
  it('does not submit a foreign or invalid warehouse selection', async () => {
    await mount(); await select('warehouse-b');
    expect(saveButton().props.disabled).toBe(true);
    await act(async () => { saveButton().props.onClick(); });
    expect(requests.every(req => req.method === 'get')).toBe(true);
  });
  it.each([400, 403, 404])('handles save denial %s without updating invoice data', async status => {
    apiClient.defaults.adapter = async config => {
      if (config.method === 'patch') {
        requests.push(config);
        throw new AxiosError('Synthetic denial', 'ERR_BAD_REQUEST', config, undefined, { config, status, statusText: 'Denied', headers: {}, data: {} });
      }
      return adapter(config);
    };
    await mount(); await select(); await act(async () => { saveButton().props.onClick(); }); await flush();
    expect(root().findByProps({ role: 'alert' }).children.join('')).toContain('Warehouse could not be saved');
    expect(data.warehouseId).toBeNull();
  });
  it('shows an honest empty warehouse state', async () => {
    apiClient.defaults.adapter = async config => config.url === '/warehouses' ? response(config, []) : adapter(config);
    await mount(); expect(root().findAllByType('select')).toHaveLength(0);
    expect(root().findAllByType('p').some(node => node.children.includes('No active warehouses available for this company.'))).toBe(true);
  });
});
