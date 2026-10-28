import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const context = vi.hoisted(() => ({
  user: { id: 'user-one', role: 'COMPANY_ADMIN', permissions: [
    'reports.read', 'invoices.read', 'payments.read', 'inventory.read', 'tax.read'
  ] },
  company: { id: 'tenant-one', currency: 'INR', country: 'INDIA' },
}));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => context }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: () => undefined }) }));

import { Reports } from '../src/pages/modules/Reports';

function renderReports() {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/reports']}>
      <Reports />
    </MemoryRouter>
  );
}

describe('Reports module render smoke', () => {
  it('renders the full reports shell for a properly permitted company user', () => {
    const markup = renderReports();
    expect(markup).toContain('Operational Reports &amp; Exports');
    expect(markup).toContain('Sales Invoices');
    expect(markup).toContain('Inventory');
  });

  it('does not render private report data or navigation without reports.read', () => {
    context.user.permissions = ['invoices.read', 'payments.read'];
    try {
      const markup = renderReports();
      expect(markup).toContain('do not have permission to access reports');
      expect(markup).not.toContain('Operational Reports &amp; Exports');
    } finally {
      context.user.permissions = ['reports.read', 'invoices.read', 'payments.read', 'inventory.read', 'tax.read'];
    }
  });
});
