'use strict';

const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const express = require('express');
const request = require('supertest');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { renderClientIp } = require('../dist/middleware/render-client-ip.middleware');

const originalRender = process.env.RENDER;
afterEach(() => {
  if (originalRender === undefined) delete process.env.RENDER;
  else process.env.RENDER = originalRender;
});

function makeApp(withLimiter = false) {
  const app = express();
  app.set('trust proxy', false);
  app.use(renderClientIp);
  if (withLimiter) {
    app.use('/api/v1/auth/limit', rateLimit({
      windowMs: 60_000,
      limit: 2,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => ipKeyGenerator(req.ip || 'unknown', 56),
    }));
  }
  app.get('/api/v1/auth/test', (req, res) => res.json({ ip: req.ip }));
  app.get('/api/v1/auth/limit', (req, res) => res.json({ ip: req.ip }));
  app.get('/api/v1/health', (req, res) => res.json({ ip: req.ip }));
  return app;
}

test('Render: overwritten Cloudflare client IP takes precedence over forged XFF', async () => {
  process.env.RENDER = 'true';
  const r = await request(makeApp()).get('/api/v1/auth/test')
    .set('CF-Connecting-IP', '198.51.100.24')
    .set('X-Forwarded-For', '192.0.2.123, 192.0.2.124');
  assert.equal(r.status, 200);
  assert.equal(r.body.ip, '198.51.100.24');
});

test('Render: valid IPv6 Cloudflare address is supported', async () => {
  process.env.RENDER = 'true';
  const r = await request(makeApp()).get('/api/v1/auth/test')
    .set('CF-Connecting-IP', '2001:db8::24');
  assert.equal(r.status, 200);
  assert.equal(r.body.ip, '2001:db8::24');
});

test('Render: missing or invalid trusted header fails closed for auth endpoints', async () => {
  process.env.RENDER = 'true';
  for (const header of [undefined, 'bad, 198.51.100.1', 'not-an-ip']) {
    let r = request(makeApp()).get('/api/v1/auth/test').set('X-Forwarded-For', '198.51.100.255');
    if (header !== undefined) r = r.set('CF-Connecting-IP', header);
    const response = await r;
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, 'CLIENT_IP_UNAVAILABLE');
  }
});

test('Render: health checks work without trusted client IP', async () => {
  process.env.RENDER = 'true';
  const r = await request(makeApp()).get('/api/v1/health').set('X-Forwarded-For', '192.0.2.1');
  assert.equal(r.status, 200);
  assert.notEqual(r.body.ip, '192.0.2.1');
});

test('Non-Render: caller-supplied Cloudflare and XFF headers are ignored', async () => {
  process.env.RENDER = 'false';
  const r = await request(makeApp()).get('/api/v1/auth/test')
    .set('CF-Connecting-IP', '203.0.113.100')
    .set('X-Forwarded-For', '203.0.113.101');
  assert.equal(r.status, 200);
  assert.notEqual(r.body.ip, '203.0.113.100');
  assert.notEqual(r.body.ip, '203.0.113.101');
});

test('Render: distinct IPs have distinct rate-limit buckets', async () => {
  process.env.RENDER = 'true';
  const app = makeApp(true);
  for (const status of [200, 200, 429]) {
    const r = await request(app).get('/api/v1/auth/limit')
      .set('CF-Connecting-IP', '198.51.100.10');
    assert.equal(r.status, status);
  }
  const other = await request(app).get('/api/v1/auth/limit')
    .set('CF-Connecting-IP', '198.51.100.11')
    .set('X-Forwarded-For', '198.51.100.10');
  assert.equal(other.status, 200);
});

test('IPv6 rate-limit keys group rotating addresses in the same /56', () => {
  assert.equal(
    ipKeyGenerator('2001:db8:abcd:1200::1', 56),
    ipKeyGenerator('2001:db8:abcd:1201::2', 56)
  );
});
