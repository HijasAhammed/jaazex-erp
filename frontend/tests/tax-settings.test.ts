import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaxSettings } from '../src/components/TaxSettings';
import { SettingsPage } from '../src/pages/modules/Settings';

const { auth, toast, get, update } = vi.hoisted(() => ({
  auth: vi.fn(), toast: vi.fn(), get: vi.fn(), update: vi.fn(),
}));
vi.mock('../src/context/AuthContext', () => ({ useAuth: auth }));
vi.mock('../src/context/ToastContext', () => ({ useToast: () => ({ showToast: toast }) }));
vi.mock('../src/services/tax.service', () => ({ TaxService: { getTaxConfig: get, updateTaxConfig: update } }));

let renderer: ReactTestRenderer | undefined;
let tenant: string;
let permissions: string[];
const config = (companyId = tenant) => ({
  id: 'config-' + companyId, companyId, taxRegime: 'GST', state: 'Kerala', gstin: null,
  trn: null, taxRegistrationType: 'REGULAR', taxRegistrationStatus: 'ACTIVE',
  taxInclusivePricing: false, defaultTaxCategory: 'GST_STANDARD', isRegistered: true,
});
const response = (data = config()) => ({ success: true, data });
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
async function mount(element = React.createElement(TaxSettings)) {
  await act(async () => { renderer = create(element); });
  await flush();
}
async function submit() {
  await act(async () => { await renderer!.root.findByType('form').props.onSubmit({ preventDefault() {} }); });
}
function content() { return JSON.stringify(renderer!.toJSON()); }

beforeEach(() => {
  vi.resetAllMocks(); tenant = 'tenant-a'; permissions = ['settings.manage'];
  auth.mockImplementation(() => ({
    company: { id: tenant, name: 'Synthetic Company', country: 'INDIA', currency: 'INR' },
    user: { id: 'user-' + tenant, role: 'COMPANY_ADMIN', permissions },
  }));
  get.mockImplementation(async () => response());
  update.mockImplementation(async payload => response({ ...config(), ...payload }));
});
afterEach(async () => {
  if (renderer) await act(async () => renderer!.unmount());
  renderer = undefined;
});

describe('Tax Settings with mocked service only', () => {
  it('loads persisted values, saves only supported fields, and reloads persisted values', async () => {
    let stored = config();
    get.mockImplementation(async () => response(stored));
    update.mockImplementation(async payload => { stored = { ...stored, ...payload }; return response(stored); });
    await mount();
    const state = renderer!.root.findAllByType('input').find(node => node.props.value === 'Kerala')!;
    await act(async () => state.props.onChange({ target: { value: 'Karnataka' } }));
    await submit();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toEqual({
      taxRegime: 'GST', state: 'Karnataka', gstin: null, trn: null,
      taxRegistrationType: 'REGULAR', taxRegistrationStatus: 'ACTIVE',
      taxInclusivePricing: false, defaultTaxCategory: 'GST_STANDARD', isRegistered: true,
    });
    expect(toast).toHaveBeenCalledWith('Tax settings saved.', 'success');
    await act(async () => renderer!.unmount());
    await mount();
    expect(renderer!.root.findAllByType('input').some(node => node.props.value === 'Karnataka')).toBe(true);
  });

  it('does not fetch or save for an administrator without the required permission', async () => {
    permissions = [];
    await mount();
    expect(content()).toContain('settings.manage');
    expect(get).not.toHaveBeenCalled(); expect(update).not.toHaveBeenCalled();
    expect(renderer!.root.findAllByType('form')).toHaveLength(0);
  });

  it('shows loading, load failure and manual reload', async () => {
    let reject!: (error: Error) => void;
    get.mockReturnValueOnce(new Promise((_, no) => { reject = no; }));
    await mount(); expect(content()).toContain('Loading tax configuration');
    await act(async () => reject(new Error('Offline')));
    expect(content()).toContain('Offline');
    expect(renderer!.root.findAllByType('button').some(node => node.props.type === 'submit')).toBe(false);
    await act(async () => renderer!.root.findByType('button').props.onClick());
    await flush();
    expect(content()).toContain('Save Tax Settings');
  });

  it('shows backend validation errors and never reports false persistence success', async () => {
    update.mockRejectedValue({ response: { data: { error: { message: 'Invalid GSTIN format.' } } } });
    await mount(); await submit();
    expect(content()).toContain('Invalid GSTIN format.'); expect(toast).not.toHaveBeenCalled();
    update.mockResolvedValue({ success: false, data: config() });
    await submit();
    expect(content()).toContain('Save was not confirmed'); expect(toast).not.toHaveBeenCalled();
  });

  it('rejects overlong edits before sending a request', async () => {
    await mount();
    const state = renderer!.root.findAllByType('input').find(node => node.props.value === 'Kerala')!;
    await act(async () => state.props.onChange({ target: { value: 'x'.repeat(101) } }));
    await submit();
    expect(content()).toContain('at most 100'); expect(update).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions while saving and waits for confirmed success', async () => {
    let resolve!: (value: unknown) => void;
    update.mockReturnValue(new Promise(yes => { resolve = yes; }));
    await mount();
    await act(async () => { void renderer!.root.findByType('form').props.onSubmit({ preventDefault() {} }); });
    expect(content()).toContain('Saving...'); expect(toast).not.toHaveBeenCalled();
    await submit(); expect(update).toHaveBeenCalledTimes(1);
    await act(async () => resolve(response())); await flush();
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('rejects foreign-company responses and ignores saves completing after a tenant switch', async () => {
    get.mockResolvedValueOnce(response(config('foreign')));
    await mount(); expect(content()).toContain('valid tax configuration');
    await act(async () => renderer!.unmount()); await mount();
    let resolve!: (value: unknown) => void;
    update.mockReturnValue(new Promise(yes => { resolve = yes; }));
    await act(async () => { void renderer!.root.findByType('form').props.onSubmit({ preventDefault() {} }); });
    tenant = 'tenant-b';
    await act(async () => renderer!.update(React.createElement(TaxSettings))); await flush();
    await act(async () => resolve(response(config('tenant-a')))); await flush();
    expect(toast).not.toHaveBeenCalled();
    expect(content()).not.toContain('Tax settings saved.');
  });

  it('removes the old fake save action from Settings and retains the finance tab', async () => {
    await mount(React.createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, React.createElement(SettingsPage)));
    expect(content()).not.toContain('Save Settings'); expect(get).not.toHaveBeenCalled();
    const finance = renderer!.root.findAllByType('button').find(node => node.findAllByType('span').some(span => span.children.includes('Tax & Currency')))!;
    await act(async () => finance.props.onClick()); await flush();
    expect(content()).toContain('Save Tax Settings'); expect(get).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
  });
});
