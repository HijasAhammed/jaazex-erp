import { describe, expect, it } from 'vitest';
import { canNavigateTo } from '../src/utils/navigation-permissions';
import { isReportPayload } from '../src/utils/report-payload';

describe('beta module safety', () => {
  it('never treats COMPANY_ADMIN as automatically granted expenses.read or reports.read', () => {
    const user = { role: 'COMPANY_ADMIN', permissions: ['customers.read', 'invoices.read'] };
    expect(canNavigateTo(user, 'expenses.read')).toBe(false);
    expect(canNavigateTo(user, 'reports.read')).toBe(false);
    expect(canNavigateTo(user, 'customers.read')).toBe(true);
  });
  it('only shows permissioned navigation to appropriately granted users', () => {
    expect(canNavigateTo({ role: 'STAFF', permissions: ['expenses.read'] }, 'expenses.read')).toBe(true);
    expect(canNavigateTo({ role: 'STAFF', permissions: [] }, 'expenses.read')).toBe(false);
    expect(canNavigateTo(null, 'expenses.read')).toBe(false);
  });
  it('rejects malformed report API payloads without crashing the view', () => {
    expect(isReportPayload(null)).toBe(false);
    expect(isReportPayload({ data: {}, summary: {} })).toBe(false);
    expect(isReportPayload({ data: [], summary: null })).toBe(false);
    expect(isReportPayload({ data: [], summary: {} })).toBe(true);
    expect(isReportPayload({ data: [null], summary: {} })).toBe(false);
    expect(isReportPayload({ data: [], summary: [] })).toBe(false);
    expect(isReportPayload({ data: [{ invoiceNumber: 'TEST-001' }], summary: { totalInvoices: 1 } })).toBe(true);
  });
});
