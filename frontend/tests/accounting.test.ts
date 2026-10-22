import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Accounting } from '../src/pages/modules/Accounting';
import { AccountingService } from '../src/services/accounting.service';

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  toast: vi.fn(),
  accounts: vi.fn(),
  journals: vi.fn(),
  createAccount: vi.fn(),
  createJournal: vi.fn(),
  postJournal: vi.fn(),
  trialBalance: vi.fn(),
}));

vi.mock('../src/context/AuthContext', () => ({ useAuth: m.auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: m.toast }) }));
vi.mock('../src/services/accounting.service', () => ({
  AccountingService: {
    getAccounts: m.accounts,
    createAccount: m.createAccount,
    updateAccount: vi.fn(),
    getJournals: m.journals,
    createJournal: m.createJournal,
    updateJournal: vi.fn(),
    postJournal: m.postJournal,
    getTrialBalance: m.trialBalance,
  },
}));

let renderer: ReactTestRenderer | undefined;
const element = () =>
  React.createElement(
    MemoryRouter,
    { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
    React.createElement(Accounting)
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

describe('Accounting Frontend Module (Task 6A Tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.auth.mockReturnValue({
      user: {
        id: 'user-1',
        role: 'COMPANY_ADMIN',
        permissions: ['accounting.read', 'accounting.create', 'accounting.post'],
      },
      company: {
        id: 'comp-1',
        name: 'Test Corp',
        currency: 'INR',
      },
    });

    m.accounts.mockResolvedValue([
      {
        id: 'acc-1',
        companyId: 'comp-1',
        code: '1000',
        name: 'Checking Bank Account',
        type: 'ASSET',
        isGroup: false,
        isActive: true,
      },
      {
        id: 'acc-2',
        companyId: 'comp-1',
        code: '2000',
        name: 'Accounts Payable',
        type: 'LIABILITY',
        isGroup: false,
        isActive: true,
      },
    ]);

    m.journals.mockResolvedValue({
      entries: [
        {
          id: 'jrn-1',
          companyId: 'comp-1',
          entryNumber: 'JZX-JRN-000001',
          entryDate: '2026-10-21T00:00:00.000Z',
          status: 'POSTED',
          currency: 'INR',
          description: 'Monthly office rent payment',
          totalDebit: 25000,
          totalCredit: 25000,
          lines: [],
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });

  it('renders Chart of Accounts table with accounts from API', async () => {
    await mount();
    expect(content()).toContain('General Ledger & Accounting');
    expect(content()).toContain('Chart of Accounts');
    expect(content()).toContain('Checking Bank Account');
    expect(content()).toContain('1000');
    expect(content()).toContain('Accounts Payable');
    expect(content()).toContain('2000');
  });

  it('provides button actions for creating accounts and journals for privileged users', async () => {
    await mount();
    expect(content()).toContain('Add Account');
  });
  it('hides financial report tabs without reports.read even for a company admin', async () => {
    await mount();
    expect(content()).not.toContain('Trial Balance'); expect(content()).not.toContain('Profit & Loss'); expect(content()).not.toContain('Balance Sheet');
    expect(m.trialBalance).not.toHaveBeenCalled();
  });
  it('does not treat posting or updating permission as accounting read authority', async () => {
    m.auth.mockReturnValue({ company: { id: 'comp-1' }, user: { id: 'user-1', role: 'EMPLOYEE', permissions: ['accounting.post', 'accounting.update', 'reports.read'] } });
    await mount();
    expect(content()).toContain('You do not have permission'); expect(m.accounts).not.toHaveBeenCalled();
  });
  it('shows report tabs and invokes the real UI loader for an authorized reader', async () => {
    m.auth.mockReturnValue({ company: { id: 'comp-1' }, user: { id: 'user-1', role: 'EMPLOYEE', permissions: ['accounting.read', 'reports.read'] } });
    m.trialBalance.mockResolvedValue({ rows: [{ accountId: 'large', code: '1000', name: 'Exact balance', type: 'ASSET', debit: '19999999999999.98', credit: '0.00' }], currency: 'INR', totalDebit: '19999999999999.98', totalCredit: '19999999999999.98', isBalanced: true, discrepancy: '0.00' });
    await mount();
    expect(content()).toContain('Trial Balance');
    const button = renderer!.root.findAllByType('button').find(node => node.children.some(child => typeof child === 'string' && child.includes('Trial Balance')));
    await act(async () => button!.props.onClick()); await flush();
    expect(m.trialBalance).toHaveBeenCalled();
    expect(content()).toContain('19999999999999.98');
    const dateInput = renderer!.root.findAllByProps({ type: 'date' })[0];
    await act(async () => dateInput.props.onChange({ target: { value: '' } }));
    expect(m.trialBalance).toHaveBeenLastCalledWith('');
  });
});
