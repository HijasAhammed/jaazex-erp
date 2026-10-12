import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

describe('Health and API Base Endpoints', () => {
  const app = createApp();

  it('GET / should return 200 and base information', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('name', 'Jaazex ERP API');
    expect(res.body).toHaveProperty('status', 'operational');
  });

  it('GET /api/v1/health should return a valid health check payload structure', async () => {
    const res = await request(app).get('/api/v1/health');
    // Status is either 200 (if DB reachable) or 503 (if DB offline in dev)
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('success');
    expect(res.body).toHaveProperty('data');
    expect(res.body.data).toHaveProperty('service', 'Jaazex ERP API');
    expect(res.body.data).toHaveProperty('version', '1.0.0');
    expect(res.body.data).toHaveProperty('database');
    expect(res.body.data.database).toHaveProperty('status');
  });

  it('GET /api/v1/unknown-endpoint should return 404 with standard error format', async () => {
    const res = await request(app).get('/api/v1/unknown-endpoint');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('success', false);
    expect(res.body).toHaveProperty('error');
    expect(res.body.error).toHaveProperty('code', 'ROUTE_NOT_FOUND');
  });
});

