import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

// Exercise the actual tsx CommonJS loader, which Vitest's transform cannot emulate.
// The DB verifier, database module, bootstrap service and terminal are all mocked
// inside this child process. No database connection or account creation is possible.
const harness = String.raw`
const { randomBytes } = require('node:crypto');
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const readline = require('node:readline');
const mode = process.argv[1];
const state = { verified: 0, databaseLoaded: false, bootstrapLoaded: false, calls: 0, disconnects: 0, prompts: 0 };
const password = 'Aa1!' + randomBytes(32).toString('base64url');
Object.assign(process.env, {
  JAAZEX_ISOLATED_DEV: 'true', JAAZEX_DEV_MODE: 'runtime', NODE_ENV: 'development',
  HOST: '127.0.0.1', PORT: '5100', CORS_ORIGIN: 'http://127.0.0.1:3001',
  DEV_DATABASE_NAME: 'jaazex_erp_dev_mock_loader', DEV_RUNTIME_ROLE: 'jaazex_dev_runtime_mock_loader',
  DEV_MIGRATION_ROLE: 'jaazex_dev_migrate_mock_loader',
  DATABASE_URL: 'postgresql://jaazex_dev_runtime_mock_loader:' + randomBytes(32).toString('hex') + '@127.0.0.1:1/jaazex_erp_dev_mock_loader',
  OWNER_BOOTSTRAP_AUTHORIZED: 'true',
  JWT_ACCESS_SECRET: randomBytes(48).toString('hex'), JWT_REFRESH_SECRET: randomBytes(48).toString('hex'),
  ACTIVATION_CODE_SALT: randomBytes(48).toString('hex'),
});
for (const key of ['ACTIVATION_LEGACY_SALT', 'ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED', 'OWNER_PASSWORD']) delete process.env[key];
require('tsx/cjs/api').register();
const launcher = require('./scripts/isolated-dev.cjs');
launcher.verifyDatabase = async () => { state.verified++; };
const load = Module._load;
Module._load = function(id, parent, ...rest) {
  if (parent?.filename.endsWith('provision-owner.ts') && id === '../config/database') {
    state.databaseLoaded = true;
    return { prisma: { $disconnect: async () => { state.disconnects++; } } };
  }
  if (parent?.filename.endsWith('provision-owner.ts') && id === '../services/owner-bootstrap.service') {
    state.bootstrapLoaded = true;
    return { bootstrapOwner: async input => {
      if (input.password !== password || input.authorized !== true) throw new Error('Mock input rejected');
      state.calls++;
    } };
  }
  return load.call(this, id, parent, ...rest);
};
Object.defineProperty(process.stdin, 'isTTY', { value: mode !== 'noninteractive' });
Object.defineProperty(process.stdout, 'isTTY', { value: mode !== 'noninteractive' });
readline.createInterface = () => {
  state.prompts++;
  const reader = new EventEmitter();
  reader.close = () => reader.emit('close');
  reader.question = (_question, answer) => answer(mode === 'mismatch' && state.prompts === 2 ? password + 'different' : password);
  return reader;
};
const writes = [];
const write = process.stdout.write.bind(process.stdout);
process.stdout.write = (chunk, ...rest) => { writes.push(String(chunk)); return write(chunk, ...rest); };
(async () => {
  try {
    await require('./src/scripts/provision-owner.ts').provisionOwner([
      '--bootstrap-owner', '--email', 'owner@example.test', '--name', 'Mock Owner',
    ]);
    state.outcome = 'mock-complete';
  } catch (error) {
    state.outcome = /interactive terminal/.test(error.message) ? 'noninteractive' :
      /Passwords do not match/.test(error.message) ? 'mismatch' : 'unexpected-error';
  }
  state.passwordEchoed = writes.some(chunk => chunk.includes(password));
  console.log('RESULT:' + JSON.stringify(state));
})();
`;

const run = (mode: string) => {
  const child = spawnSync(process.execPath, ['-e', harness, mode], {
    cwd: resolve(__dirname, '..'), encoding: 'utf8', timeout: 15000,
  });
  expect(child.status).toBe(0);
  expect(child.stderr).toBe('');
  const match = child.stdout.match(/RESULT:(\{[^\r\n]+\})/);
  expect(match).not.toBeNull();
  return JSON.parse(match![1]);
};

describe('Owner CLI uses the real CommonJS TypeScript loader safely', () => {
  it('loads both guarded modules and reaches hidden prompts and mocked bootstrap', () => {
    expect(run('success')).toMatchObject({ verified: 1, databaseLoaded: true, bootstrapLoaded: true,
      prompts: 2, calls: 1, disconnects: 1, passwordEchoed: false, outcome: 'mock-complete' });
  });
  it('rejects redirected input without bootstrapping and disconnects', () => {
    expect(run('noninteractive')).toMatchObject({ verified: 1, databaseLoaded: true,
      prompts: 0, calls: 0, disconnects: 1, passwordEchoed: false, outcome: 'noninteractive' });
  });
  it('rejects mismatched confirmation without loading bootstrap or creating an account', () => {
    expect(run('mismatch')).toMatchObject({ verified: 1, databaseLoaded: true, bootstrapLoaded: false,
      prompts: 2, calls: 0, disconnects: 1, passwordEchoed: false, outcome: 'mismatch' });
  });
});
