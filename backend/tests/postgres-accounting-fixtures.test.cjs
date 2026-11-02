'use strict';
// CI-ONLY accounting/fixture rehearsal on GitHub-hosted disposable PostgreSQL.
// This is NOT the guarded local browser Stage 2 fixture initializer.
// No reset/drop, credentials, browser launch, grants or hosted service access.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE, 'true');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
const db = new URL(process.env.TEST_DATABASE_URL);
assert.equal(db.protocol, 'postgresql:');
assert.equal(db.hostname, '127.0.0.1');
assert.equal(db.port, '55432');
assert.equal(db.pathname, '/jaazex_erp_test_ci_acceptance');
assert.equal(db.username, 'jaazex_test');
assert.equal(db.searchParams.get('schema'), 'public');
const { assertIsolatedTestDatabase } = require('../dist/config/test-database');
assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);

const { prisma } = require('../dist/config/database');
const { AccountingService } = require('../dist/services/accounting.service');
const { FIXTURE_SCENARIOS, validateLedgerSnapshot } = require('../scripts/browser-ledger-contract.cjs');
after(async () => { await prisma.$disconnect(); });

test('four fictional CI company scenarios preserve tax flags and tenant-scoped accounting', async () => {
  const tag = randomUUID().replaceAll('-', '');
  const ownerRole = await prisma.role.create({ data: { name: 'CI_ACCOUNT_OWNER_' + tag, isSystem: false } });
  const restrictedRole = await prisma.role.create({ data: { name: 'CI_ACCOUNT_RESTRICTED_' + tag, isSystem: false } });
  const scenarios = new Map();

  // These are independent ephemeral CI records, NOT browser acceptance fixtures.
  for (const [index, scenario] of FIXTURE_SCENARIOS.entries()) {
    const india = scenario.country === 'INDIA';
    const company = await prisma.company.create({ data: {
      companyCode: 'CI-LEDGER-' + index + '-' + tag,
      name: 'Fictional ' + scenario.key, country: scenario.country,
      currency: scenario.currency, state: india ? 'Kerala' : 'Dubai',
    } });
    const user = await prisma.user.create({ data: {
      companyId: company.id, roleId: scenario.restricted ? restrictedRole.id : ownerRole.id,
      email: 'ci-ledger-' + index + '-' + tag + '@ci.invalid', fullName: 'Synthetic operator ' + index,
      passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
    } });
    const config = await prisma.companyTaxConfig.create({ data: {
      companyId: company.id, taxRegime: scenario.taxRegime,
      state: india ? 'Kerala' : 'Dubai',
      gstin: scenario.hasGstin ? '32ABCDE1234F1Z5' : null,
      trn: india ? null : '100123456789003',
      taxRegistrationType: scenario.registered ? 'REGULAR' : 'UNREGISTERED',
      taxRegistrationStatus: scenario.registered ? 'ACTIVE' : 'INACTIVE',
      isRegistered: scenario.registered,
    } });
    assert.equal(config.isRegistered, scenario.registered);
    assert.equal(Boolean(config.gstin), scenario.hasGstin);
    assert.equal(config.taxRegime, scenario.taxRegime);
    assert.equal(config.companyId, company.id);
    assert.equal(await prisma.userPermissionGrant.count({ where: { userId: user.id } }), 0,
      'The scenario rehearsal must not grant permissions');
    scenarios.set(scenario.key, { company, user, config });
  }
  assert.equal(scenarios.size, 4);
  // Read persisted fictional records back instead of trusting only creation return values.
  const expectedScenarios = [...scenarios.entries()];
  const persistedCompanies = await prisma.company.findMany({
    where: { id: { in: expectedScenarios.map(([, f]) => f.company.id) } },
    select: { id: true, country: true, currency: true },
  });
  const persistedUsers = await prisma.user.findMany({
    where: { id: { in: expectedScenarios.map(([, f]) => f.user.id) } },
    select: { id: true, companyId: true, roleId: true, status: true },
  });
  const persistedTax = await prisma.companyTaxConfig.findMany({
    where: { companyId: { in: expectedScenarios.map(([, f]) => f.company.id) } },
    select: { companyId: true, taxRegime: true, isRegistered: true, gstin: true,
      taxRegistrationType: true, taxRegistrationStatus: true },
  });
  assert.equal(persistedCompanies.length, 4, 'Expected four distinct persisted companies');
  assert.equal(persistedUsers.length, 4, 'Expected four distinct persisted users');
  assert.equal(persistedTax.length, 4, 'Expected four tenant-owned persisted tax configs');
  for (const [scenarioKey, f] of expectedScenarios) {
    const descriptor = FIXTURE_SCENARIOS.find(x => x.key === scenarioKey);
    assert(descriptor);
    const company = persistedCompanies.find(x => x.id === f.company.id);
    const user = persistedUsers.find(x => x.id === f.user.id);
    const tax = persistedTax.find(x => x.companyId === f.company.id);
    assert(company && user && tax, 'Missing persisted scenario ' + scenarioKey);
    assert.equal(company.country, descriptor.country);
    assert.equal(company.currency, descriptor.currency);
    assert.equal(user.companyId, company.id, 'Persisted actor belongs to wrong tenant');
    assert.equal(user.roleId, descriptor.restricted ? restrictedRole.id : ownerRole.id);
    assert.equal(user.status, 'ACTIVE');
    assert.equal(tax.taxRegime, descriptor.taxRegime);
    assert.equal(tax.isRegistered, descriptor.registered);
    assert.equal(Boolean(tax.gstin), descriptor.hasGstin);
    assert.equal(tax.taxRegistrationType, descriptor.registered ? 'REGULAR' : 'UNREGISTERED');
    assert.equal(tax.taxRegistrationStatus, descriptor.registered ? 'ACTIVE' : 'INACTIVE');
    assert.equal(await prisma.userPermissionGrant.count({
      where: { userId: user.id, companyId: company.id },
    }), 0, 'CI reconciliation must not grant permissions');
  }
  const india = scenarios.get('india-unregistered'), uae = scenarios.get('uae-vat');
  assert.equal(india.config.taxRegistrationType, 'UNREGISTERED');
  assert.equal(india.config.taxRegistrationStatus, 'INACTIVE');
  assert.equal(india.company.currency, 'INR');
  assert.equal(uae.company.currency, 'AED');

  async function accountsFor(f) {
    const codes = [
      ['AR', 'Receivables', 'ASSET'],
      ['SALES', 'Sales Revenue', 'INCOME'],
      ['TAX', 'Output Tax', 'LIABILITY'],
      ['BANK', 'Bank Account', 'ASSET'],
      ['AP', 'Accounts Payable', 'LIABILITY'],
      ['CLEAR', 'Inventory Clearing', 'ASSET'],
    ];
    const result = {};
    for (const [code, name, type] of codes) {
      result[code] = await prisma.account.create({ data: {
        companyId: f.company.id, code, name, type, isActive: true, isGroup: false,
      } });
    }
    return result;
  }
  const indiaAcc = await accountsFor(india);
  const uaeAcc = await accountsFor(uae);
  function mapping(a) {
    return {
      accountsReceivableId: a.AR.id, salesRevenueId: a.SALES.id,
      outputTaxLiabilityId: a.TAX.id, defaultBankAccountId: a.BANK.id,
      accountsPayableId: a.AP.id, inventoryClearingAccountId: a.CLEAR.id,
    };
  }

  // A foreign-tenant account must fail before any mapping is persisted.
  await assert.rejects(
    AccountingService.updateAccountMappings(india.company.id, india.user.id, {
      ...mapping(indiaAcc), accountsReceivableId: uaeAcc.AR.id,
    }),
    error => error.code === 'INVALID_AR_ACCOUNT',
  );
  assert.equal(await prisma.companyAccountMapping.count({ where: { companyId: india.company.id } }), 0);
  const indiaMap = await AccountingService.updateAccountMappings(
    india.company.id, india.user.id, mapping(indiaAcc));
  const uaeMap = await AccountingService.updateAccountMappings(
    uae.company.id, uae.user.id, mapping(uaeAcc));
  assert.equal(indiaMap.companyId, india.company.id);
  assert.equal(uaeMap.companyId, uae.company.id);
  assert.equal((await prisma.companyAccountMapping.findUniqueOrThrow({
    where: { companyId: india.company.id },
  })).accountsPayableId, indiaAcc.AP.id);

  const periodData = { name: 'October 2026 fictional', startDate: '2026-10-01', endDate: '2026-10-31' };
  const indiaPeriod = await AccountingService.createAccountingPeriod(
    india.company.id, india.user.id, periodData);
  const uaePeriod = await AccountingService.createAccountingPeriod(
    uae.company.id, uae.user.id, periodData);
  assert.equal(indiaPeriod.status, 'OPEN');
  assert.equal(uaePeriod.status, 'OPEN');
  await assert.rejects(
    AccountingService.createAccountingPeriod(india.company.id, india.user.id, periodData),
    error => error.code === 'ACCOUNTING_PERIOD_OVERLAP',
  );
  assert.equal(await prisma.accountingPeriod.count({ where: { companyId: india.company.id } }), 1);

  function entry(a, amount, suffix) {
    return { entryDate: '2026-10-20', description: 'Fictional balanced ledger entry ' + suffix,
      status: 'POSTED', requestId: 'CI-' + tag + '-' + suffix, sourceType: 'MANUAL', sourceId: 'CI-' + suffix,
      lines: [
        { accountId: a.BANK.id, debit: amount, credit: '0' },
        { accountId: a.SALES.id, debit: '0', credit: amount },
      ],
    };
  }
  const inputIndia = entry(indiaAcc, '70.25', 'IN');
  const postedIndia = await AccountingService.createJournalEntry(
    india.company.id, india.user.id, inputIndia);
  assert.equal(postedIndia.status, 'POSTED');
  assert.equal(postedIndia.companyId, india.company.id);
  // Rejected/replayed journal operations must preserve the persisted ledger and posting audit.
  // Fingerprint all four synthetic tenants, including negative-control companies.
  async function postedLedgerFingerprint() {
    const journals = await prisma.journalEntry.findMany({
      where: { companyId: { in: [...scenarios.values()].map(f => f.company.id) } },
      select: {
        id: true, companyId: true, status: true, totalDebit: true, totalCredit: true,
        lines: {
          select: { id: true, accountId: true, debit: true, credit: true },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: { id: 'asc' },
    });
    const postingAudits = await prisma.auditLog.findMany({
      where: {
        companyId: { in: [...scenarios.values()].map(f => f.company.id) },
        event: 'JOURNAL_ENTRY_POSTED',
      },
      select: { id: true, companyId: true, event: true, details: true },
      orderBy: { id: 'asc' },
    });
    return JSON.stringify({
      journals: journals.map(j => ({
        id: j.id, companyId: j.companyId, status: j.status,
        totalDebit: j.totalDebit.toFixed(2), totalCredit: j.totalCredit.toFixed(2),
        lines: j.lines.map(line => ({
          id: line.id, accountId: line.accountId,
          debit: line.debit.toFixed(2), credit: line.credit.toFixed(2),
        })),
      })),
      postingAudits,
    });
  }
  const beforeRefusals = await postedLedgerFingerprint();
  const repeated = await AccountingService.createJournalEntry(
    india.company.id, india.user.id, inputIndia);
  assert.equal(repeated.id, postedIndia.id);
  assert.equal(repeated.replayed, true);
  await assert.rejects(
    AccountingService.createJournalEntry(india.company.id, india.user.id, {
      ...inputIndia, description: 'Different payload sharing a request ID',
    }),
    error => error.code === 'JOURNAL_REQUEST_CONFLICT',
  );
  await assert.rejects(
    AccountingService.createJournalEntry(india.company.id, india.user.id, {
      ...entry(indiaAcc, '2.00', 'FOREIGN'), lines: [
        { accountId: uaeAcc.BANK.id, debit: '2.00', credit: '0' },
        { accountId: indiaAcc.SALES.id, debit: '0', credit: '2.00' },
      ],
    }),
    error => error.code === 'CROSS_COMPANY_OR_INVALID_ACCOUNT',
  );
  assert.equal(await postedLedgerFingerprint(), beforeRefusals,
    'Replay, conflicting request, and cross-company account denial must not change journals or posting audits');

  // Closing one tenant's period may not prevent another tenant's posting.
  await AccountingService.closeAccountingPeriod(india.company.id, india.user.id, indiaPeriod.id);
  assert.equal((await prisma.accountingPeriod.findUniqueOrThrow({
    where: { id: indiaPeriod.id },
  })).status, 'CLOSED');
  await assert.rejects(
    AccountingService.createJournalEntry(india.company.id, india.user.id,
      entry(indiaAcc, '1.00', 'CLOSED')),
    error => error.code === 'ACCOUNTING_PERIOD_CLOSED',
  );
  assert.equal(await postedLedgerFingerprint(), beforeRefusals,
    'Closed-period refusal must preserve journal and posting audit records');
  assert.equal(await prisma.journalEntry.count({ where: { companyId: india.company.id } }), 1,
    'India closed-period rejection must not create another journal');

  const postedUae = await AccountingService.createJournalEntry(
    uae.company.id, uae.user.id, entry(uaeAcc, '12.00', 'AE'));
  assert.equal(postedUae.status, 'POSTED');

  const companyIds = [...scenarios.values()].map(f => f.company.id);
  const journals = await prisma.journalEntry.findMany({
    where: { companyId: { in: companyIds } },
    include: { lines: { select: { accountId: true, debit: true, credit: true } } },
  });
  const audits = await prisma.auditLog.findMany({ where: { companyId: { in: companyIds } } });
  assert.equal(journals.length, 2, 'Rejected/replayed entries cannot create duplicate journals');
  // Reconcile the exact journal population against all four persisted scenarios.
  // A correct global total alone could conceal a journal under the wrong company.
  assert.deepEqual(
    journals.map(j => j.companyId).sort(),
    [india.company.id, uae.company.id].sort(),
    'Only the reviewed unregistered-India and UAE scenarios may have journal rows',
  );
  for (const scenarioKey of ['india-registered', 'india-restricted']) {
    const fixture = scenarios.get(scenarioKey);
    assert(fixture, 'Missing negative-control tenant ' + scenarioKey);
    assert.equal(await prisma.journalEntry.count({
      where: { companyId: fixture.company.id },
    }), 0, scenarioKey + ' must not inherit another company journal');
    assert.equal(await prisma.companyAccountMapping.count({
      where: { companyId: fixture.company.id },
    }), 0, scenarioKey + ' must not inherit another company account mapping');
    assert.equal(await prisma.accountingPeriod.count({
      where: { companyId: fixture.company.id },
    }), 0, scenarioKey + ' must not inherit another company accounting period');
    assert.equal(audits.filter(a => a.companyId === fixture.company.id &&
      a.event === 'JOURNAL_ENTRY_POSTED').length, 0,
      scenarioKey + ' must not inherit posting audit records');
  }
  assert.equal(await prisma.userPermissionGrant.count({
    where: { userId: { in: [...scenarios.values()].map(f => f.user.id) } },
  }), 0, 'No four-scenario user may acquire an unintended permission');

  const ledger = validateLedgerSnapshot({
    companies: [...scenarios.values()].map(f => ({ id: f.company.id, currency: f.company.currency })),
    accounts: await prisma.account.findMany({
      where: { companyId: { in: companyIds } }, select: { id: true, companyId: true, isGroup: true },
    }),
    journals, audits,
  });
  assert.equal(ledger.journalCount, 2);
  assert.equal(ledger.postedCount, 2);
  assert.deepEqual(ledger.postedTotals.map(x => x.amount).sort(), ['12.00', '70.25']);
  assert.equal(ledger.postedTotals.find(x => x.companyId === india.company.id).currency, 'INR');
  assert.equal(ledger.postedTotals.find(x => x.companyId === uae.company.id).currency, 'AED');
  assert.equal(audits.filter(a => a.event === 'JOURNAL_ENTRY_POSTED' &&
    a.details?.entityId === postedIndia.id).length, 1, 'Replay must not create another posting audit');
  // Prove one tenant-owned posting audit per successful journal, not merely one
  // matching India audit among additional or cross-tenant posting records.
  const postingAudits = audits.filter(a => a.event === 'JOURNAL_ENTRY_POSTED');
  assert.equal(postingAudits.length, 2,
    'Exactly two successful postings must emit exactly two posting audits');
  assert.deepEqual(
    postingAudits.map(a => [a.companyId, a.details?.entityId].join(':')).sort(),
    [
      [india.company.id, postedIndia.id].join(':'),
      [uae.company.id, postedUae.id].join(':'),
    ].sort(),
    'Each successful journal must have one audit in its own tenant',
  );
  assert.equal(await prisma.accountingPeriod.count({
    where: { companyId: uae.company.id, status: 'OPEN' },
  }), 1);
});
