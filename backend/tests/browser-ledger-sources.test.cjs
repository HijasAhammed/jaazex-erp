'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateLedgerSources } = require('../scripts/browser-ledger-sources.cjs');
const stamp = '2026-10-20T00:00:00.000Z';
function data() {
  return {
    sourceDocuments: {
      salesInvoices: [{ id: 'si', companyId: 'IN', currency: 'INR', status: 'FINALIZED',
        invoiceDate: stamp, totalAmount: '118.00', customerId: 'customer' }],
      customerPayments: [{ id: 'cp', companyId: 'IN', currency: 'INR', paymentDate: stamp,
        amount: '40.25', salesInvoiceId: 'si', customerId: 'customer' }],
      supplierInvoices: [{ id: 'sp', companyId: 'AE', currency: 'AED', status: 'PAID',
        invoiceDate: stamp, totalAmount: '100.00', supplierId: 'supplier' }],
      supplierPayments: [{ id: 'pp', companyId: 'AE', currency: 'AED', paymentDate: stamp,
        amount: '30.00', supplierInvoiceId: 'sp', supplierId: 'supplier' }],
    },
    journals: [
      ['SALES_INVOICE', 'si', 'IN', 'INR', '118.00'],
      ['CUSTOMER_PAYMENT', 'cp', 'IN', 'INR', '40.25'],
      ['SUPPLIER_INVOICE', 'sp', 'AE', 'AED', '100.00'],
      ['SUPPLIER_PAYMENT', 'pp', 'AE', 'AED', '30.00'],
    ].map(([sourceType, sourceId, companyId, currency, total]) => ({
      status: 'POSTED', sourceType, sourceId, companyId, currency, entryDate: stamp,
      totalDebit: total, totalCredit: total,
    })),
  };
}
function denied(change, code) {
  const x = data();
  change(x);
  assert.throws(() => validateLedgerSources(x), error => error.code === code);
}
test('all four posted document sources match amount, date and tenant', () => {
  assert.deepEqual(validateLedgerSources(data()), { validatedCount: 4 });
});
test('manual and draft journals do not require source documents but require all four collections', () => {
  const x = data();
  x.journals.push({ status: 'POSTED', sourceType: 'MANUAL' }, { status: 'DRAFT', sourceType: 'SALES_INVOICE' });
  assert.equal(validateLedgerSources(x).validatedCount, 4);
  delete x.sourceDocuments.salesInvoices;
  assert.throws(() => validateLedgerSources(x), e => e.code === 'SOURCE_COLLECTION_REQUIRED');
});
test('denies missing/duplicate source, changed currency/tenant/amount/date', () => {
  denied(x => { x.sourceDocuments.salesInvoices = []; }, 'LEDGER_SOURCE_NOT_FOUND');
  denied(x => { x.sourceDocuments.salesInvoices.push({ ...x.sourceDocuments.salesInvoices[0] }); }, 'DUPLICATE_SOURCE_DOCUMENT');
  denied(x => { x.sourceDocuments.customerPayments[0].companyId = 'AE'; }, 'LEDGER_SOURCE_TENANT_MISMATCH');
  denied(x => { x.sourceDocuments.customerPayments[0].currency = 'AED'; }, 'LEDGER_SOURCE_TENANT_MISMATCH');
  denied(x => { x.sourceDocuments.supplierPayments[0].amount = '29.99'; }, 'LEDGER_SOURCE_AMOUNT_MISMATCH');
  denied(x => { x.sourceDocuments.supplierPayments[0].paymentDate = '2026-10-21'; }, 'LEDGER_SOURCE_DATE_MISMATCH');
  denied(x => { x.journals[0].totalCredit = '117.00'; }, 'LEDGER_SOURCE_AMOUNT_MISMATCH');
});
test('denies draft source invoices and foreign/mismatched payment parents', () => {
  denied(x => { x.sourceDocuments.salesInvoices[0].status = 'DRAFT'; }, 'LEDGER_SOURCE_STATUS_MISMATCH');
  denied(x => { x.sourceDocuments.supplierInvoices[0].status = 'CANCELLED'; }, 'LEDGER_SOURCE_STATUS_MISMATCH');
  denied(x => { x.sourceDocuments.customerPayments[0].customerId = 'wrong'; }, 'LEDGER_SOURCE_PARENT_MISMATCH');
  denied(x => { x.sourceDocuments.supplierPayments[0].supplierInvoiceId = 'missing'; }, 'LEDGER_SOURCE_PARENT_MISMATCH');
  denied(x => { x.sourceDocuments.supplierInvoices[0].supplierId = 'wrong'; }, 'LEDGER_SOURCE_PARENT_MISMATCH');
});
