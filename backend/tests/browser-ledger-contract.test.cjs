'use strict';
// Pure contract checks only. No DB, migrations, browser or Stage 2 operations.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FIXTURE_SCENARIOS, validateLedgerSnapshot } = require('../scripts/browser-ledger-contract.cjs');
const iso = '2026-10-28T12:00:00.000Z';
function fixture() {
  return {
    companies: [{ id: 'india', currency: 'INR' }, { id: 'uae', currency: 'AED' }],
    accounts: [
      { id: 'in-bank', companyId: 'india' }, { id: 'in-ap', companyId: 'india' },
      { id: 'ae-bank', companyId: 'uae' }, { id: 'ae-revenue', companyId: 'uae' },
    ],
    journals: [
      { id: 'j-in', companyId: 'india', currency: 'INR', entryNumber: 'IN-1', status: 'POSTED',
        requestId: 'r1', sourceType: 'SUPPLIER_PAYMENT', sourceId: 'pay1', postedById: 'user-in',
        postedAt: iso, totalDebit: '40.25', totalCredit: '40.25', lines: [
          { accountId: 'in-ap', debit: '40.25', credit: '0' },
          { accountId: 'in-bank', debit: '0', credit: '40.25' },
        ] },
      { id: 'j-ae', companyId: 'uae', currency: 'AED', entryNumber: 'AE-1', status: 'POSTED',
        sourceType: 'MANUAL', sourceId: 'ref1', postedById: 'user-ae', postedAt: iso,
        totalDebit: '12', totalCredit: '12.00', lines: [
          { accountId: 'ae-bank', debit: '12.00', credit: '0.00' },
          { accountId: 'ae-revenue', debit: '0', credit: '12' },
        ] },
    ],
    audits: [
      { companyId: 'india', event: 'SUPPLIER_PAYMENT_POSTED_TO_LEDGER',
        details: { entity: 'JOURNAL_ENTRY', entityId: 'j-in', paymentId: 'pay1' } },
      { companyId: 'uae', event: 'JOURNAL_ENTRY_POSTED',
        details: { entity: 'JOURNAL_ENTRY', entityId: 'j-ae' } },
    ],
  };
}
function fails(mutate, code) {
  const f = fixture();
  mutate(f);
  assert.throws(() => validateLedgerSnapshot(f), e => e.code === code, code);
}
test('fixture scenario plan includes unregistered India without creating records', () => {
  assert.deepEqual(FIXTURE_SCENARIOS.map(s => s.key), ['india-registered', 'uae-vat', 'india-restricted', 'india-unregistered']);
  assert.equal(FIXTURE_SCENARIOS.filter(s => s.country === 'INDIA' && !s.registered).length, 1);
  assert.equal(FIXTURE_SCENARIOS.find(s => s.key === 'india-unregistered').hasGstin, false);
  assert.equal(FIXTURE_SCENARIOS.filter(s => s.restricted).length, 1);
  assert.equal(Object.isFrozen(FIXTURE_SCENARIOS), true);
});
test('reconciles posted journals independently by tenant and currency', () => {
  assert.deepEqual(validateLedgerSnapshot(fixture()), { journalCount: 2, postedCount: 2, postedTotals: [
    { companyId: 'india', currency: 'INR', amount: '40.25' },
    { companyId: 'uae', currency: 'AED', amount: '12.00' },
  ] });
});
test('permits a draft without posting metadata or a posting audit', () => {
  const f = fixture();
  f.journals.push({ id: 'draft', companyId: 'india', currency: 'INR', status: 'DRAFT', entryNumber: 'IN-2',
    totalDebit: '0', totalCredit: '0', lines: [] });
  assert.equal(validateLedgerSnapshot(f).journalCount, 3);
  f.journals[2].postedAt = iso;
  assert.throws(() => validateLedgerSnapshot(f), e => e.code === 'DRAFT_LEDGER_POSTING_METADATA');
});
test('denies cross-tenant ledger account and wrong currency', () => {
  fails(f => { f.journals[0].lines[0].accountId = 'ae-bank'; }, 'CROSS_TENANT_LEDGER_ACCOUNT');
  fails(f => { f.journals[0].currency = 'AED'; }, 'LEDGER_TENANT_CURRENCY_MISMATCH');
});
test('denies unbalanced, double-sided, fractional-cent and misleading header totals', () => {
  fails(f => { f.journals[0].lines[1].credit = '39.25'; }, 'UNBALANCED_LEDGER_POSTING');
  fails(f => { f.journals[0].lines[0].credit = '2'; }, 'INVALID_LEDGER_LINE');
  fails(f => { f.journals[0].lines[0].debit = '40.251'; }, 'INVALID_LEDGER_AMOUNT');
  fails(f => { f.journals[0].totalDebit = '40.26'; }, 'UNBALANCED_LEDGER_POSTING');
});
test('denies duplicate source id, request id and journal number within a tenant', () => {
  fails(f => { f.journals[1].companyId = 'india'; f.journals[1].currency = 'INR'; f.journals[1].entryNumber = 'IN-1'; }, 'DUPLICATE_LEDGER_NUMBER');
  fails(f => { f.journals[1].companyId = 'india'; f.journals[1].currency = 'INR'; f.journals[1].requestId = 'r1'; }, 'DUPLICATE_LEDGER_REQUEST');
  fails(f => { f.journals[1].companyId = 'india'; f.journals[1].currency = 'INR'; f.journals[1].sourceType = 'SUPPLIER_PAYMENT'; f.journals[1].sourceId = 'pay1'; }, 'DUPLICATE_LEDGER_SOURCE');
});
test('requires exactly one tenant-bound matching posting audit', () => {
  fails(f => { f.audits.pop(); }, 'LEDGER_POSTING_AUDIT_MISMATCH');
  fails(f => { f.audits.push({ ...f.audits[0] }); }, 'LEDGER_POSTING_AUDIT_MISMATCH');
  fails(f => { f.audits[0].companyId = 'uae'; }, 'LEDGER_POSTING_AUDIT_MISMATCH');
  fails(f => { f.audits[0].details.paymentId = 'other-payment'; }, 'LEDGER_POSTING_AUDIT_MISMATCH');
});
test('rejects unreviewed sources, malformed posting metadata and incomplete source identity', () => {
  fails(f => { f.journals[0].sourceType = 'UNREVIEWED'; }, 'UNREVIEWED_LEDGER_SOURCE');
  fails(f => { f.journals[0].postedById = null; }, 'INCOMPLETE_LEDGER_POSTING');
  fails(f => { f.journals[0].sourceId = null; }, 'INCOMPLETE_LEDGER_SOURCE');
});
