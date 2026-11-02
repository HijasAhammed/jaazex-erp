'use strict';
// OFFLINE-ONLY acceptance contract. Does not connect to databases, provision
// users, read credentials, or modify the guarded browser launcher.
const POSTING_AUDITS = Object.freeze({
  SALES_INVOICE: ['INVOICE_POSTED_TO_LEDGER', 'invoiceId'],
  CUSTOMER_PAYMENT: ['PAYMENT_POSTED_TO_LEDGER', 'paymentId'],
  SUPPLIER_INVOICE: ['SUPPLIER_INVOICE_POSTED_TO_LEDGER', 'billId'],
  SUPPLIER_PAYMENT: ['SUPPLIER_PAYMENT_POSTED_TO_LEDGER', 'paymentId'],
});
const FIXTURE_SCENARIOS = Object.freeze([
  Object.freeze({ key: 'india-registered', country: 'INDIA', currency: 'INR', taxRegime: 'GST', registered: true, restricted: false, hasGstin: true }),
  Object.freeze({ key: 'uae-vat', country: 'UAE', currency: 'AED', taxRegime: 'VAT', registered: true, restricted: false, hasGstin: false }),
  Object.freeze({ key: 'india-restricted', country: 'INDIA', currency: 'INR', taxRegime: 'GST', registered: true, restricted: true, hasGstin: true }),
  Object.freeze({ key: 'india-unregistered', country: 'INDIA', currency: 'INR', taxRegime: 'GST', registered: false, restricted: false, hasGstin: false }),
]);
function deny(code) { const error = new Error(code); error.code = code; throw error; }
function list(value) { if (!Array.isArray(value)) deny('INVALID_LEDGER_SNAPSHOT'); return value; }
function key(value) { if (typeof value !== 'string' || !value.trim()) deny('INVALID_LEDGER_ID'); return value; }
// Prisma.Decimal.toString(), numeric literals and numeric strings are accepted.
// Reject exponents, negative amounts, fractions below a cent and unsafe numbers.
function money(value) {
  if (typeof value === 'number' && (!Number.isSafeInteger(value * 100) || !Number.isFinite(value))) deny('INVALID_LEDGER_AMOUNT');
  const text = String(value);
  if (!/^(0|[1-9][0-9]*)(\.[0-9]{1,2})?$/.test(text)) deny('INVALID_LEDGER_AMOUNT');
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
}
function validateLedgerSnapshot(input) {
  if (!input || typeof input !== 'object') deny('INVALID_LEDGER_SNAPSHOT');
  const companies = new Map();
  for (const c of list(input.companies)) {
    const id = key(c?.id);
    if (companies.has(id) || !['INR', 'AED'].includes(c.currency)) deny('INVALID_LEDGER_COMPANY');
    companies.set(id, c.currency);
  }
  const accounts = new Map();
  for (const a of list(input.accounts)) {
    const id = key(a?.id), companyId = key(a?.companyId);
    if (accounts.has(id) || !companies.has(companyId)) deny('INVALID_LEDGER_ACCOUNT');
    accounts.set(id, a);
  }
  const journals = new Set(), numbers = new Set(), requests = new Set(), sources = new Set();
  const audits = list(input.audits);
  const totals = new Map();
  let posted = 0;
  for (const j of list(input.journals)) {
    const id = key(j?.id), companyId = key(j?.companyId);
    if (journals.has(id)) deny('DUPLICATE_LEDGER_JOURNAL');
    journals.add(id);
    if (!companies.has(companyId) || j.currency !== companies.get(companyId)) deny('LEDGER_TENANT_CURRENCY_MISMATCH');
    const n = companyId + '\u0000' + key(j.entryNumber);
    if (numbers.has(n)) deny('DUPLICATE_LEDGER_NUMBER');
    numbers.add(n);
    if (j.requestId != null) {
      const r = companyId + '\u0000' + key(j.requestId);
      if (requests.has(r)) deny('DUPLICATE_LEDGER_REQUEST');
      requests.add(r);
    }
    if ((j.sourceType == null) !== (j.sourceId == null)) deny('INCOMPLETE_LEDGER_SOURCE');
    if (j.sourceType != null) {
      const source = companyId + '\u0000' + key(j.sourceType) + '\u0000' + key(j.sourceId);
      if (sources.has(source)) deny('DUPLICATE_LEDGER_SOURCE');
      sources.add(source);
    }
    if (!['POSTED', 'DRAFT'].includes(j.status)) deny('INVALID_LEDGER_STATUS');
    let debit = 0n, credit = 0n;
    const lines = list(j.lines);
    for (const line of lines) {
      const account = accounts.get(key(line?.accountId));
      if (!account || account.companyId !== companyId || account.isGroup === true) deny('CROSS_TENANT_LEDGER_ACCOUNT');
      const d = money(line.debit), c = money(line.credit);
      if ((d === 0n) === (c === 0n)) deny('INVALID_LEDGER_LINE');
      debit += d; credit += c;
    }
    if (j.status === 'POSTED') {
      if (!j.postedById || !j.postedAt || lines.length < 2) deny('INCOMPLETE_LEDGER_POSTING');
      if (!['string', 'object'].includes(typeof j.postedAt) || Number.isNaN(new Date(j.postedAt).getTime())) deny('INCOMPLETE_LEDGER_POSTING');
      if (debit === 0n || debit !== credit || money(j.totalDebit) !== debit || money(j.totalCredit) !== credit) deny('UNBALANCED_LEDGER_POSTING');
      const rule = j.sourceType == null || j.sourceType === 'MANUAL'
        ? ['JOURNAL_ENTRY_POSTED', null] : POSTING_AUDITS[j.sourceType];
      if (!rule) deny('UNREVIEWED_LEDGER_SOURCE');
      const matching = audits.filter(a => a.companyId === companyId && a.event === rule[0]
        && a.details?.entity === 'JOURNAL_ENTRY' && a.details.entityId === id
        && (rule[1] === null || a.details[rule[1]] === j.sourceId));
      if (matching.length !== 1) deny('LEDGER_POSTING_AUDIT_MISMATCH');
      posted++;
      const group = companyId + '\u0000' + j.currency;
      totals.set(group, (totals.get(group) || 0n) + debit);
    } else {
      if (j.postedAt || j.postedById) deny('DRAFT_LEDGER_POSTING_METADATA');
    }
  }
  return {
    journalCount: journals.size,
    postedCount: posted,
    postedTotals: [...totals].map(([id, amount]) => {
      const [companyId, currency] = id.split('\u0000');
      return { companyId, currency, amount: (amount / 100n).toString() + '.' + (amount % 100n).toString().padStart(2, '0') };
    }).sort((a, b) => a.companyId.localeCompare(b.companyId)),
  };
}
module.exports = { FIXTURE_SCENARIOS, validateLedgerSnapshot };
