'use strict';

const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { indianFinancialYear, gstReviewAdvice } = require('../dist/utils/gst-review');
const assert = require('node:assert/strict');
const { resolveProductTax } = require('../dist/utils/product-tax-policy');
const { InvoicePdfGenerator } = require('../dist/utils/invoice-pdf-generator');
const { parseGrantArguments } = require('../scripts/provision-user-grants.cjs');

const { requiresInvoiceTaxRecalculation } = require('../dist/utils/draft-invoice-update-policy');

const { debitUnallocatedStock } = require('../dist/utils/invoice-stock-policy');

test('Zod 4 preserves onboarding state matching and tenant user validation', () => {
  const { registerSchema } = require('../dist/validators/auth.validator');
  const { createTenantUserSchema } = require('../dist/validators/tenant-user.validator');
  const base = { companyName:'Demo Shop',country:'INDIA',state:'Kerala',
    gstRegistered:false,fullName:'Test Person',email:'test@example.invalid',
    password:'StrongPass1!',activationCode:'JZX-ERP-AAAA-BBBB' };
  const unregistered = registerSchema.safeParse(base);
  assert.equal(unregistered.success, true);
  const mismatch = registerSchema.safeParse({...base,gstRegistered:true,gstin:'29ABCDE1234F1Z5'});
  assert.equal(mismatch.success, false);
  assert.ok(mismatch.error.issues.some(issue => issue.path.includes('gstin')));
  const missingPassword = registerSchema.safeParse({...base,password:undefined});
  assert.equal(missingPassword.success, false);
  assert.ok(missingPassword.error.issues.some(issue => issue.path.includes('password')));
  const tenantUser = createTenantUserSchema.safeParse({
    fullName:'Test Person',email:'test@example.invalid',
    password:'StrongPass1!',roleId:'12345678-1234-4234-8234-123456789abc'
  });
  assert.equal(tenantUser.success, true);
});

test('financial audit logging is transaction-bound and fails closed', () => {
  const audit = fs.readFileSync(path.resolve(__dirname, '../src/services/audit.service.ts'), 'utf8');
  const invoices = fs.readFileSync(path.resolve(__dirname, '../src/services/sales-invoice.service.ts'), 'utf8');
  const inventory = fs.readFileSync(path.resolve(__dirname, '../src/services/inventory.service.ts'), 'utf8');
  assert.match(audit, /if \(tx\) throw err;/, 'transactional audit failure must abort');
  assert.match(invoices, /event: AuditEvents\.SALES_INVOICE_FINALIZED,[\s\S]*?stockDeducted: true,[\s\S]*?\}, tx\);/);
  assert.match(invoices, /event: AuditEvents\.SALES_INVOICE_CREATED,[\s\S]*?\}, tx\);/);
  for (const event of ['OPENING_STOCK_CREATED', 'STOCK_ISSUE_CREATED', 'STOCK_ADJUSTMENT_CREATED', 'STOCK_TRANSFER_CREATED']) {
    const start = inventory.indexOf('event: AuditEvents.' + event + ',');
    assert.ok(start > 0, event + ' missing');
    assert.match(inventory.slice(start, start + 360), /\}, tx\);/, event + ' must use the stock transaction');
  }
});

test('stock debit uses exact decimal math and never rounds fractional balance', () => {
  const result = debitUnallocatedStock('0.3000', '0.1000', 'Test product');
  assert.equal(result.before.toString(), '0.3');
  assert.equal(result.requested.toString(), '0.1');
  assert.equal(result.after.toString(), '0.2');
  const cents = debitUnallocatedStock('1.0000', '0.3333', 'Test product');
  assert.equal(cents.after.toString(), '0.6667');
});

test('stock debit rejects negative, zero, NaN or insufficient quantities', () => {
  for (const quantity of ['0', '-1', 'NaN']) {
    assert.throws(() => debitUnallocatedStock('10', quantity, 'Test product'), e => e.code === 'INVALID_STOCK_QUANTITY');
  }
  assert.throws(() => debitUnallocatedStock('0.3', '0.3001', 'Test product'), e => e.code === 'INSUFFICIENT_STOCK');
  assert.throws(() => debitUnallocatedStock('-1', '1', 'Test product'), e => e.code === 'INVALID_STOCK_QUANTITY');
});

test('draft metadata changes preserve saved tax and line snapshots', () => {
  for (const input of [
    {}, { notes: 'Updated note' }, { dueDate: new Date('2026-12-31') },
    { warehouseId: null }, { notes: null, dueDate: new Date('2026-12-31'), warehouseId: null },
  ]) {
    assert.equal(requiresInvoiceTaxRecalculation(input), false);
  }
});
test('draft customer or line edits trigger full tax-and-line recalculation', () => {
  for (const input of [
    { customerId: '00000000-0000-4000-8000-000000000001' },
    { lines: [{ productId: 'p1' }] },
    { customerId: '00000000-0000-4000-8000-000000000001', lines: [{ productId: 'p1' }], notes: 'x' },
  ]) {
    assert.equal(requiresInvoiceTaxRecalculation(input), true);
  }
});

test('Expenses grants require explicit authorization and specific tenant/user targeting', () => {
  const argv = [
    '--authorize-user-grants',
    '--company-code', 'JZX-IND-000001',
    '--user-id', 'a1000000-0000-4000-8000-000000000001',
    '--actor-id', 'a2000000-0000-4000-8000-000000000002',
    '--reason', 'Explicit beta expenses access approved by platform operator',
    '--permission', 'expenses.read',
    '--permission', 'expenses.create',
    '--permission', 'expenses.update'
  ];
  const environment = { USER_PERMISSION_GRANTS_AUTHORIZED: 'true' };
  const parsed = parseGrantArguments(argv, environment);
  assert.deepEqual(parsed.permissions, ['expenses.read', 'expenses.create', 'expenses.update']);
  assert.throws(() => parseGrantArguments(argv, {}));
  assert.throws(() => parseGrantArguments(argv.filter(arg => arg !== '--authorize-user-grants'), environment));
  assert.throws(() => parseGrantArguments([...argv,'--permission','users.update'], environment));
  assert.throws(() => parseGrantArguments([...argv,'--permission','expenses.read'], environment));
});

test('GST review uses Indian financial-year boundaries, including IST midnight rollover', () => {
  const before = indianFinancialYear(new Date('2026-03-31T18:29:59Z'));
  const after = indianFinancialYear(new Date('2026-03-31T18:30:00Z'));
  assert.equal(before.fiscalYearStart, '2025-04-01');
  assert.equal(after.fiscalYearStart, '2026-04-01');
  assert.equal(after.fiscalYearEnd, '2027-03-31');
});
test('GST review warns unregistered companies at INR 8 lakh internal checkpoint, not below', () => {
  const base = { country:'INDIA',registered:false,fiscalYearStart:'2026-04-01',fiscalYearEnd:'2027-03-31' };
  assert.equal(gstReviewAdvice({...base,recordedNetSales:'799999.99'}).alert,false);
  assert.equal(gstReviewAdvice({...base,recordedNetSales:'800000'}).alert,true);
  assert.equal(gstReviewAdvice({...base,registered:true,recordedNetSales:'900000'}).alert,false);
  assert.equal(gstReviewAdvice({...base,country:'UAE',recordedNetSales:'900000'}).applicable,false);
});
test('GST advisory never claims INR 8 lakh is the legal registration threshold', () => {
  const a = gstReviewAdvice({ country:'INDIA',registered:false,
    recordedNetSales:'810000.00',fiscalYearStart:'2026-04-01',fiscalYearEnd:'2027-03-31' });
  assert.match(a.message,/not an official GST registration threshold/i);
  assert.match(a.message,/outside Jaazex ERP/i);
  assert.equal(a.recordedNetSales,'810000.00');
});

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
test('PDF displays invoice-snapshot GSTIN and ignores updated company GSTIN', () => {
  const invoice = sample(1, 'INDIA');
  invoice.company.gstin = '32CURRENT0001Z1';
  invoice.invoice.taxRegime = 'GST';
  invoice.invoice.sellerGstin = '32SNAPSHOT001Z7';
  const pdf = InvoicePdfGenerator.generate(invoice).toString('latin1');
  assert.ok(pdf.includes('GSTIN: 32SNAPSHOT001Z7'));
  assert.ok(!pdf.includes('CURRENT0001'), 'must not use a later GSTIN from company profile');
});
test('PDF never adds current GSTIN to historical unregistered commercial invoice', () => {
  const invoice = sample(1, 'INDIA');
  invoice.company.gstin = '32CURRENT0001Z1';
  invoice.invoice.taxRegime = 'NONE';
  invoice.invoice.sellerGstin = null;
  const pdf = InvoicePdfGenerator.generate(invoice).toString('latin1');
  assert.ok(pdf.includes('COMMERCIAL INVOICE'));
  assert.ok(!pdf.includes('32CURRENT0001Z1'));
  assert.ok(!pdf.includes('GSTIN:'));
});
test('PDF uses invoice-snapshot UAE TRN rather than later company TRN', () => {
  const invoice = sample(1, 'UAE');
  invoice.company.trn = '100000000000009';
  invoice.invoice.taxRegime = 'VAT';
  invoice.invoice.sellerTrn = '100000000000001';
  const pdf = InvoicePdfGenerator.generate(invoice).toString('latin1');
  assert.ok(pdf.includes('TRN: 100000000000001'));
  assert.ok(!pdf.includes('100000000000009'));
});
test('PDF prints IGST once, without an additional generic Total Tax line', () => {
  const invoice = sample(1, 'INDIA');
  invoice.invoice.taxRegime = 'GST';
  invoice.invoice.cgstTotal = 0;
  invoice.invoice.sgstTotal = 0;
  invoice.invoice.igstTotal = 18;
  invoice.invoice.vatTotal = 0;
  invoice.invoice.totalTax = 18;
  const pdf = InvoicePdfGenerator.generate(invoice).toString('latin1');
  assert.ok(pdf.includes('(IGST Total:)'));
  assert.equal(pdf.includes('(Total Tax:)'), false);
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

const { indianGstStateCode } = require('../dist/utils/indian-gst-state');
const { TaxEngine } = require('../dist/services/tax.engine');

function gstLine() {
  return [{ quantity: 1, unitPrice: 100, taxRate: 18, taxCategory: 'GST_STANDARD' }];
}
test('Kerala to Kerala supplies calculate CGST 9 + SGST 9; IGST 0', () => {
  const data = TaxEngine.calculate({
    sellerCountry:'INDIA',customerCountry:'INDIA',sellerState:'Kerala',customerState:'KL'
  }, gstLine());
  assert.equal(data.cgstTotal.toString(), '9');
  assert.equal(data.sgstTotal.toString(), '9');
  assert.equal(data.igstTotal.toString(), '0');
  assert.equal(data.totalTax.toString(), '18');
});
test('Kerala to Karnataka and Tamil Nadu calculate IGST 18, not CGST/SGST', () => {
  for (const destination of ['Karnataka', 'Tamil Nadu', '29', 'TN']) {
    const data = TaxEngine.calculate({
      sellerCountry:'INDIA',customerCountry:'INDIA',sellerState:'32',customerState:destination
    }, gstLine());
    assert.equal(data.cgstTotal.toString(), '0');
    assert.equal(data.sgstTotal.toString(), '0');
    assert.equal(data.igstTotal.toString(), '18');
  }
});
test('missing or misspelled Indian state fails closed rather than incorrectly using IGST', () => {
  for (const state of [null,'','NotARealState']) {
    assert.throws(
      () => TaxEngine.calculate({sellerCountry:'INDIA',customerCountry:'INDIA',sellerState:'Kerala',customerState:state},gstLine()),
      error => error.code === (state==='NotARealState' ? 'GST_STATE_INVALID' : 'GST_STATE_REQUIRED')
    );
  }
  assert.throws(() => indianGstStateCode('', 'seller'), error => error.code === 'GST_STATE_REQUIRED');
});
test('GSTIN registration can be turned off without applying Indian GST', () => {
  const data = TaxEngine.calculate({
    sellerCountry: 'INDIA', customerCountry: 'INDIA', sellerState: 'Kerala',
    customerState: 'Kerala', gstRegistered: false, sellerGstin: null,
  }, gstLine());
  assert.equal(data.taxRegime, 'NONE');
  assert.equal(data.totalTax.toString(), '0');
});

test('GST code and canonical label normalization distinguish same state from another', () => {
  assert.equal(indianGstStateCode('Kerala','seller'),indianGstStateCode('32','customer'));
  assert.equal(indianGstStateCode('Karnataka','customer'),'29');
  assert.notEqual(indianGstStateCode('Tamil Nadu','customer'),'32');
});

const { registerSchema } = require('../dist/validators/auth.validator');

const registration = {
  companyName: 'Demo Kochi Store', country: 'INDIA', state: 'Kerala',
  fullName: 'Demo Administrator', email: 'testing@example.com',
  password: 'ExampleStrong1!', activationCode: 'JZX-ERP-ABCD-1234'
};
test('Indian onboarding requires state but does not require GST registration', () => {
  assert.equal(registerSchema.safeParse({...registration, state: undefined}).success, false);
  const result = registerSchema.parse(registration);
  assert.equal(result.gstRegistered, false);
});
test('Indian GST onboarding accepts matching GSTIN and rejects mismatch', () => {
  const valid = registerSchema.safeParse({...registration, gstRegistered:true,gstin:'32ABCDE1234F1Z5'});
  assert.equal(valid.success, true);
  const invalid = registerSchema.safeParse({...registration, state:'Karnataka',gstRegistered:true,gstin:'32ABCDE1234F1Z5'});
  assert.equal(invalid.success, false);
  assert.equal(registerSchema.safeParse({...registration,gstRegistered:true}).success,false);
});
test('Unregistered Indian business cannot calculate or collect GST', () => {
  const inv = TaxEngine.calculate({
    sellerCountry:'INDIA',customerCountry:'INDIA',gstRegistered:false
  },gstLine());
  assert.equal(inv.taxRegime,'NONE');
  assert.equal(inv.taxTreatment,'UNREGISTERED');
  assert.equal(inv.totalTax.toString(),'0');
  assert.equal(inv.totalAmount.toString(),'100');
  assert.equal(inv.cgstTotal.toString(),'0');
  assert.equal(inv.igstTotal.toString(),'0');
});
test('Invoice PDF labels unregistered billing commercial, not tax invoice', () => {
  const invoice=sample(1,'INDIA');
  invoice.invoice.taxRegime='NONE';
  invoice.invoice.totalTax=0;
  const pdf=InvoicePdfGenerator.generate(invoice).toString('latin1');
  assert.ok(pdf.includes('COMMERCIAL INVOICE'));
  assert.equal(pdf.includes('(TAX INVOICE)'),false);
});
