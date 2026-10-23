import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn(), warn: vi.fn() }));
// Replace the constructor itself: importing database.ts cannot create a database client.
vi.mock('@prisma/client', () => ({
  PrismaClient: class { $queryRaw = mocks.query; },
}));
vi.mock('../../src/config/env', () => ({ env: { NODE_ENV: 'production' } }));
vi.mock('../../src/config/logger', () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() } }));
afterEach(() => vi.clearAllMocks());

describe('database health diagnostics', () => {
  it('does not return or log raw database failure details', async () => {
    mocks.query.mockRejectedValueOnce(new Error('SENSITIVE_CONNECTION_DETAILS'));
    const { checkDatabaseConnection } = await import('../../src/config/database');
    const result = await checkDatabaseConnection();
    expect(result.connected).toBe(false);
    expect(result.message).toBe('Database unavailable');
    expect(mocks.warn).toHaveBeenCalledWith('Database health check ping failed', { code: 'DATABASE_HEALTH_CHECK_FAILED' });
    expect(JSON.stringify([result, mocks.warn.mock.calls])).not.toContain('SENSITIVE_CONNECTION_DETAILS');
  });
  it('retains a successful real-query code path through the mocked client', async () => {
    mocks.query.mockResolvedValueOnce([{ '?column?': 1 }]);
    const { checkDatabaseConnection } = await import('../../src/config/database');
    expect((await checkDatabaseConnection()).connected).toBe(true);
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
});
