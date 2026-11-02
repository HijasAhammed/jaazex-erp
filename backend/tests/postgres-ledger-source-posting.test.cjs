'use strict';
// CI-ONLY source-to-ledger service checks on disposable localhost PostgreSQL.
// Not the protected browser Stage 2 fixture. Source records here are seeded
// directly for narrow posting-policy verification, not a full document workflow.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
assert.equal(process.env.GITHUB_ACTIONS, 'true', 'GitHub runner required');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE, 'true');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
const url = new URL(process.env.TEST_DATABASE_URL);
assert.equal(url.protocol, 'postgresql:');
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.port, '55432');
assert.equal(url.pathname, '/jaazex_erp_test_ci_acceptance');
assert.equal(url.username, 'jaazex_test');
assert.equal(url.searchParams.get('schema'), 'public');
require('../dist/config/test-database').assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);

const { prisma } = require('../dist/config/database');
const { AccountingService } = require('../dist/services/accounting.service');
const { validateLedgerSnapshot } = require('../scripts/browser-ledger-contract.cjs');
const { validateLedgerSources } = require('../scripts/browser-ledger-sources.cjs');
after(async () => { await prisma.$disconnect(); });

test('source postings reconcile and prohibited tax/expense writes leave zero GL drift', async () => {
  const tag = randomUUID().replaceAll('-', '');
  const day = new Date('2026-10-20T00:00:00.000Z');
  const paymentDay = new Date('2026-10-21T00:00:00.000Z');
  const role = await prisma.role.create({ data: { name: 'CI_POSTING_' + tag, isSystem: false } });
  async function company(code, country, currency) {
    const c = await prisma.company.create({ data: {
      companyCode: 'CI-SOURCE-' + code + '-' + tag, name: 'Synthetic source ' + code,
      country, currency, status: 'ACTIVE',
    } });
    const user = await prisma.user.create({ data: {
      companyId: c.id, roleId: role.id,
      email: 'ci-source-' + code + '-' + tag + '@ci.invalid',
      fullName: 'CI source operator', passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
    } });
    const ids = {};
    for (const [accountCode, type] of [
      ['AR','ASSET'], ['REV','INCOME'], ['TAX','LIABILITY'],
      ['BANK','ASSET'], ['AP','LIABILITY'], ['CLEAR','ASSET'],
    ]) ids[accountCode] = (await prisma.account.create({ data: {
      companyId: c.id, code: accountCode, name: 'Synthetic ' + accountCode,
      type, isActive: true, isGroup: false,
    } })).id;
    await AccountingService.updateAccountMappings(c.id, user.id, {
      accountsReceivableId: ids.AR, salesRevenueId: ids.REV,
      outputTaxLiabilityId: ids.TAX, defaultBankAccountId: ids.BANK,
      accountsPayableId: ids.AP, inventoryClearingAccountId: ids.CLEAR,
    });
    await AccountingService.createAccountingPeriod(c.id, user.id, {
      name: 'Source posting October 2026', startDate: '2026-10-01', endDate: '2026-10-31',
    });
    return { c, user, ids };
  }
  const india = await company('IN', 'INDIA', 'INR');
  const uae = await company('AE', 'UAE', 'AED');
  const customer = await prisma.customer.create({ data: {
    companyId: india.c.id, customerCode: 'CI-CUST-' + tag, name: 'Synthetic customer',
    country: 'INDIA', currency: 'INR',
  } });
  const supplier = await prisma.supplier.create({ data: {
    companyId: uae.c.id, supplierCode: 'CI-SUP-' + tag,
    name: 'Synthetic supplier', country: 'UAE', currency: 'AED',
  } });

  // The source documents are deliberately structural CI-only records.
  // The billing/receiving and invoice-finalization APIs have separate suites.
  const invoice = await prisma.salesInvoice.create({ data: {
    companyId: india.c.id, customerId: customer.id, createdByUserId: india.user.id,
    invoiceNumber: 'CI-INV-' + tag, status: 'DRAFT', invoiceDate: day,
    dueDate: paymentDay, currency: 'INR', subtotal: '100.00',
    taxableAmount: '100.00', totalTax: '18.00', totalAmount: '118.00',
    balanceAmount: '118.00', taxRegime: 'GST', taxTreatment: 'INTRA_STATE',
  } });
  async function count(companyId) { return prisma.journalEntry.count({ where: { companyId } }); }
  const noDraft = await count(india.c.id);
  await assert.rejects(
    AccountingService.postSalesInvoiceToLedger(india.c.id, india.user.id, invoice.id),
    error => error.code === 'INVOICE_NOT_FINALIZED',
  );
  assert.equal(await count(india.c.id), noDraft);
  await assert.rejects(
    AccountingService.postSalesInvoiceToLedger(uae.c.id, uae.user.id, invoice.id),
    error => error.code === 'INVOICE_NOT_FOUND',
  );
  assert.equal(await count(uae.c.id), 0);

  await prisma.salesInvoice.update({ where: { id: invoice.id }, data: {
    status: 'FINALIZED', finalizedAt: new Date('2026-10-20T12:00:00.000Z'),
  } });
  const requestSales = 'ci-source-sales-' + tag;
  const postedInvoice = await AccountingService.postSalesInvoiceToLedger(
    india.c.id, india.user.id, invoice.id, requestSales);
  assert.equal(postedInvoice.replayed, false);
  assert.equal(postedInvoice.journal.status, 'POSTED');
  assert.equal(postedInvoice.journal.sourceType, 'SALES_INVOICE');
  assert.equal(postedInvoice.journal.lines.length, 3, 'Sales invoice should include output tax');
  assert.equal(postedInvoice.journal.totalDebit.toFixed(2), '118.00');
  assert.equal(postedInvoice.journal.totalCredit.toFixed(2), '118.00');
  const salesReplay = await AccountingService.postSalesInvoiceToLedger(
    india.c.id, india.user.id, invoice.id, requestSales);
  assert.equal(salesReplay.replayed, true);
  assert.equal(salesReplay.journal.id, postedInvoice.journal.id);
  assert.equal((await AccountingService.postSalesInvoiceToLedger(
    india.c.id, india.user.id, invoice.id, 'ci-retry-sales-' + tag)).journal.id,
  postedInvoice.journal.id, 'Source uniqueness survives a different retry key');

  const otherInvoice = await prisma.salesInvoice.create({ data: {
    companyId: india.c.id, customerId: customer.id, createdByUserId: india.user.id,
    invoiceNumber: 'CI-INV-OTHER-' + tag, status: 'FINALIZED',
    invoiceDate: day, dueDate: paymentDay, currency: 'INR',
    totalAmount: '1.00', totalTax: '0.00',
  } });
  await assert.rejects(AccountingService.postSalesInvoiceToLedger(
    india.c.id, india.user.id, otherInvoice.id, requestSales),
  error => error.code === 'JOURNAL_REQUEST_CONFLICT');
  assert.equal(await count(india.c.id), 1);

  const customerPayment = await prisma.customerPayment.create({ data: {
    companyId: india.c.id, customerId: customer.id,
    salesInvoiceId: invoice.id, createdByUserId: india.user.id,
    paymentNumber: 'CI-CUSTPAY-' + tag, paymentDate: paymentDay,
    amount: '40.25', currency: 'INR', paymentMethod: 'BANK_TRANSFER',
  } });
  const postedReceipt = await AccountingService.postCustomerPaymentToLedger(
    india.c.id, india.user.id, customerPayment.id, 'ci-customer-' + tag);
  assert.equal(postedReceipt.journal.sourceType, 'CUSTOMER_PAYMENT');
  assert.equal(postedReceipt.journal.totalDebit.toFixed(2), '40.25');
  assert.equal(postedReceipt.journal.lines.length, 2);
  assert.equal((await AccountingService.postCustomerPaymentToLedger(
    india.c.id, india.user.id, customerPayment.id, 'ci-customer-' + tag)).replayed, true);

  async function supplierBill(suffix, tax, total) {
    return prisma.supplierInvoice.create({ data: {
      companyId: uae.c.id, supplierId: supplier.id,
      supplierInvoiceNumber: 'CI-VENDOR-' + suffix + '-' + tag,
      supplierInvoiceReferenceNormalized: ('CI-VENDOR-' + suffix + '-' + tag).toUpperCase(),
      internalRefNumber: 'CI-BILL-' + suffix + '-' + tag,
      createdByUserId: uae.user.id, status: 'FINALIZED',
      finalizedAt: new Date('2026-10-20T12:00:00.000Z'),
      currency: 'AED', invoiceDate: day, dueDate: paymentDay,
      subtotal: '100.00', taxableAmount: '100.00',
      totalTax: tax, totalAmount: total, balanceAmount: total,
      taxRegime: 'VAT', taxTreatment: 'STANDARD_VAT',
    } });
  }
  const taxed = await supplierBill('TAXED', '5.00', '105.00');
  const beforeTaxBlocked = await count(uae.c.id);
  await assert.rejects(
    AccountingService.postSupplierBillToLedger(uae.c.id, uae.user.id, taxed.id, 'ci-bill-tax-' + tag),
    error => error.code === 'INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED',
  );
  assert.equal(await count(uae.c.id), beforeTaxBlocked);
  assert.equal(await prisma.auditLog.count({ where: {
    companyId: uae.c.id, event: 'SUPPLIER_INVOICE_POSTED_TO_LEDGER',
  } }), 0, 'Denied tax recognition must not create posting audits');

  await assert.rejects(
    AccountingService.postExpenseToLedger(uae.c.id, randomUUID()),
    error => error.code === 'EXPENSE_POSTING_POLICY_BLOCKED',
  );
  assert.equal(await count(uae.c.id), beforeTaxBlocked);

  const untaxed = await supplierBill('UNTAXED', '0.00', '100.00');
  const postedBill = await AccountingService.postSupplierBillToLedger(
    uae.c.id, uae.user.id, untaxed.id, 'ci-bill-' + tag);
  assert.equal(postedBill.replayed, false);
  assert.equal(postedBill.journal.sourceType, 'SUPPLIER_INVOICE');
  assert.equal(postedBill.journal.totalDebit.toFixed(2), '100.00');
  assert.equal(postedBill.journal.lines.length, 2);
  assert.equal((await AccountingService.postSupplierBillToLedger(
    uae.c.id, uae.user.id, untaxed.id, 'ci-bill-' + tag)).replayed, true);

  // Source is structurally seeded to isolate the GL journal service. These
  // assertions do not claim that real AP settlement validations were exercised.
  const payment = await prisma.supplierPayment.create({ data: {
    companyId: uae.c.id, supplierId: supplier.id, supplierInvoiceId: untaxed.id,
    createdByUserId: uae.user.id,
    paymentNumber: 'CI-SUPPAY-' + tag, paymentDate: paymentDay,
    amount: '30.00', currency: 'AED', paymentMethod: 'BANK_TRANSFER',
  } });
  const postedPay = await AccountingService.postSupplierPaymentToLedger(
    uae.c.id, uae.user.id, payment.id, 'ci-supplier-pay-' + tag);
  assert.equal(postedPay.journal.sourceType, 'SUPPLIER_PAYMENT');
  assert.equal(postedPay.journal.totalDebit.toFixed(2), '30.00');
  assert.equal(postedPay.journal.lines.length, 2);
  assert.equal((await AccountingService.postSupplierPaymentToLedger(
    uae.c.id, uae.user.id, payment.id, 'ci-supplier-pay-' + tag)).replayed, true);
  await assert.rejects(
    AccountingService.postSupplierPaymentToLedger(india.c.id, india.user.id, payment.id),
    error => error.code === 'SUPPLIER_PAYMENT_NOT_FOUND',
  );

  assert.equal(await count(india.c.id), 2);
  assert.equal(await count(uae.c.id), 2);
  const companyIds = [india.c.id, uae.c.id];
  const audits = await prisma.auditLog.findMany({ where: { companyId: { in: companyIds } } });
  const journals = await prisma.journalEntry.findMany({
    where: { companyId: { in: companyIds } },
    include: { lines: { select: { accountId: true, debit: true, credit: true } } },
  });
  // Source validation is intentionally first-error-wins. A corrupted
  // supplier bill can otherwise be seen through its payment first, raising
  // PARENT_MISMATCH instead of the directly asserted TENANT_MISMATCH.
  // Use explicit business-source order for all in-memory negative cases;
  // PostgreSQL row ordering is unspecified without ORDER BY.
  const sourceOrder = ['SALES_INVOICE','CUSTOMER_PAYMENT','SUPPLIER_INVOICE','SUPPLIER_PAYMENT'];
  journals.sort((a,b) => sourceOrder.indexOf(a.sourceType) - sourceOrder.indexOf(b.sourceType));
  const ledger = validateLedgerSnapshot({
    companies: [india.c, uae.c].map(c => ({ id: c.id, currency: c.currency })),
    accounts: await prisma.account.findMany({
      where: { companyId: { in: companyIds } },
      select: { id: true, companyId: true, isGroup: true },
    }),
    journals, audits,
  });
  // Run the new read-only source contract against documents actually persisted
  // by isolated PostgreSQL. This is separate from the offline/mock regression.
  const sourceDocuments = {
    salesInvoices: await prisma.salesInvoice.findMany({
      where: { companyId: { in: companyIds } },
      select: { id: true, companyId: true, currency: true, status: true, totalAmount: true,
        invoiceDate: true, customerId: true },
    }),
    customerPayments: await prisma.customerPayment.findMany({
      where: { companyId: { in: companyIds } },
      select: { id: true, companyId: true, currency: true, amount: true, paymentDate: true,
        salesInvoiceId: true, customerId: true },
    }),
    supplierInvoices: await prisma.supplierInvoice.findMany({
      where: { companyId: { in: companyIds } },
      select: { id: true, companyId: true, currency: true, status: true, totalAmount: true,
        invoiceDate: true, supplierId: true },
    }),
    supplierPayments: await prisma.supplierPayment.findMany({
      where: { companyId: { in: companyIds } },
      select: { id: true, companyId: true, currency: true, amount: true, paymentDate: true,
        supplierInvoiceId: true, supplierId: true },
    }),
  };
  assert.deepEqual(validateLedgerSources({ journals, sourceDocuments }), { validatedCount: 4 });

  // Deliberately corrupt only the IN-MEMORY snapshot for each negative case.
  // Never mutate real persisted invoices, payments, journals, or audit records.
  function badSource(mutate, code) {
    const snapshot = {
      journals: journals.map(j => ({ ...j })),
      sourceDocuments: Object.fromEntries(Object.entries(sourceDocuments).map(([key, rows]) =>
        [key, rows.map(row => ({ ...row }))])),
    };
    mutate(snapshot);
    assert.throws(() => validateLedgerSources(snapshot), e => e.code === code, code);
  }
  badSource(s => {
    s.sourceDocuments.salesInvoices.find(d => d.id === invoice.id).totalAmount = '118.01';
  }, 'LEDGER_SOURCE_AMOUNT_MISMATCH');
  badSource(s => {
    s.sourceDocuments.customerPayments.find(d => d.id === customerPayment.id).paymentDate =
      new Date('2026-10-22T00:00:00.000Z');
  }, 'LEDGER_SOURCE_DATE_MISMATCH');
  badSource(s => {
    s.sourceDocuments.supplierInvoices.find(d => d.id === untaxed.id).companyId = india.c.id;
  }, 'LEDGER_SOURCE_TENANT_MISMATCH');
  badSource(s => {
    s.sourceDocuments.supplierPayments.find(d => d.id === payment.id).supplierInvoiceId = 'missing-bill';
  }, 'LEDGER_SOURCE_PARENT_MISMATCH');
  badSource(s => {
    s.sourceDocuments.supplierInvoices.find(d => d.id === untaxed.id).status = 'DRAFT';
  }, 'LEDGER_SOURCE_STATUS_MISMATCH');
  // Posting to the taxed supplier bill stays blocked and absent from GL.
  assert.equal(journals.filter(j => j.sourceType === 'SUPPLIER_INVOICE' && j.sourceId === taxed.id).length, 0);
  assert.equal(await prisma.journalEntry.count({ where: { companyId: { in: companyIds } } }), 4,
    'In-memory tampering must not write or duplicate PostgreSQL journals');

  assert.deepEqual(ledger.postedTotals.map(t => [t.companyId, t.currency, t.amount]).sort(),
    [[india.c.id, 'INR', '158.25'], [uae.c.id, 'AED', '130.00']].sort());
  assert.equal(ledger.postedCount, 4);
  for (const j of journals) {
    const relevant = audits.filter(a => a.companyId === j.companyId
      && a.details?.entity === 'JOURNAL_ENTRY' && a.details.entityId === j.id);
    assert.equal(relevant.length, 1, 'Each posting has one matching journal audit');
  }
});
