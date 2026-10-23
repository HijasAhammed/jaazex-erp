import { apiClient } from './api';
import { HealthStatusResponse } from '../types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseHealthResponse(payload: unknown, httpStatus: number): HealthStatusResponse {
  if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) {
    throw new Error('Invalid health response.');
  }
  const data = payload.data;
  const database = data.database;
  const healthy = httpStatus === 200;
  if ((httpStatus !== 200 && httpStatus !== 503)
    || data.status !== (healthy ? 'healthy' : 'degraded')
    || typeof data.service !== 'string' || !data.service.trim()
    || typeof data.version !== 'string' || !data.version.trim()
    || typeof data.timestamp !== 'string' || !Number.isFinite(Date.parse(data.timestamp))
    || !isRecord(database)
    || database.status !== (healthy ? 'connected' : 'disconnected')
    || typeof database.message !== 'string' || !database.message.trim()) {
    throw new Error('Invalid health response.');
  }
  // Return only the public health contract, never extra diagnostic fields.
  return {
    service: data.service,
    version: data.version,
    status: healthy ? 'healthy' : 'degraded',
    timestamp: data.timestamp,
    database: { status: healthy ? 'connected' : 'disconnected', message: database.message },
  };
}

export const HealthService = {
  async getHealthStatus(): Promise<HealthStatusResponse> {
    const response = await apiClient.get<unknown>('/health', {
      // Health-only exception: preserve rejection of other statuses and network failures.
      validateStatus: (status) => status === 200 || status === 503,
    });
    return parseHealthResponse(response.data, response.status);
  },
};

