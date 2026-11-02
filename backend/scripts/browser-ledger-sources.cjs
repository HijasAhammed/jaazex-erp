'use strict';
// Pure source-document reconciliation. No database, credentials or I/O.
// The guarded launcher supplies all four collections within a read-only tx.
const TYPES = Object.freeze({
  SALES_INVOICE: ['salesInvoices', 'invoiceDate', 'totalAmount'],
  CUSTOMER_PAYMENT: ['customerPayments', 'paymentDate', 'amount'],
  SUPPLIER_INVOICE: ['supplierInvoices', 'invoiceDate', 'totalAmount'],
  SUPPLIER_PAYMENT: ['supplierPayments', 'paymentDate', 'amount'],
});
function reject(code) { const error = new Error(code); error.code = code; throw error; }
function array(value) { if (!Array.isArray(value)) reject('SOURCE_COLLECTION_REQUIRED'); return value; }
function id(value) { if (typeof value !== 'string' || !value.trim()) reject('INVALID_SOURCE_ID'); return value; }
function cents(value) {
  const s = String(value);
  if (!/^(0|[1-9]\d*)(\.\d{1,2})?$/.test(s)) reject('INVALID_SOURCE_AMOUNT');
  const [whole, fraction = ''] = s.split('.');
  return BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
}
function day(value) {
  if (!(value instanceof Date) && typeof value !== 'string') reject('INVALID_SOURCE_DATE');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) reject('INVALID_SOURCE_DATE');
  return date.toISOString().slice(0, 10);
}
function validateLedgerSources({ journals, sourceDocuments }) {
  if (!sourceDocuments || typeof sourceDocuments !== 'object' || Array.isArray(sourceDocuments))
    reject('SOURCE_COLLECTION_REQUIRED');
  const indexes = new Map();
  for (const [type, [field]] of Object.entries(TYPES)) {
    const rows = new Map();
    for (const doc of array(sourceDocuments[field])) {
      const key = id(doc?.id);
      if (rows.has(key)) reject('DUPLICATE_SOURCE_DOCUMENT');
      rows.set(key, doc);
    }
    indexes.set(type, rows);
  }
  let validatedCount = 0;
  for (const journal of array(journals)) {
    if (journal?.status !== 'POSTED' || journal.sourceType == null || journal.sourceType === 'MANUAL') continue;
    const spec = TYPES[journal.sourceType];
    if (!spec) reject('UNREVIEWED_LEDGER_SOURCE');
    const source = indexes.get(journal.sourceType).get(id(journal.sourceId));
    if (!source) reject('LEDGER_SOURCE_NOT_FOUND');
    if (source.companyId !== journal.companyId || source.currency !== journal.currency)
      reject('LEDGER_SOURCE_TENANT_MISMATCH');
    if (cents(source[spec[2]]) !== cents(journal.totalDebit) ||
        cents(journal.totalDebit) !== cents(journal.totalCredit))
      reject('LEDGER_SOURCE_AMOUNT_MISMATCH');
    if (day(journal.entryDate) !== day(source[spec[1]])) reject('LEDGER_SOURCE_DATE_MISMATCH');
    if (journal.sourceType === 'SALES_INVOICE' || journal.sourceType === 'SUPPLIER_INVOICE') {
      if (!['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(source.status)) reject('LEDGER_SOURCE_STATUS_MISMATCH');
    } else {
      const isCustomer = journal.sourceType === 'CUSTOMER_PAYMENT';
      const parent = indexes.get(isCustomer ? 'SALES_INVOICE' : 'SUPPLIER_INVOICE')
        .get(id(isCustomer ? source.salesInvoiceId : source.supplierInvoiceId));
      if (!parent || parent.companyId !== journal.companyId || parent.currency !== journal.currency ||
        (isCustomer && (parent.customerId !== source.customerId ||
          !['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(parent.status))) ||
        (!isCustomer && (parent.supplierId !== source.supplierId ||
          !['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(parent.status))))
        reject('LEDGER_SOURCE_PARENT_MISMATCH');
    }
    validatedCount++;
  }
  return { validatedCount };
}
module.exports = { validateLedgerSources };
