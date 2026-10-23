import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
// No Axios instance, browser token storage, network adapter or refresh flow is loaded.
vi.mock('../src/services/api', () => ({ apiClient: { get: mocks.get } }));
import { HealthService } from '../src/services/health.service';

const body = (healthy: boolean) => ({
  success: true,
  data: {
    service: 'Jaazex ERP API', version: '1.0.0',
    status: healthy ? 'healthy' : 'degraded',
    timestamp: '2026-10-23T00:00:00.000Z',
    database: {
      status: healthy ? 'connected' : 'disconnected',
      message: healthy ? 'Database available' : 'Database unavailable',
    },
  },
});

afterEach(() => vi.resetAllMocks());

describe('health HTTP status handling', () => {
  it.each([200, 503])('accepts a valid HTTP %s health payload', async (status) => {
    const payload = body(status === 200);
    // Model Axios settlement: the old service rejects 503 without the local override.
    mocks.get.mockImplementation(async (_url, config) => {
      if (!(config?.validateStatus ?? ((code: number) => code >= 200 && code < 300))(status)) {
        throw new Error('Request rejected by HTTP status');
      }
      return { status, data: payload };
    });
    await expect(HealthService.getHealthStatus()).resolves.toEqual(payload.data);
    expect(mocks.get).toHaveBeenCalledWith('/health', { validateStatus: expect.any(Function) });
  });
  it('limits the status exception to 200 and 503', async () => {
    mocks.get.mockResolvedValue({ status: 200, data: body(true) });
    await HealthService.getHealthStatus();
    const accepts = mocks.get.mock.calls[0][1].validateStatus;
    for (const status of [201, 204, 301, 400, 401, 403, 404, 500, 502, 504]) {
      expect(accepts(status)).toBe(false);
    }
  });
  it('preserves a network rejection rather than manufacturing degraded data', async () => {
    const failure = new Error('Network unavailable');
    mocks.get.mockRejectedValue(failure);
    await expect(HealthService.getHealthStatus()).rejects.toBe(failure);
  });
  it.each([
    null,
    '<html>Service unavailable</html>',
    { success: false, data: body(false).data },
    { success: true },
    { success: true, data: { ...body(false).data, database: null } },
    { success: true, data: { ...body(false).data, timestamp: 'invalid' } },
    { success: true, data: { ...body(false).data, service: '' } },
    { success: true, data: { ...body(false).data, database: { status: 'connected', message: 'Database available' } } },
    body(true),
  ])('rejects malformed or inconsistent HTTP 503 payload %#', async (payload) => {
    mocks.get.mockResolvedValue({ status: 503, data: payload });
    await expect(HealthService.getHealthStatus()).rejects.toThrow('Invalid health response.');
  });
  it('rejects an HTTP 200 payload claiming degraded readiness', async () => {
    mocks.get.mockResolvedValue({ status: 200, data: body(false) });
    await expect(HealthService.getHealthStatus()).rejects.toThrow('Invalid health response.');
  });
  it('does not pass additional backend diagnostic fields to the dashboard', async () => {
    const payload = body(false);
    mocks.get.mockResolvedValue({ status: 503, data: {
      ...payload, data: { ...payload.data, system: { nodeVersion: 'PRIVATE' }, uptimeSeconds: 123 },
    } });
    const result = await HealthService.getHealthStatus();
    expect(result).toEqual(payload.data);
    expect(JSON.stringify(result)).not.toContain('PRIVATE');
  });
});
