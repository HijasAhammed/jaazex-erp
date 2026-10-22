import React from 'react';
import { act, create, ReactTestRenderer, ReactTestRendererJSON } from 'react-test-renderer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dashboard } from '../src/pages/Dashboard';
import { apiClient, tokenStorage } from '../src/services/api';
import { DashboardService } from '../src/services/dashboard.service';
import { formatFinancialCurrency, salesBarHeight } from '../src/utils/financial-format';

const { useAuthMock } = vi.hoisted(() => ({ useAuthMock: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: useAuthMock }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

// All records are synthetic HTTP responses; these tests never contact PostgreSQL or a server.
const originalAdapter = apiClient.defaults.adapter;
let renderer: ReactTestRenderer;
let client: QueryClient;
let session: ReturnType<typeof makeSession>;
let requests: InternalAxiosRequestConfig[];

function makeSession(companyId = 'fixture-company-a', userId = 'fixture-user-a', currency = 'INR') {
  return { isAuthenticated: true, isLoading: false,
    user: { id: userId, companyId, fullName: userId, permissions: ['customers.read', 'products.read', 'inventory.read', 'invoices.read', 'payments.read'] },
    company: { id: companyId, companyCode: companyId, name: companyId, country: currency === 'AED' ? 'UAE' : 'INDIA', currency } };
}
function storage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
}
function payload(url: string, empty = false, currency = 'INR') {
  if (url === '/customers') return { success: true, data: empty ? [] : [{ id: 'fixture-customer' }], meta: { total: empty ? 0 : 71 } };
  if (url === '/products') return { success: true, data: empty ? [] : [{ id: 'fixture-product' }], meta: { total: empty ? 0 : 83 } };
  if (url === '/inventory') return { success: true, data: [], metrics: {
    totalItems: empty ? 0 : 7, healthyCount: empty ? 0 : 4, lowStockCount: empty ? 0 : 2,
    outOfStockCount: empty ? 0 : 1, warehouseCount: empty ? 0 : 3, totalInventoryValue: empty ? 0 : 1234.5,
  } };
  if (url === '/dashboard/financial-summary') return {
    success: true,
    data: {
      currency,
      timezone: currency === 'AED' ? 'Asia/Dubai' : 'Asia/Kolkata',
      asOf: '2026-10-12T12:00:00.000Z',
      reportingPeriod: { year: 2026, startDate: currency === 'AED' ? '2025-12-31T20:00:00.000Z' : '2025-12-31T18:30:00.000Z', endDate: currency === 'AED' ? '2026-12-31T20:00:00.000Z' : '2026-12-31T18:30:00.000Z' },
      invoicedSales: {
        netSales: empty ? '0.00' : '450000.00',
        tax: empty ? '0.00' : '81000.00',
        gross: empty ? '0.00' : '531000.00',
        invoiceCount: empty ? 0 : 15,
      },
      accountsReceivable: {
        totalOutstanding: empty ? '0.00' : '125000.00',
        current: empty ? '0.00' : '95000.00',
        overdue: empty ? '0.00' : '30000.00',
        invoiceCount: empty ? 0 : 5,
      },
      monthlySales: [
        { month: 1, monthName: 'Jan', netSales: empty ? '0.00' : '35000.00', tax: empty ? '0.00' : '6300.00', gross: empty ? '0.00' : '41300.00', invoiceCount: empty ? 0 : 2 },
        { month: 2, monthName: 'Feb', netSales: empty ? '0.00' : '42000.00', tax: empty ? '0.00' : '7560.00', gross: empty ? '0.00' : '49560.00', invoiceCount: empty ? 0 : 2 },
        { month: 3, monthName: 'Mar', netSales: empty ? '0.00' : '50000.00', tax: empty ? '0.00' : '9000.00', gross: empty ? '0.00' : '59000.00', invoiceCount: empty ? 0 : 3 },
        { month: 4, monthName: 'Apr', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 5, monthName: 'May', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 6, monthName: 'Jun', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 7, monthName: 'Jul', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 8, monthName: 'Aug', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 9, monthName: 'Sep', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 10, monthName: 'Oct', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 11, monthName: 'Nov', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
        { month: 12, monthName: 'Dec', netSales: '0.00', tax: '0.00', gross: '0.00', invoiceCount: 0 },
      ],
      invoiceStatusDistribution: {
        DRAFT: empty ? 0 : 1,
        FINALIZED: empty ? 0 : 4,
        PARTIALLY_PAID: empty ? 0 : 2,
        PAID: empty ? 0 : 8,
        CANCELLED: empty ? 0 : 1,
        total: empty ? 0 : 16,
      },
      overdueCount: empty ? 0 : 2,
      accountsPayable: { available: false, amount: null },
    },
  };
  return { success: true, data: empty ? [] : Array.from({ length: 5 }, (_, index) => ({
    id: `fixture-invoice-${index}`, invoiceNumber: `FIXTURE-NEWEST-${index}`, customer: { name: 'Fixture Customer' },
    totalAmount: '125.50', status: 'FINALIZED', computedStatus: index === 0 ? 'OVERDUE' : 'FINALIZED', dueDate: '2026-10-01T00:00:00.000Z',
  })) };
}
function response(config: InternalAxiosRequestConfig, data = payload(config.url!, false, session?.company?.currency)) {
  return { status: 200, statusText: 'OK', headers: {}, config, data };
}
function text(node: ReactTestRendererJSON | ReactTestRendererJSON[] | string | null): string {
  if (typeof node === 'string') return node;
  if (!node) return '';
  if (Array.isArray(node)) return node.map(text).join(' ');
  return (node.children || []).map(text).join('');
}
async function flush() {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
}
async function mount() {
  await act(async () => { renderer = create(React.createElement(QueryClientProvider, { client }, React.createElement(Dashboard))); });
}
async function rerender() {
  await act(async () => { renderer.update(React.createElement(QueryClientProvider, { client }, React.createElement(Dashboard))); });
}

beforeEach(() => {
  session = makeSession(); requests = [];
  useAuthMock.mockReset();
  useAuthMock.mockImplementation(() => session);
  vi.stubGlobal('localStorage', storage()); vi.stubGlobal('sessionStorage', storage());
  tokenStorage.setTokens('mock-dashboard-access', 'mock-dashboard-refresh');
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  apiClient.defaults.adapter = async config => { requests.push(config); return response(config); };
});
afterEach(async () => {
  if (renderer) await act(async () => { renderer.unmount(); });
  client.clear(); apiClient.defaults.adapter = originalAdapter; vi.unstubAllGlobals(); vi.clearAllMocks();
});

describe('Real customer dashboard (isolated mocked HTTP)', () => {
  it.each(['INR', 'AED'])('renders annual net sales, all-year receivables and year-scoped statuses in %s', async currency => {
    session = makeSession('fixture-company-a', 'fixture-user-a', currency);
    await mount(); await flush();
    const content = text(renderer.toJSON());
    expect(content).toContain(formatFinancialCurrency('450000.00', currency));
    expect(content).toContain(formatFinancialCurrency('125000.00', currency));
    expect(content).toContain(`2 overdue (${formatFinancialCurrency('30000.00', currency)})`);
    expect(content).toContain('Reporting Year 2026 (excl. tax)');
    expect(content).toContain('Invoice records for 2026');
    expect(content).toContain('Overdue Invoices (all years)');
    const bars = renderer.root.findAll(node => node.props.tabIndex === 0 && node.props.title);
    expect(bars).toHaveLength(12);
    expect(bars[0].props.title).toContain(formatFinancialCurrency('35000.00', currency));
    expect(bars[3].props.title).toContain(formatFinancialCurrency('0.00', currency));
    expect(content).not.toContain(formatFinancialCurrency('531000.00', currency));
    const summaryRequest = requests.find(request => request.url === '/dashboard/financial-summary')!;
    expect(summaryRequest.params).toBeUndefined();
  });

  it('shows financial loading and honest empty chart states', async () => {
    let resolve!: () => void;
    apiClient.defaults.adapter = config => config.url === '/dashboard/financial-summary'
      ? new Promise(done => { resolve = () => done(response(config, payload(config.url!, true))); })
      : Promise.resolve(response(config));
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('Loading invoiced sales');
    expect(text(renderer.toJSON())).toContain('Loading monthly sales chart');
    await act(async () => { resolve(); });
    await flush();
    expect(text(renderer.toJSON())).toContain('No invoiced sales recorded for 2026');
    expect(text(renderer.toJSON())).toContain('No invoices recorded yet');
    expect(text(renderer.toJSON())).toContain('0 overdue invoices');
  });

  it.each([403, 500])('handles financial HTTP %s without fabricated totals and retries only the summary', async status => {
    let failed = true;
    apiClient.defaults.adapter = async config => {
      requests.push(config);
      if (config.url === '/dashboard/financial-summary' && failed) throw new AxiosError('Fixture failure', 'ERR_BAD_RESPONSE', config, undefined,
        { status, statusText: 'Failure', headers: {}, config, data: { success: false, error: { code: 'FINANCIAL_INTEGRITY_ERROR' } } });
      return response(config);
    };
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('Invoiced sales could not be loaded');
    expect(text(renderer.toJSON())).not.toContain('No invoiced sales recorded');
    expect(text(renderer.toJSON())).toContain('FIXTURE-NEWEST-0');
    if (status === 403) expect(text(renderer.toJSON())).toContain('Unavailable for your permissions or subscription');
    failed = false;
    await act(async () => { renderer.root.findByProps({ 'aria-label': 'Retry invoiced sales' }).props.onClick(); });
    await flush();
    expect(text(renderer.toJSON())).toContain(formatFinancialCurrency('450000.00', 'INR'));
    expect(requests.filter(request => request.url === '/dashboard/financial-summary')).toHaveLength(2);
    expect(requests.filter(request => request.url === '/invoices')).toHaveLength(1);
  });

  it('hides previous financial totals when a background refresh fails', async () => {
    await mount(); await flush();
    apiClient.defaults.adapter = async config => { throw new AxiosError('Fixture offline', 'ERR_NETWORK', config); };
    await act(async () => { await client.invalidateQueries({ queryKey: ['customer-dashboard'] }); });
    await flush();
    expect(text(renderer.toJSON())).not.toContain(formatFinancialCurrency('450000.00', 'INR'));
    expect(text(renderer.toJSON())).not.toContain('16 Total');
    expect(text(renderer.toJSON())).toContain('Monthly sales chart could not be loaded');
  });

  it('preserves large decimal strings and exact cents in cards and monthly tooltips', async () => {
    const amount = '9007199254740993.01';
    apiClient.defaults.adapter = async config => {
      const data = payload(config.url!);
      if (config.url === '/dashboard/financial-summary') {
        const summary = data.data as any;
        summary.invoicedSales.netSales = amount;
        summary.monthlySales[0].netSales = amount;
      }
      return response(config, data);
    };
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('9,00,71,99,25,47,40,993.01');
    expect(renderer.root.findAll(node => typeof node.props.title === 'string' && node.props.title.includes('9,00,71,99,25,47,40,993.01'))).toHaveLength(1);
    expect(formatFinancialCurrency(amount, 'AED')).toBe('AED 9,007,199,254,740,993.01');
    expect(salesBarHeight(amount, 900719925474099301n)).toBe(100);
    expect(salesBarHeight('0.00', 0n)).toBe(0);
  });

  it.each(['decimal', 'months', 'duplicate-month', 'date', 'currency', 'payable', 'count', 'envelope'])('rejects malformed financial %s responses instead of showing zero', async kind => {
    apiClient.defaults.adapter = async config => {
      const data = payload(config.url!);
      const summary = data.data as any;
      if (kind === 'decimal') summary.invoicedSales.netSales = 450000;
      if (kind === 'months') summary.monthlySales.pop();
      if (kind === 'duplicate-month') summary.monthlySales[1].month = 1;
      if (kind === 'date') delete summary.reportingPeriod.startDate;
      if (kind === 'currency') summary.currency = 'AED';
      if (kind === 'payable') summary.accountsPayable.available = true;
      if (kind === 'count') summary.invoiceStatusDistribution.total = -1;
      if (kind === 'envelope') data.success = false;
      return response(config, data);
    };
    await expect(DashboardService.financialSummary(new AbortController().signal, 'INR')).rejects.toThrow();
  });

  it('shows loading without fake counts or invoices while requests are pending', async () => {
    apiClient.defaults.adapter = config => { requests.push(config); return new Promise(() => {}); };
    await mount();
    expect(text(renderer.toJSON())).toContain('Loading active customers');
    expect(text(renderer.toJSON())).toContain('Loading recent invoices');
    expect(renderer.root.findAllByProps({ role: 'status' }).length).toBeGreaterThan(0);
    expect(text(renderer.toJSON())).not.toContain('FIXTURE-NEWEST');
  });

  it('uses active metadata totals, all inventory metrics, and exactly five newest invoice rows', async () => {
    await mount(); await flush();
    const content = text(renderer.toJSON());
    expect(content).toContain('71'); expect(content).toContain('83');
    expect(content).toContain('Stock records'); expect(content).toContain('Out-of-stock records');
    expect(content).toContain('Active warehouses'); expect(content).toContain('1,234.50');
    expect(content).toContain('multiple stock records'); expect(content).toContain('overdue');
    expect(renderer.root.findAllByType('tbody')[0].findAllByType('tr')).toHaveLength(5);
    expect(requests.map(request => request.url).sort()).toEqual(['/customers', '/dashboard/financial-summary', '/inventory', '/invoices', '/products']);
    for (const request of requests) {
      expect(request.method).toBe('get'); expect(request.headers.Authorization).toBe('Bearer mock-dashboard-access');
      expect(request.params || {}).not.toHaveProperty('companyId'); expect(request.signal).toBeDefined();
    }
    expect(requests.find(request => request.url === '/customers')?.params).toEqual({ status: 'ACTIVE', page: 1, limit: 1 });
    expect(requests.find(request => request.url === '/products')?.params).toEqual({ status: 'ACTIVE', page: 1, limit: 1 });
    expect(requests.find(request => request.url === '/invoices')?.params).toEqual({ page: 1, limit: 5 });
    expect(content.indexOf('FIXTURE-NEWEST-0')).toBeLessThan(content.indexOf('FIXTURE-NEWEST-4'));
  });

  it('shows honest zero and empty states for a new company', async () => {
    apiClient.defaults.adapter = async config => response(config, payload(config.url!, true));
    await mount(); await flush();
    const content = text(renderer.toJSON());
    expect(content).toContain('No active customers yet'); expect(content).toContain('No active products yet');
    expect(content).toContain('No stock records yet'); expect(content).toContain('No invoices yet for this company');
    expect(renderer.root.findAllByProps({ role: 'alert' })).toHaveLength(0);
  });

  it('loads an empty tenant when the login/profile response omits user.companyId', async () => {
    const { companyId: _companyId, ...profileUser } = session.user;
    useAuthMock.mockReturnValue({ ...session, user: profileUser });
    apiClient.defaults.adapter = async config => { requests.push(config); return response(config, payload(config.url!, true)); };
    await mount(); await flush();
    expect(text(renderer.toJSON())).not.toContain('Loading workspace');
    expect(text(renderer.toJSON())).toContain('No invoices yet for this company');
    expect(requests).toHaveLength(5);
  });

  it('shows an error instead of zero/empty data and retries the failed section only', async () => {
    let failed = true;
    apiClient.defaults.adapter = async config => {
      requests.push(config);
      if (config.url === '/customers' && failed) throw new AxiosError('Fixture offline', 'ERR_NETWORK', config);
      return response(config);
    };
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('Active customers could not be loaded');
    expect(text(renderer.toJSON())).not.toContain('No active customers yet');
    expect(text(renderer.toJSON())).toContain('FIXTURE-NEWEST-0');
    failed = false;
    await act(async () => { renderer.root.findByProps({ 'aria-label': 'Retry active customers' }).props.onClick(); });
    await flush();
    expect(text(renderer.toJSON())).not.toContain('could not be loaded');
    expect(text(renderer.toJSON())).toContain('71');
    expect(requests.filter(request => request.url === '/customers')).toHaveLength(2);
    expect(requests.filter(request => request.url === '/invoices')).toHaveLength(1);
  });

  it('preserves backend permission/module denials and does not fall back to demo data', async () => {
    apiClient.defaults.adapter = async config => {
      if (config.url === '/inventory') throw new AxiosError('Fixture denied', 'ERR_BAD_REQUEST', config, undefined,
        { status: 403, statusText: 'Forbidden', headers: {}, config, data: { error: { code: 'MODULE_DISABLED' } } });
      return response(config);
    };
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('Unavailable for your permissions or subscription');
    expect(text(renderer.toJSON())).not.toContain('No stock records yet');
    expect(text(renderer.toJSON())).toContain('71');
  });

  it.each([
    ['/products', 'Active products'],
    ['/inventory', 'Inventory summary'],
    ['/invoices', 'Recent invoices'],
  ])('distinguishes a failed %s request from empty data and supports retry', async (url, label) => {
    let failed = true;
    apiClient.defaults.adapter = async config => {
      if (config.url === url && failed) throw new AxiosError('Fixture offline', 'ERR_NETWORK', config);
      return response(config, payload(config.url!, true));
    };
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain(`${label} could not be loaded`);
    if (url === '/invoices') expect(text(renderer.toJSON())).not.toContain('No invoices yet');
    if (url === '/inventory') expect(text(renderer.toJSON())).not.toContain('No stock records yet');
    failed = false;
    await act(async () => { renderer.root.findByProps({ 'aria-label': `Retry ${label.toLowerCase()}` }).props.onClick(); });
    await flush();
    expect(renderer.root.findAllByProps({ role: 'alert' })).toHaveLength(0);
    expect(text(renderer.toJSON())).toContain('No invoices yet for this company');
  });

  it('does not request business data while authentication is still loading', async () => {
    session = { ...session, isLoading: true };
    await mount(); await flush();
    expect(requests).toHaveLength(0);
    expect(text(renderer.toJSON())).toContain('Loading workspace');
    session = makeSession(); await rerender(); await flush();
    expect(requests).toHaveLength(5);
    expect(text(renderer.toJSON())).toContain('FIXTURE-NEWEST-0');
  });

  it('rejects missing pagination totals instead of substituting the page length', async () => {
    apiClient.defaults.adapter = async config => response(config, config.url === '/products' ? { success: true, data: [{ id: 'fixture-only-row' }] } : payload(config.url!));
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('Active products could not be loaded');
    expect(text(renderer.toJSON())).not.toContain('No active products yet');
  });

  it('shows annual net sales and keeps payable/activity unavailable without fabricated growth', async () => {
    await mount(); await flush();
    const content = text(renderer.toJSON());
    expect(content).toContain('Invoiced Sales \u2014 This Year'); expect(content).toContain('Accounts Receivable');
    expect(content).toContain('Accounts Payable'); expect(content).toContain('Unavailable');
    expect(content).toContain('Activity history is not available');
    expect(content).toContain('Growth comparisons are not available yet'); expect(content).not.toContain('FY 2026-2027');
    expect(content).not.toContain('RLS Tenant Isolated'); expect(content).not.toContain('View full security audit matrix');
  });

  it.each(['company', 'user'])('immediately clears data and blocks late responses when the authenticated %s changes', async change => {
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('FIXTURE-NEWEST-0');
    const pending: Array<{ config: InternalAxiosRequestConfig; resolve: (value: ReturnType<typeof response>) => void }> = [];
    apiClient.defaults.adapter = config => new Promise(resolve => { pending.push({ config, resolve }); });
    session = change === 'company' ? makeSession('fixture-company-b', 'fixture-user-b', 'AED') : makeSession('fixture-company-a', 'fixture-user-b');
    await rerender();
    expect(text(renderer.toJSON())).not.toContain('FIXTURE-NEWEST');
    expect(text(renderer.toJSON())).not.toContain(formatFinancialCurrency('450000.00', 'INR'));
    expect(text(renderer.toJSON())).toContain('Loading invoiced sales');
    expect(text(renderer.toJSON())).toContain('Loading recent invoices');
    session = makeSession('fixture-company-c', 'fixture-user-c', 'AED');
    apiClient.defaults.adapter = async config => response(config, payload(config.url!, true, session.company.currency));
    await rerender(); await flush();
    await act(async () => { pending.forEach(({ config, resolve }) => resolve(response(config))); });
    await flush();
    expect(text(renderer.toJSON())).not.toContain('FIXTURE-NEWEST');
    expect(text(renderer.toJSON())).toContain('No invoices yet for this company');
    expect(pending.every(({ config }) => config.signal?.aborted)).toBe(true);
    expect(text(renderer.toJSON())).toContain('AED 0.00');
    expect(text(renderer.toJSON())).toContain('No invoiced sales recorded for 2026');
    expect(text(renderer.toJSON())).not.toContain('16 Total');
    expect(client.getQueryCache().getAll().every(query => query.queryKey[1] === 'fixture-company-c')).toBe(true);
  });

  it('clears data and issues no requests while signed out or the company/user context is inconsistent', async () => {
    await mount(); await flush(); const count = requests.length;
    session = { ...session, isAuthenticated: false };
    await rerender();
    expect(text(renderer.toJSON())).not.toContain('FIXTURE-NEWEST'); expect(requests).toHaveLength(count);
    session = { ...makeSession(), user: { ...makeSession().user, companyId: 'fixture-other-company' } };
    await rerender(); await flush();
    expect(text(renderer.toJSON())).toContain('Workspace could not be loaded');
    expect(renderer.root.findAllByProps({ role: 'status' })).toHaveLength(0);
    expect(requests).toHaveLength(count);
  });

  it('discards financial data when permissions change and preserves the backend denial', async () => {
    await mount(); await flush();
    session = { ...session, user: { ...session.user, permissions: ['customers.read'] } };
    apiClient.defaults.adapter = async config => {
      if (config.url === '/dashboard/financial-summary') throw new AxiosError('Fixture denied', 'ERR_BAD_REQUEST', config, undefined,
        { status: 403, statusText: 'Forbidden', headers: {}, config, data: { success: false } });
      return response(config);
    };
    await rerender();
    expect(text(renderer.toJSON())).not.toContain(formatFinancialCurrency('450000.00', 'INR'));
    await flush();
    expect(text(renderer.toJSON())).toContain('Unavailable for your permissions or subscription');
    expect(text(renderer.toJSON())).not.toContain('16 Total');
  });

  it('offers profile recovery for settled invalid context without starting dashboard requests', async () => {
    const refreshProfile = vi.fn();
    useAuthMock.mockReturnValue({ ...session, company: null, refreshProfile });
    await mount(); await flush();
    expect(text(renderer.toJSON())).toContain('Workspace could not be loaded');
    expect(requests).toHaveLength(0);
    const button = renderer.root.findAllByType('button').find(item => item.children.includes('Refresh profile'))!;
    await act(async () => { button.props.onClick(); });
    expect(refreshProfile).toHaveBeenCalledOnce();
  });

  it('refetches after sign-out and sign-in to the same account instead of restoring cached business data', async () => {
    await mount(); await flush();
    session = { ...session, isAuthenticated: false }; await rerender();
    expect(client.getQueryCache().getAll().every(query => query.state.data === undefined)).toBe(true);
    apiClient.defaults.adapter = config => new Promise(resolve => {
      setTimeout(() => resolve(response(config, payload(config.url!, true))), 10);
    });
    session = makeSession(); await rerender();
    expect(text(renderer.toJSON())).not.toContain('FIXTURE-NEWEST');
    // Wait for the visible result rather than assuming one 25 ms tick is enough
    // when the full frontend suite is running concurrently.
    await vi.waitFor(async () => {
      await flush();
      expect(text(renderer.toJSON())).toContain('No invoices yet for this company');
    });
    expect(text(renderer.toJSON())).not.toContain('FIXTURE-NEWEST');
    expect(text(renderer.toJSON())).toContain('No invoices yet for this company');
  });
});

it('renders verified AP without changing sales/AR or treating unavailable AP as zero',async()=>{const base=apiClient.defaults.adapter as any;session.user.permissions.push('supplier_invoices.read','supplier_payments.read');useAuthMock.mockReturnValue(session);apiClient.defaults.adapter=async config=>{const result=await base(config);if(config.url==='/dashboard/financial-summary')result.data.data.accountsPayable={available:true,amount:'98765.43',overdue:'123.45'};return result;};await mount();await flush();const content=text(renderer.toJSON());expect(content).toContain('98,765.43');expect(content).toContain('123.45');expect(content).toContain('Invoiced Sales');});
