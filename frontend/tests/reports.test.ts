import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Reports } from '../src/pages/modules/Reports';
import { ReportService } from '../src/services/report.service';

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  toast: vi.fn(),
  sales: vi.fn(),
  purchasing: vi.fn(),
  inventory: vi.fn(),
  tax: vi.fn(),
  download: vi.fn(),
}));

vi.mock('../src/context/AuthContext', () => ({ useAuth: m.auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: m.toast }) }));
vi.mock('../src/services/report.service', () => ({
  ReportService: {
    getSalesReport: m.sales,
    getPurchasingReport: m.purchasing,
    getInventoryReport: m.inventory,
    getTaxSummaryReport: m.tax,
    downloadCsv: m.download,
  },
}));

let renderer: ReactTestRenderer | undefined;
const element = () =>
  React.createElement(
    MemoryRouter,
    { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
    React.createElement(Reports)
  );
const flush = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
async function mount() {
  await act(async () => {
    renderer = create(element());
  });
  await flush();
}
const content = () => JSON.stringify(renderer!.toJSON());

function nodeHasText(node: any, text: string): boolean {
  if (!node) return false;
  if (typeof node === 'string') return node.includes(text);
  if (Array.isArray(node)) return node.some((child) => nodeHasText(child, text));
  if (node.children) return nodeHasText(node.children, text);
  return false;
}

describe('Reports page unit tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.auth.mockReturnValue({
      company: { id: 'company-a', name: 'Jaazex Corp', currency: 'INR' },
      user: { id: 'user-a', fullName: 'Tester', role: 'COMPANY_ADMIN', permissions: ['reports.read', 'invoices.read', 'payments.read', 'tax.read', 'purchase_orders.read', 'inventory.read', 'expenses.read'] },
    });
    m.sales.mockResolvedValue({
      success: true,
      data: {
        currency: 'INR',
        summary: {
          totalInvoices: 1,
          totalNetSales: '500.00',
          totalTax: '90.00',
          totalGross: '590.00',
          totalPaid: '590.00',
          totalOutstanding: '0.00',
        },
        data: [
          {
            id: 'inv-1',
            invoiceNumber: 'INV-2026-0001',
            invoiceDate: '2026-10-21',
            dueDate: '2026-10-31',
            customerName: 'Acme International',
            customerCode: 'CUST-001',
            status: 'PAID',
            subtotal: '500.00',
            totalTax: '90.00',
            totalAmount: '590.00',
            paidAmount: '590.00',
            balanceAmount: '0.00',
            paymentCount: 1,
          },
        ],
        meta: { page: 1, limit: 20, totalCount: 1, totalPages: 1 },
      },
    });
  });

  it('renders report navigation tabs and loads real sales report by default', async () => {
    await mount();
    expect(content()).toContain('Operational Reports & Exports');
    expect(content()).toContain('Sales Invoices');
    expect(content()).toContain('Purchasing & Supply');
    expect(content()).toContain('Inventory & Stock');
    expect(content()).toContain('Tax Engine Summary');
    expect(content()).toContain('INV-2026-0001');
    expect(content()).toContain('Acme International');
    expect(m.sales).toHaveBeenCalled();
  });

  it('shows pending migration notice when selecting Expenses tab', async () => {
    await mount();
    const buttons = renderer!.root.findAllByType('button');
    const expensesTab = buttons.find((b) => nodeHasText(b, 'Expenses (Pending Migration)'));
    expect(expensesTab).toBeDefined();

    await act(async () => {
      expensesTab!.props.onClick();
    });
    await flush();

    expect(content()).toContain('Expenses Module Schema Not Yet Applied');
  });

  it('calls downloadCsv on Export CSV button click', async () => {
    await mount();
    const buttons = renderer!.root.findAllByType('button');
    const exportBtn = buttons.find((b) => nodeHasText(b, 'Export CSV'));
    expect(exportBtn).toBeDefined();

    await act(async () => {
      await exportBtn!.props.onClick();
    });
    await flush();

    expect(m.download).toHaveBeenCalledWith(
      'sales',
      expect.any(Object),
      expect.stringMatching(/^sales-report-.*\.csv$/)
    );
  });
  it('does not grant report access from COMPANY_ADMIN role alone', async () => {
    m.auth.mockReturnValue({ company: { id: 'company-a' }, user: { id: 'user-a', role: 'COMPANY_ADMIN', permissions: [] } });
    await mount();
    expect(content()).toContain('You do not have permission');
    expect(m.sales).not.toHaveBeenCalled(); expect(m.download).not.toHaveBeenCalled();
  });
  it('shows only the permitted tax report and does not request sales/payment data', async () => {
    m.auth.mockReturnValue({ company: { id: 'company-a' }, user: { id: 'user-a', role: 'EMPLOYEE', permissions: ['reports.read', 'invoices.read', 'tax.read'] } });
    m.tax.mockResolvedValue({ success: true, data: { data: [], summary: {}, meta: {}, currency: 'INR' } });
    await mount();
    expect(content()).toContain('Tax Engine Summary'); expect(content()).not.toContain('Sales Invoices');
    expect(m.tax).toHaveBeenCalled(); expect(m.sales).not.toHaveBeenCalled();
  });
  it('shows a permission message on an API 403', async () => {
    m.sales.mockRejectedValueOnce({ response: { status: 403 } });
    await mount(); expect(content()).toContain('You do not have permission to access this report.');
  });
  it('removes loaded report data and export access when effective permissions are revoked', async () => {
    await mount();
    m.auth.mockReturnValue({ company: { id: 'company-a' }, user: { id: 'user-a', role: 'EMPLOYEE', permissions: [] } });
    await act(async () => renderer!.update(element()));
    expect(content()).toContain('You do not have permission'); expect(content()).not.toContain('Export CSV');
    expect(m.download).not.toHaveBeenCalled();
  });
});

