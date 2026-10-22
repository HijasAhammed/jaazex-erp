import { afterEach, describe, expect, it, vi } from 'vitest';
import { provisionOwner, parseOwnerArgs } from '../src/scripts/provision-owner';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const { validateDevelopmentConfig, loadDevelopmentConfig, developmentFiles } = require('../scripts/isolated-dev-config.cjs');
const launcher = require('../scripts/isolated-dev.cjs');
const { formatDevelopmentFailure } = require('../scripts/isolated-dev-diagnostics.cjs');
const config = () => ({
  JAAZEX_ISOLATED_DEV: 'true', JAAZEX_DEV_MODE: 'runtime', NODE_ENV: 'development',
  HOST: '127.0.0.1', PORT: '5100', CORS_ORIGIN: 'http://127.0.0.1:3001',
  DEV_DATABASE_NAME: 'jaazex_erp_dev_fixture', DEV_RUNTIME_ROLE: 'jaazex_dev_runtime_fixture',
  DEV_MIGRATION_ROLE: 'jaazex_dev_migrate_fixture',
  DATABASE_URL: 'postgresql://jaazex_dev_runtime_fixture:<isolated-test-placeholder>@127.0.0.1:5432/jaazex_erp_dev_fixture?schema=public',
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('Isolated owner command (no accounts, codes or database fixtures)', () => {
  const args = ['--bootstrap-owner', '--email', 'owner@example.test', '--name', 'Development Owner'];
  it('selects owner only with explicit bootstrap authorization', () => {
    expect(launcher.parseDevelopmentCommand(['owner', ...args], { OWNER_BOOTSTRAP_AUTHORIZED: 'true' }))
      .toEqual({ action: 'owner', args });
  });
  it.each([
    [['owner', ...args], {}],
    [['owner', '--email', 'owner@example.test'], { OWNER_BOOTSTRAP_AUTHORIZED: 'true' }],
    [['owner', ...args], { OWNER_BOOTSTRAP_AUTHORIZED: 'true', NODE_ENV: 'production' }],
    [['owner', ...args], { OWNER_BOOTSTRAP_AUTHORIZED: 'true', OWNER_PASSWORD: '<forbidden-test-input>' }],
    [['backend', '--bootstrap-owner'], {}],
  ])('rejects unsafe commands before configuration or database access %#', (argv, environment) => {
    expect(() => launcher.parseDevelopmentCommand(argv, environment)).toThrow();
  });
  it.each([
    { JAAZEX_ISOLATED_DEV: 'false' }, { NODE_ENV: 'production' },
    { DEV_DATABASE_NAME: 'jaazex_erp' },
    { DATABASE_URL: config().DATABASE_URL.replace('/jaazex_erp_dev_fixture', '/jaazex_erp') },
    { JAAZEX_DEV_MODE: 'migration' },
    { DATABASE_URL: config().DATABASE_URL.replace('jaazex_dev_runtime_', 'jaazex_dev_migrate_') },
  ])('direct provisioning rejects unsafe target before connecting or prompting %#', async override => {
    for (const [key, value] of Object.entries({ ...config(), ...override })) vi.stubEnv(key, value);
    vi.stubEnv('ACTIVATION_LEGACY_SALT', undefined);
    vi.stubEnv('ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED', undefined);
    vi.stubEnv('OWNER_BOOTSTRAP_AUTHORIZED', 'true');
    const verify = vi.spyOn(launcher, 'verifyDatabase');
    await expect(provisionOwner(args)).rejects.toThrow('rejected');
    expect(verify).not.toHaveBeenCalled();
  });
  it('rejects failed PostgreSQL identity verification before importing application DB or prompting', async () => {
    for (const [key, value] of Object.entries(config())) vi.stubEnv(key, value);
    vi.stubEnv('ACTIVATION_LEGACY_SALT', undefined);
    vi.stubEnv('ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED', undefined);
    vi.stubEnv('OWNER_BOOTSTRAP_AUTHORIZED', 'true');
    const verify = vi.spyOn(launcher, 'verifyDatabase').mockRejectedValue(new Error('Identity rejected by mock'));
    await expect(provisionOwner(args)).rejects.toThrow('Identity rejected by mock');
    expect(verify).toHaveBeenCalledWith(process.env, 'runtime');
  });
  it('rejects CLI passwords and missing identity before any database check', async () => {
    vi.stubEnv('OWNER_BOOTSTRAP_AUTHORIZED', 'true');
    const verify = vi.spyOn(launcher, 'verifyDatabase');
    expect(() => parseOwnerArgs([...args, '--password', '<forbidden-test-input>'])).toThrow('forbidden');
    await expect(provisionOwner(['--bootstrap-owner'])).rejects.toThrow('email');
    expect(verify).not.toHaveBeenCalled();
  });
  it('the unauthorized owner launcher exits before protected configuration is read', () => {
    const result = spawnSync(process.execPath, [resolve(__dirname, '../scripts/isolated-dev.cjs'), 'owner', ...args], {
      env: { ...process.env, OWNER_BOOTSTRAP_AUTHORIZED: '' }, encoding: 'utf8', timeout: 10000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Isolated development command stopped');
    expect(result.stderr).toContain('at command arguments');
    expect(result.stderr).toContain('Set OWNER_BOOTSTRAP_AUTHORIZED=true');
    expect(result.stdout).not.toContain('password');
  });
});

describe('Redacted development diagnostics', () => {
  it('distinguishes missing environment authorization from a missing CLI flag', () => {
    for (const [argv, environment, expected] of [
      [['owner', '--bootstrap-owner'], {}, 'same PowerShell process'],
      [['owner'], { OWNER_BOOTSTRAP_AUTHORIZED: 'true' }, 'npm -- separator'],
    ] as const) {
      try { launcher.parseDevelopmentCommand(argv, environment); throw new Error('Expected refusal'); }
      catch (error) { expect(formatDevelopmentFailure('command arguments', error)).toContain(expected); }
    }
  });
  it('never lets configuration files grant or override operator authorization', () => {
    expect(launcher.buildDevelopmentEnvironment({ OWNER_BOOTSTRAP_AUTHORIZED: 'true' }, {}).OWNER_BOOTSTRAP_AUTHORIZED).toBeUndefined();
    expect(launcher.buildDevelopmentEnvironment({ OWNER_BOOTSTRAP_AUTHORIZED: 'false' }, { OWNER_BOOTSTRAP_AUTHORIZED: 'True' })
      .OWNER_BOOTSTRAP_AUTHORIZED).toBe('True');
  });
  it('identifies loader failures without exception text, paths or inputs', () => {
    const privateInput = '<private-diagnostic-fixture>';
    const output = formatDevelopmentFailure('owner database module loading', {
      code: 'ERR_MODULE_NOT_FOUND', message: privateInput, stack: privateInput, url: privateInput,
    });
    expect(output).toContain('at owner database module loading');
    expect(output).toContain('module could not be loaded');
    expect(output).not.toContain(privateInput);
  });
  it('never interpolates unknown stages or database exception details', () => {
    const privateInput = '<private-diagnostic-fixture>';
    const output = formatDevelopmentFailure(privateInput, new Error(privateInput));
    expect(output).toContain('at command arguments');
    expect(output).toContain('Sensitive diagnostics suppressed');
    expect(output).not.toContain(privateInput);
  });
  it.each([
    ['Environment passwords are not accepted. Use the secure terminal prompt.', 'Remove OWNER_PASSWORD'],
    ['Owner passwords require an interactive terminal. Redirected input is forbidden.', 'interactive PowerShell'],
    ['Passwords do not match.', 'no bootstrap was attempted'],
    ['Provide --email and --name explicitly.', 'quoted --name'],
  ])('provides actionable safe guidance for %s', (message, hint) => {
    expect(formatDevelopmentFailure('owner password prompt', new Error(message))).toContain(hint);
  });
});

describe('Development launch guards (no development DB writes or fixtures)', () => {
  it('accepts explicitly isolated runtime and migration targets', () => {
    expect(validateDevelopmentConfig(config())).toBeDefined();
    expect(validateDevelopmentConfig({ ...config(), JAAZEX_DEV_MODE: 'migration',
      DATABASE_URL: config().DATABASE_URL.replace('jaazex_dev_runtime_', 'jaazex_dev_migrate_') }, 'migration')).toBeDefined();
  });
  it.each([
    { NODE_ENV: 'production' }, { JAAZEX_ISOLATED_DEV: 'false' }, { JAAZEX_DEV_MODE: 'migration' },
    { DATABASE_URL: undefined }, { DEV_DATABASE_NAME: 'jaazex_erp' },
    { DATABASE_URL: config().DATABASE_URL.replace('/jaazex_erp_dev_fixture', '/jaazex_erp') },
    { DATABASE_URL: config().DATABASE_URL.replace('127.0.0.1', 'example.com') },
    { DATABASE_URL: config().DATABASE_URL.replace('jaazex_dev_runtime_fixture:', 'postgres:') },
    { DATABASE_URL: config().DATABASE_URL.replace('schema=public', 'schema=private') },
    { DATABASE_URL: config().DATABASE_URL + '&options=unsafe' },
    { ACTIVATION_LEGACY_SALT: '<historical-test-placeholder>' },
    { ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED: 'true' },
    { HOST: '0.0.0.0' }, { PORT: '5000' }, { CORS_ORIGIN: 'http://localhost:3000' },
  ])('rejects unsafe or incomplete target configuration %#', override => {
    expect(() => validateDevelopmentConfig({ ...config(), ...override })).toThrow('rejected');
  });
  it('missing development files fail without reading the active or staged environments', () => {
    const reads = vi.spyOn(fs, 'readFileSync').mockImplementation(() => { throw new Error('Isolated missing-file fixture'); });
    try {
      expect(() => loadDevelopmentConfig('runtime')).toThrow('missing-file');
      expect(() => loadDevelopmentConfig('migration')).toThrow('missing-file');
      expect(reads.mock.calls.map(call => call[0])).toEqual([developmentFiles.runtime, developmentFiles.migration]);
    } finally { reads.mockRestore(); }
  });
  it('a production process is rejected before protected config or any database is accessed', () => {
    const result = spawnSync(process.execPath, [resolve(__dirname, '../scripts/isolated-dev.cjs'), 'backend'], {
      env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 10000,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Isolated development command stopped');
  });
});
