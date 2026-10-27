'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveProductTax } = require('../dist/utils/product-tax-policy');
const { InvoicePdfGenerator } = require('../dist/utils/invoice-pdf-generator');

const sample = (n = 2, country = 'UAE') => ({
  company: { name: 'Preview Business', country, currency: country === 'UAE' ? 'AED' : 'INR' },
  invoice: {
    id: 'test-record-12345', invoiceNumber: 'JZX-INV-TEST',
    invoiceDate: '2026-10-27', dueDate: '2026-11-27', status: 'DRAFT',
    currency: country === 'UAE' ? 'AED' : 'INR',
    subtotal: n * 10, taxableAmount: n * 10, totalTax: n * 0.5,
    vatTotal: country === 'UAE' ? n * 0.5 : 0,
    cgstTotal: 0, sgstTotal: 0, igstTotal: 0,
    totalAmount: n * 10.5, paidAmount: 0, balanceAmount: n * 10.5,
    customer: { name: 'Preview Customer Long Company Name', customerCode: 'JZX-CUS-DEMO' },
    lines: Array.from({length:n}, (_,i) => ({
      productId: 'p' + i, productName: 'Product line ' + String(i).padStart(3,'0'),
      quantity: 1, unitPrice: 10, discountAmount: 0, taxRate: 5,
      lineTotal: 10.5,
    })),
  },
});

test('UAE standard VAT is 5, and its zero/exempt categories are 0', () => {
  assert.deepEqual(resolveProductTax('UAE','VAT_STANDARD',5),{category:'VAT_STANDARD',rate:5});
  for(const category of ['VAT_ZERO_RATED','VAT_EXEMPT'])
    assert.equal(resolveProductTax('UAE',category,0).rate,0);
});
test('new UAE product defaults are VAT/5 instead of database GST/18', () => {
  assert.deepEqual(resolveProductTax('UAE'),{category:'VAT_STANDARD',rate:5});
});
test('UAE invoice creation rejects legacy GST products and VAT at 18%', () => {
  assert.throws(()=>resolveProductTax('UAE','GST_STANDARD',18), e=>e.code==='INVALID_PRODUCT_TAX_CATEGORY');
  assert.throws(()=>resolveProductTax('UAE','VAT_STANDARD',18), e=>e.code==='INVALID_PRODUCT_TAX_RATE');
});
test('India uses GST categories and rejects UAE VAT', () => {
  assert.deepEqual(resolveProductTax('INDIA','GST_REDUCED_5',5),{category:'GST_REDUCED_5',rate:5});
  assert.throws(()=>resolveProductTax('INDIA','VAT_STANDARD',5),e=>e.code==='INVALID_PRODUCT_TAX_CATEGORY');
  assert.throws(()=>resolveProductTax('INDIA','GST_EXEMPT',18),e=>e.code==='INVALID_PRODUCT_TAX_RATE');
});
test('PDF generates valid single-page invoice with all totals', () => {
  const s=InvoicePdfGenerator.generate(sample());
  const pdf=s.toString('latin1');
  assert.ok(pdf.startsWith('%PDF-1.4'));
  assert.ok(pdf.includes('/Count 1'));
  assert.ok(pdf.includes('JZX-INV-TEST'));
  assert.ok(pdf.includes('JZX-CUS-DEMO'));
  assert.ok(pdf.endsWith('%%EOF\r\n'));
});
test('PDF never discards overflowing invoice lines and creates continuation pages', () => {
  const s=InvoicePdfGenerator.generate(sample(72));
  const pdf=s.toString('latin1');
  const match=pdf.match(/\/Count (\d+)/);
  assert.ok(match, 'page count must exist');
  assert.ok(Number(match[1]) >= 2, 'long invoice must have multiple pages');
  for(let i=0;i<72;i++){
    assert.ok(pdf.includes('Product line '+String(i).padStart(3,'0')),'missing item '+i);
  }
  assert.ok(pdf.includes('Page 1 of '));
  assert.ok(pdf.includes('TOTAL AMOUNT:'));
  assert.ok(pdf.endsWith('%%EOF\r\n'));
});
