import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

const mocks = vi.hoisted(() => ({ dotenv: vi.fn(), probe: vi.fn() }));
vi.mock('dotenv', () => ({ default: { config: mocks.dotenv } }));
// Never import production routes or a real Prisma client in this suite.
vi.mock('../../src/routes', () => ({ default: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock('../../src/config/database', () => ({ checkDatabaseConnection: mocks.probe }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RENDER', 'true');
  vi.stubEnv('JAAZEX_ISOLATED_DEV', 'false');
  vi.stubEnv('TRUST_PROXY_POLICY', undefined);
  vi.stubEnv('DATABASE_URL', 'postgresql://unused:unused@127.0.0.1:1/never_connected');
  vi.stubEnv('JWT_ACCESS_SECRET', 'Access-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  vi.stubEnv('JWT_REFRESH_SECRET', 'Refresh-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  vi.stubEnv('ACTIVATION_CODE_SALT', 'Activation-0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ');
});
afterEach(() => vi.unstubAllEnvs());

describe('hosted configuration and proxy opt-in', () => {
  it('does not load dotenv in production on Render', async () => {
    const { env } = await import('../../src/config/env');
    expect(env.TRUST_PROXY_POLICY).toBe('disabled');
    expect(mocks.dotenv).not.toHaveBeenCalled();
  });
  it('does not load dotenv in production outside Render', async () => {
    vi.stubEnv('RENDER', undefined);
    await import('../../src/config/env');
    expect(mocks.dotenv).not.toHaveBeenCalled();
  });
  it('rejects a non-production Render runtime before dotenv fallback', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    await expect(import('../../src/config/env')).rejects.toThrow('Hosted runtime requires NODE_ENV=production');
    expect(mocks.dotenv).not.toHaveBeenCalled();
  });
  it('fails on missing production secrets without filling them from dotenv', async () => {
    vi.stubEnv('JWT_ACCESS_SECRET', undefined);
    await expect(import('../../src/config/env')).rejects.toThrow('Invalid environment variables');
    expect(mocks.dotenv).not.toHaveBeenCalled();
  });
  it('retains local development dotenv loading', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('RENDER', undefined);
    await import('../../src/config/env');
    expect(mocks.dotenv).toHaveBeenCalledTimes(1);
  });
  it('preserves isolated-development validation without dotenv loading', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('RENDER', undefined);
    vi.stubEnv('JAAZEX_ISOLATED_DEV', 'true');
    vi.stubEnv('JAAZEX_DEV_MODE', 'runtime');
    vi.stubEnv('HOST', '127.0.0.1');
    vi.stubEnv('PORT', '5100');
    vi.stubEnv('CORS_ORIGIN', 'http://127.0.0.1:3001');
    vi.stubEnv('ACTIVATION_LEGACY_SALT', undefined);
    vi.stubEnv('ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED', undefined);
    vi.stubEnv('DEV_DATABASE_NAME', 'jaazex_erp_dev_offline');
    vi.stubEnv('DEV_RUNTIME_ROLE', 'jaazex_dev_runtime_offline');
    vi.stubEnv('DEV_MIGRATION_ROLE', 'jaazex_dev_migrate_offline');
    vi.stubEnv('DATABASE_URL', 'postgresql://jaazex_dev_runtime_offline:unused@127.0.0.1:1/jaazex_erp_dev_offline');
    const { env } = await import('../../src/config/env');
    expect(env.NODE_ENV).toBe('development');
    expect(mocks.dotenv).not.toHaveBeenCalled();
  });
  it('rejects unsupported proxy policies', async () => {
    vi.stubEnv('TRUST_PROXY_POLICY', 'true');
    await expect(import('../../src/config/env')).rejects.toThrow('Invalid environment variables');
  });
  it.each([['disabled', false], ['verified-single-hop', 1]] as const)(
    'configures %s without broad trust', async (policy, expected) => {
      vi.stubEnv('TRUST_PROXY_POLICY', policy);
      const { createApp } = await import('../../src/app');
      expect(createApp().get('trust proxy')).toBe(expected);
    },
  );
});

describe('public readiness contract', () => {
  it.each([true, false])('preserves readiness status and sanitizes connected=%s', async (connected) => {
    mocks.probe.mockResolvedValue({ connected, message: 'SENSITIVE_DATABASE_ERROR', latencyMs: 123 });
    const { HealthController } = await import('../../src/controllers/health.controller');
    const res = { setHeader: vi.fn(), status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();
    await HealthController.getHealth({} as Request, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(connected ? 200 : 503);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    const payload = res.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.status).toBe(connected ? 'healthy' : 'degraded');
    expect(Object.keys(payload.data).sort()).toEqual(['database', 'service', 'status', 'timestamp', 'version']);
    expect(payload.data.database).toEqual({
      status: connected ? 'connected' : 'disconnected',
      message: connected ? 'Database available' : 'Database unavailable',
    });
    expect(JSON.stringify(payload)).not.toContain('SENSITIVE_DATABASE_ERROR');
    expect(next).not.toHaveBeenCalled();
  });
});
