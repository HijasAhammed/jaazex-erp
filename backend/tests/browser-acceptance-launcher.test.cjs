'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const launcher = require('../scripts/browser-acceptance.cjs');
const approval = { JAAZEX_BROWSER_ACCEPTANCE_APPROVED: '4D-3G8-STAGE2' };
function checkpoint() {
  const database = 'jaazex_erp_test_1792044373575_abcd1234';
  return { version: 1, state: 'ready', database, oid: '12345', cluster: launcher.PIN.cluster, host: '127.0.0.1', port: 5432,
    migrationRole: 'jzx_browser_m_' + database.slice(16), runtimeRole: 'jzx_browser_r_' + database.slice(16), migrations: launcher.MIGRATIONS,
    fixtures: [0, 1, 2].map(n => ({ companyId: crypto.randomUUID(), userId: crypto.randomUUID(), country: n === 1 ? 'UAE' : 'INDIA', currency: n === 1 ? 'AED' : 'INR' })),
    baseline: { ledger: { journalCount: 0, postedCount: 0, postedTotals: [] }, valuation: [{ companyId: crypto.randomUUID(), currency: 'INR', amount: '100.00' }], invariant: Object.fromEntries(['inventory_stocks', 'stock_movements', 'PurchaseOrder', 'PurchaseOrderLine', 'GoodsReceipt', 'GoodsReceiptLine', 'roles', 'permissions', 'role_permissions', 'user_permission_grants'].map(t => [t, { count: 1, hash: 'a'.repeat(64) }])) } };
}
const rejected = fn => assert.throws(fn, launcher.GuardError);
test('all four commands require explicit Stage 2 approval', () => {
  for (const command of ['prepare', 'backend', 'frontend', 'verify']) {
    const args = command === 'prepare' ? [command, '--confirm-new-disposable'] : [command];
    rejected(() => launcher.authorize(args, {}));
    assert.equal(launcher.authorize(args, approval), command);
  }
});
for (const args of [[], ['prepare'], ['prepare', '--database', 'jaazex_erp'], ['backend', '--port', '5100'], ['frontend', '&&', 'echo'], ['verify', '--reset'], ['migrate']]) {
  test('refuses malformed or unrestricted command ' + JSON.stringify(args), () => rejected(() => launcher.authorize(args, approval)));
}
for (const env of [{ DATABASE_URL: 'x' }, { DIRECT_URL: 'x' }, { TEST_DATABASE_URL: 'x' }, { NODE_OPTIONS: '--require evil' }, { NODE_ENV: 'production' }, { JAAZEX_ISOLATED_DEV: 'true' }, { PRISMA_QUERY_ENGINE_LIBRARY: 'evil' }]) {
  test('rejects inherited override ' + Object.keys(env)[0], () => rejected(() => launcher.authorize(['verify'], { ...approval, ...env })));
}
test('administrator URL requires explicit local neutral catalog credential', () => {
  const url = 'postgresql://postgres:synthetic-test-only@127.0.0.1:5432/postgres?schema=public';
  assert.equal(launcher.adminURL(url).pathname, '/postgres');
  for (const value of [undefined, '', url.replace('/postgres?', '/jaazex_erp?'), url.replace('/postgres?', '/jaazex_erp_dev_20261012_5862a873?'),
    url.replace('127.0.0.1', 'localhost'), url.replace('5432', '5433'), url.replace('postgres:synthetic-test-only', 'other:synthetic-test-only'),
    url.replace('synthetic-test-only', ''), url + '&options=evil', url + '#fragment']) rejected(() => launcher.adminURL(value));
});
test('existing database names and missing protected credential paths fail closed', () => {
  launcher.checkVacant([]); rejected(() => launcher.checkVacant([{ oid: '12345' }]));
  for (const value of [undefined, '', 'relative.json', 'bad\npath']) rejected(() => launcher.credentialFile(value));
  assert.equal(launcher.credentialFile(path.resolve('synthetic.credentials')), path.resolve('synthetic.credentials'));
});
for (const name of ['jaazex_erp', 'jaazex_erp_dev_20261012_5862a873', 'jaazex_erp_dev_recovery_20261014_000437', 'jaazex_erp_test_old', 'jaazex_erp_test_1792044373575_abcd1234;DROP DATABASE postgres', '', undefined]) {
  test('rejects unsafe target ' + String(name), () => rejected(() => launcher.validName(name)));
}
test('checkpoint requires exact identity, ready state, fixture and baseline metadata', () => {
  assert.equal(launcher.validateCheckpoint(checkpoint()).state, 'ready');
  for (const patch of [{ state: 'preparing' }, { oid: '0' }, { oid: '1;drop' }, { host: 'localhost' }, { port: 5433 }, { cluster: 'other' },
    { runtimeRole: 'postgres' }, { migrationRole: 'postgres' }, { fixtures: [] }, { baseline: {} }, { migrations: {} }]) rejected(() => launcher.validateCheckpoint({ ...checkpoint(), ...patch }));
  const invalidLedger = checkpoint();
  delete invalidLedger.baseline.ledger;
  rejected(() => launcher.validateCheckpoint(invalidLedger));
  const negativeLedger = checkpoint();
  negativeLedger.baseline.ledger.postedCount = -1;
  rejected(() => launcher.validateCheckpoint(negativeLedger));
});

test('future four-fixture checkpoints cannot silently reuse signed three-fixture contract', () => {
  const old = checkpoint();
  assert.equal(old.fixtures.length, 3);
  assert.equal(Object.keys(launcher.MIGRATIONS).length, 13);
  const proposedFourth = {
    companyId: crypto.randomUUID(),
    userId: crypto.randomUUID(),
    country: 'INDIA',
    currency: 'INR',
    restricted: false,
  };
  const expanded = { ...old, fixtures: [...old.fixtures, proposedFourth] };
  rejected(() => launcher.validateCheckpoint(expanded));
  const key = crypto.randomBytes(32).toString('hex');
  rejected(() => launcher.verifySigned(launcher.signed(expanded, key), key));
  const extraMigration = {
    ...launcher.MIGRATIONS,
    '20990101000000_unapproved_stage2': 'a'.repeat(64),
  };
  rejected(() => launcher.validateCheckpoint({ ...old, migrations: extraMigration }));
  rejected(() => launcher.verifySigned(
    launcher.signed({ ...old, migrations: extraMigration }, key), key));
});

test('checkpoint rejects inconsistent India UAE fixture country and currency', () => {
  const base = checkpoint();
  const key = crypto.randomBytes(32).toString('hex');
  for (const [index, changes] of [
    [0, { country: 'INDIA', currency: 'AED' }],
    [1, { country: 'UAE', currency: 'INR' }],
    [2, { country: 'UNKNOWN', currency: 'INR' }],
    [0, { companyId: 'not-a-uuid' }],
    [1, { userId: 'not-a-uuid' }],
  ]) {
    const changed = {
      ...base,
      fixtures: base.fixtures.map((fixture, i) =>
        i === index ? { ...fixture, ...changes } : fixture),
    };
    rejected(() => launcher.validateCheckpoint(changed));
    rejected(() => launcher.verifySigned(launcher.signed(changed, key), key));
  }
});

// Source-only proposal: this helper is NOT wired into protected launcher.
function proposedFixtureIdentityUniqueness(fixtures) {
  if (!Array.isArray(fixtures) || fixtures.length !== 4) return false;
  const companyIds = fixtures.map(f => f?.companyId);
  const userIds = fixtures.map(f => f?.userId);
  return companyIds.every(id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)) &&
    userIds.every(id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)) &&
    new Set(companyIds).size === 4 && new Set(userIds).size === 4;
}

test('proposed four-company fixture identity uniqueness contract rejects duplicate actors', () => {
  const fixtures = Array.from({ length: 4 }, () => ({
    companyId: crypto.randomUUID(), userId: crypto.randomUUID(),
  }));
  assert.equal(proposedFixtureIdentityUniqueness(fixtures), true);
  assert.equal(proposedFixtureIdentityUniqueness(fixtures.slice(0, 3)), false);
  assert.equal(proposedFixtureIdentityUniqueness([...fixtures.slice(0, 3), fixtures[0]]), false);
  assert.equal(proposedFixtureIdentityUniqueness(
    fixtures.map((f, i) => i === 3 ? { ...f, companyId: fixtures[0].companyId } : f),
  ), false);
  assert.equal(proposedFixtureIdentityUniqueness(
    fixtures.map((f, i) => i === 3 ? { ...f, userId: fixtures[1].userId } : f),
  ), false);
  assert.equal(proposedFixtureIdentityUniqueness(
    fixtures.map((f, i) => i === 0 ? { ...f, userId: 'invalid' } : f),
  ), false);
  // Existing protected launcher intentionally remains a separate 3-fixture contract.
  assert.equal(Object.keys(launcher.MIGRATIONS).length, 13);
  rejected(() => launcher.validateCheckpoint({
    ...checkpoint(), fixtures,
  }));
});


// Planning-only contract, not imported by or connected to protected prepare/verify.
function proposedFourScenarioBindings(records) {
  const { FIXTURE_SCENARIOS } = require('../scripts/browser-ledger-contract.cjs');
  if (!proposedFixtureIdentityUniqueness(records)) return false;
  return records.every((r, index) => {
    const expected = FIXTURE_SCENARIOS[index];
    return expected && r.key === expected.key &&
      r.country === expected.country && r.currency === expected.currency &&
      r.taxRegime === expected.taxRegime &&
      r.registered === expected.registered &&
      r.restricted === expected.restricted &&
      r.hasGstin === expected.hasGstin &&
      r.role === (expected.restricted ? 'EMPLOYEE' : 'COMPANY_ADMIN') &&
      r.ledgerCompanyId === r.companyId &&
      r.ledgerCurrency === r.currency;
  });
}

test('proposed four-company scenario bindings reject tax role and baseline drift', () => {
  const { FIXTURE_SCENARIOS } = require('../scripts/browser-ledger-contract.cjs');
  assert.equal(FIXTURE_SCENARIOS.length, 4);
  const records = FIXTURE_SCENARIOS.map(scenario => {
    const companyId = crypto.randomUUID();
    return { ...scenario, companyId, userId: crypto.randomUUID(),
      role: scenario.restricted ? 'EMPLOYEE' : 'COMPANY_ADMIN',
      ledgerCompanyId: companyId, ledgerCurrency: scenario.currency };
  });
  assert.equal(proposedFourScenarioBindings(records), true);
  const modified = (index, changes) => records.map((r, i) =>
    i === index ? { ...r, ...changes } : r);
  assert.equal(proposedFourScenarioBindings(modified(3, { registered: true })), false);
  assert.equal(proposedFourScenarioBindings(modified(3, { hasGstin: true })), false);
  assert.equal(proposedFourScenarioBindings(modified(2, { restricted: false })), false);
  assert.equal(proposedFourScenarioBindings(modified(2, { role: 'COMPANY_ADMIN' })), false);
  assert.equal(proposedFourScenarioBindings(modified(1, { taxRegime: 'GST' })), false);
  assert.equal(proposedFourScenarioBindings(modified(1, { ledgerCurrency: 'INR' })), false);
  assert.equal(proposedFourScenarioBindings(modified(0, { ledgerCompanyId: records[1].companyId })), false);
  assert.equal(proposedFourScenarioBindings([records[1], records[0], records[2], records[3]]), false);
  assert.equal(proposedFourScenarioBindings(modified(3, { userId: records[0].userId })), false);
  // This planning contract never changes the protected three-fixture launcher.
  rejected(() => launcher.validateCheckpoint({ ...checkpoint(), fixtures: records }));
});

test('signed checkpoint refuses edits and wrong keys', () => {
  const key = crypto.randomBytes(32).toString('hex'), c = checkpoint();
  const envelope = launcher.signed(c, key);
  assert.equal(launcher.verifySigned(envelope, key).database, c.database);
  rejected(() => launcher.verifySigned(envelope, 'another-key'));
  envelope.checkpoint.oid = '999'; rejected(() => launcher.verifySigned(envelope, key));
  rejected(() => launcher.verifySigned({ mac: 'oops' }, key));
});
test('cluster guard rejects host/port/catalog/version/role/cluster mismatches', () => {
  const good = { database: 'postgres', role: 'postgres', address: '127.0.0.1', port: 5432, version: 160001, cluster: launcher.PIN.cluster, superuser: true };
  launcher.checkCluster(good);
  for (const patch of [{ database: 'jaazex_erp' }, { role: 'other' }, { address: '::1' }, { port: 5433 }, { version: 150000 }, { version: 170000 }, { cluster: 'other' }, { superuser: false }]) rejected(() => launcher.checkCluster({ ...good, ...patch }));
});
test('database name/OID/role must all independently match', () => {
  const c = checkpoint(), i = { database: c.database, oid: c.oid, role: c.runtimeRole };
  launcher.checkIdentity(i, c, c.runtimeRole);
  for (const patch of [{ database: 'jaazex_erp' }, { oid: '999' }, { role: 'postgres' }]) rejected(() => launcher.checkIdentity({ ...i, ...patch }, c, c.runtimeRole));
});
test('preflight refuses stale migration pins without credentials or database access', async () => {
  const directory = path.resolve(__dirname, '../prisma/migrations');
  const actual = fs.readdirSync(directory)
    .filter(name => fs.existsSync(path.join(directory, name, 'migration.sql'))).sort();
  const expected = Object.keys(launcher.MIGRATIONS);
  const store = path.resolve(__dirname, '../../node_modules/.cache/browser-acceptance.local');
  const preexisting = fs.existsSync(store);
  // With drift, main must stop at localMigrations(), before credentialFile()
  // or any catalog/database/port operation. Use a synthetic approval argument,
  // never operator credentials or process.env; no Stage 2 activity occurs.
  const shouldReject = JSON.stringify(actual) !== JSON.stringify(expected)
    ? 'UNEXPECTED_LOCAL_MIGRATION'
    : 'PROTECTED_CREDENTIAL_FILE_REQUIRED';
  await assert.rejects(
    launcher.main(['verify'], approval),
    error => error instanceof launcher.GuardError && error.safeCode === shouldReject,
  );
  assert.equal(fs.existsSync(store), preexisting, 'refusal may not create checkpoint storage');
});

test('exact thirteen completed matching migrations only', () => {
  const rows = Object.entries(launcher.MIGRATIONS).map(([migration_name, checksum]) => ({ migration_name, checksum, completed: true, rolled_back: false }));
  launcher.checkMigrations(rows);
  for (const changed of [rows.slice(1), [...rows, rows[0]], rows.map((r, i) => i ? r : { ...r, checksum: 'bad' }),
    rows.map((r, i) => i ? r : { ...r, completed: false }), rows.map((r, i) => i ? r : { ...r, rolled_back: true })]) rejected(() => launcher.checkMigrations(changed));
});
test('runtime has independent test credentials, fixed origin/ports and no administrator environment', () => {
  const secrets = Object.fromEntries(['access', 'refresh', 'salt', 'runtimePassword', 'migrationPassword', 'key'].map(k => [k, crypto.randomBytes(32).toString('hex')]));
  const env = launcher.runtimeEnvironment(checkpoint(), secrets), u = new URL(env.DATABASE_URL);
  assert.equal(u.username, checkpoint().runtimeRole); assert.equal(u.password, secrets.runtimePassword);
  assert.equal(env.TEST_DATABASE_URL, env.DATABASE_URL); assert.equal(env.PORT, '5101'); assert.equal(env.CORS_ORIGIN, 'http://127.0.0.1:3002');
  assert(!JSON.stringify(env).includes(secrets.migrationPassword)); assert(!('JAAZEX_BROWSER_ADMIN_CREDENTIAL_FILE' in env));
  assert(!('ACTIVATION_LEGACY_SALT' in env)); rejected(() => launcher.runtimeEnvironment(checkpoint(), {}));
});
test('frontend explicitly bypasses development config, env discovery, wrong API and sensitive files', () => {
  const o = launcher.frontendOptions(); assert.equal(o.configFile, false); assert.equal(o.envFile, false);
  assert.equal(o.server.port, 3002); assert.equal(o.server.strictPort, true); assert.equal(o.server.host, '127.0.0.1');
  assert.equal(o.server.proxy['/api'].target, 'http://127.0.0.1:5101');
  assert.equal(JSON.parse(o.define['import.meta.env.VITE_API_URL']), 'http://127.0.0.1:5101/api/v1');
  for (const token of ['.env', '.git', '*.pem', '*.key', 'browser-acceptance.local']) assert(o.server.fs.deny.some(p => p.includes(token)));
});
test('reconciliation fails on inventory or permission drift while allowing expected financial changes', () => {
  const before = checkpoint().baseline; launcher.sameInvariants(before, { ...before, financial: { invoices: [1] } });
  rejected(() => launcher.sameInvariants(before, { ...before, valuation: '0.00' }));
  rejected(() => launcher.sameInvariants(before, { ...before, invariant: {} }));
});
test('errors never include arbitrary database errors or credentials', () => {
  const secret = crypto.randomBytes(32).toString('hex');
  assert(!JSON.stringify(launcher.safeFailure(Error('postgresql://postgres:' + secret + '@localhost/postgres'))).includes(secret));
  assert.equal(launcher.safeFailure(new launcher.GuardError('SAFE_REFUSAL')).code, 'SAFE_REFUSAL');
});
test('snapshot reconciles payment amounts, status, ownership, audit and exact midnight without a database', async () => {
  const { Decimal } = require('@prisma/client').Prisma;
  const bill = { id: 'bill', companyId: 'tenant', supplierId: 'supplier', currency: 'INR', status: 'PARTIALLY_PAID',
    totalAmount: new Decimal('118.00'), paidAmount: new Decimal('40.25'), balanceAmount: new Decimal('77.75') };
  const payment = { id: 'payment', companyId: 'tenant', supplierId: 'supplier', currency: 'INR', supplierInvoiceId: 'bill', amount: new Decimal('40.25'), paymentDate: new Date('2026-10-14T00:00:00.000Z') };
  const audit = { companyId: 'tenant', event: 'SUPPLIER_PAYMENT_RECORDED', details: { paymentId: 'payment', invoiceId: 'bill' } };
  const mock = (b = bill, p = payment, a = [audit]) => ({
    $queryRawUnsafe: async sql => sql.startsWith('SELECT *') ? [{ id: 'synthetic' }] : [{ companyId: 'tenant', currency: 'INR', amount: '100.00' }],
    supplierInvoice: { findMany: async () => [b] }, supplierPayment: { findMany: async () => [p] }, auditLog: { findMany: async () => a },
    salesInvoice: { findMany: async () => [] }, customerPayment: { findMany: async () => [] },
    company: { findMany: async () => [{ id: 'tenant', currency: 'INR' }] },
    account: { findMany: async () => [] }, journalEntry: { findMany: async () => [] },
  });
  const result = await launcher.snapshot(mock()); assert.equal(result.financial.auditCount, 1);
  for (const args of [[{ ...bill, balanceAmount: new Decimal('0') }, payment], [bill, { ...payment, companyId: 'other' }],
    [bill, { ...payment, currency: 'AED' }], [bill, { ...payment, supplierId: 'other' }],
    [bill, { ...payment, paymentDate: new Date('2026-10-14T05:30:00Z') }], [bill, payment, []], [bill, payment, [audit, audit]],
    [{ ...bill, status: 'PAID' }, payment]]) await assert.rejects(() => launcher.snapshot(mock(...args)), launcher.GuardError);
});
test('read-only browser snapshot reconciles real ledger models and rejects journal drift', async () => {
  const D = require('@prisma/client').Prisma.Decimal;
  const companyId = crypto.randomUUID(), accountOne = crypto.randomUUID(), accountTwo = crypto.randomUUID();
  const journalId = crypto.randomUUID();
  const audit = { companyId, event: 'SUPPLIER_PAYMENT_POSTED_TO_LEDGER',
    details: { entity: 'JOURNAL_ENTRY', entityId: journalId, paymentId: 'synthetic-pay' } };
  const journal = { id: journalId, companyId, currency: 'INR', entryNumber: 'SYNTHETIC-1',
    entryDate: new Date('2026-10-14T00:00:00.000Z'),
    status: 'POSTED', postedById: crypto.randomUUID(), postedAt: new Date('2026-10-14T12:00:00Z'),
    sourceType: 'SUPPLIER_PAYMENT', sourceId: 'synthetic-pay',
    totalDebit: new D('40.25'), totalCredit: new D('40.25'), lines: [
      { accountId: accountOne, debit: new D('40.25'), credit: new D('0') },
      { accountId: accountTwo, debit: new D('0'), credit: new D('40.25') },
    ] };
  const supplierBill = { id: 'synthetic-bill', companyId, supplierId: 'supplier',
    currency: 'INR', status: 'PAID', totalAmount: new D('40.25'),
    paidAmount: new D('40.25'), balanceAmount: new D('0'),
    invoiceDate: new Date('2026-10-14T00:00:00.000Z') };
  const sourcePayment = { id: 'synthetic-pay', companyId, supplierId: 'supplier',
    currency: 'INR', supplierInvoiceId: 'synthetic-bill', amount: new D('40.25'),
    paymentDate: new Date('2026-10-14T00:00:00.000Z') };
  const recorded = { companyId, event: 'SUPPLIER_PAYMENT_RECORDED',
    details: { paymentId: 'synthetic-pay', invoiceId: 'synthetic-bill' } };
  function mock(journals = [], audits = []) {
    return {
      $queryRawUnsafe: async sql => sql.startsWith('SELECT *') ? [] : [{ companyId, currency: 'INR', amount: '100.00' }],
      supplierInvoice: { findMany: async () => [supplierBill] }, supplierPayment: { findMany: async () => [sourcePayment] },
      salesInvoice: { findMany: async () => [] }, customerPayment: { findMany: async () => [] },
      auditLog: { findMany: async () => [recorded, ...audits] }, company: { findMany: async () => [{ id: companyId, currency: 'INR' }] },
      account: { findMany: async () => [{ id: accountOne, companyId, isGroup: false }, { id: accountTwo, companyId, isGroup: false }] },
      journalEntry: { findMany: async () => journals },
    };
  }
  const baseline = await launcher.snapshot(mock());
  assert.deepEqual(baseline.ledger, { journalCount: 0, postedCount: 0, postedTotals: [] });
  const after = await launcher.snapshot(mock([journal], [audit]));
  assert.deepEqual(after.ledger.postedTotals, [{ companyId, currency: 'INR', amount: '40.25' }]);
  launcher.sameInvariants(baseline, after); // A legitimate journal does not mutate the stock baseline.
  for (const [row, relatedAudits, code] of [
    [{ ...journal, lines: [journal.lines[0], { ...journal.lines[1], credit: new D('39.25') }] }, [audit], 'UNBALANCED_LEDGER_POSTING'],
    [{ ...journal, lines: [journal.lines[0], { ...journal.lines[1], accountId: crypto.randomUUID() }] }, [audit], 'CROSS_TENANT_LEDGER_ACCOUNT'],
    [journal, [], 'LEDGER_POSTING_AUDIT_MISMATCH'],
    [journal, [audit, audit], 'LEDGER_POSTING_AUDIT_MISMATCH'],
  ]) {
    await assert.rejects(() => launcher.snapshot(mock([row], relatedAudits)), error => error.code === code);
  }
  const driftedJournal = { ...journal, totalDebit: new D('40.24'), totalCredit: new D('40.24'),
    lines: [{ ...journal.lines[0], debit: new D('40.24') },
      { ...journal.lines[1], credit: new D('40.24') }] };
  // Preserve the legitimate AP source and its payment audit: only the
  // accounting journal drifts, so the new source reconciliation must reject.
  const changedSource = mock([driftedJournal], [audit]);
  await assert.rejects(() => launcher.snapshot(changedSource), e => e.code === 'LEDGER_SOURCE_AMOUNT_MISMATCH');
  const missingModel = mock();
  delete missingModel.journalEntry;
  await assert.rejects(() => launcher.snapshot(missingModel), TypeError);
});

test('real-process refusal occurs before credential loading, checkpoint writes or networking', () => {
  const store = path.resolve(__dirname, '../../node_modules/.cache/browser-acceptance.local');
  const existed = fs.existsSync(store);
  for (const args of [['prepare', '--confirm-new-disposable'], ['backend'], ['frontend'], ['verify']]) {
    const result = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/browser-acceptance.cjs'), ...args], {
      env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }, encoding: 'utf8', timeout: 10000, windowsHide: true });
    assert.equal(result.status, 1); assert.match(result.stderr, /STAGE2_APPROVAL_REQUIRED/);
    assert.equal(fs.existsSync(store), existed);
  }
});
test('approved real-process command refuses migration drift or missing credential before database access', () => {
  const directory = path.resolve(__dirname, '../prisma/migrations');
  const actual = fs.readdirSync(directory)
    .filter(name => fs.existsSync(path.join(directory, name, 'migration.sql'))).sort();
  const expectedCode = JSON.stringify(actual) === JSON.stringify(Object.keys(launcher.MIGRATIONS))
    ? 'PROTECTED_CREDENTIAL_FILE_REQUIRED'
    : 'UNEXPECTED_LOCAL_MIGRATION';
  const result = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/browser-acceptance.cjs'), 'prepare', '--confirm-new-disposable'], {
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, ...approval }, encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(result.status, 1);
  assert.equal(JSON.parse(result.stderr).code, expectedCode);
});
