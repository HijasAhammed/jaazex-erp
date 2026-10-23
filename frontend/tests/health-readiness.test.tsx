import React from 'react';
import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HealthStatusResponse } from '../src/types';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@tanstack/react-query', () => ({ useQuery: mocks.query }));
vi.mock('../src/services/health.service', () => ({ HealthService: { getHealthStatus: vi.fn() } }));
import { HealthDashboard } from '../src/components/HealthDashboard';

afterEach(() => vi.clearAllMocks());

describe('sanitized health dashboard', () => {
  it.each(['healthy', 'degraded'] as const)('renders %s without system diagnostics', (status) => {
    const data: HealthStatusResponse = {
      service: 'Jaazex ERP API', version: '1.0.0', status,
      timestamp: '2026-10-23T00:00:00.000Z',
      database: { status: status === 'healthy' ? 'connected' : 'disconnected', message: 'Database status' },
    };
    mocks.query.mockReturnValue({ data, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() });
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<HealthDashboard onStatusChange={vi.fn()} />); });
    const output = JSON.stringify(tree.toJSON());
    expect(output).toContain('API Readiness');
    expect(output).toContain(status);
    expect(output).not.toContain('Runtime Node.js');
    expect(output).not.toContain('Uptime:');
    act(() => tree.unmount());
  });
  it.each([
    { isLoading: true, isError: false, expected: 'Checking...' },
    { isLoading: false, isError: true, expected: 'Unavailable' },
  ])('renders loading/error state without a payload', ({ isLoading, isError, expected }) => {
    mocks.query.mockReturnValue({ data: undefined, isLoading, isError, isFetching: false, refetch: vi.fn() });
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(<HealthDashboard onStatusChange={vi.fn()} />); });
    expect(JSON.stringify(tree.toJSON())).toContain(expected);
    act(() => tree.unmount());
  });
});
