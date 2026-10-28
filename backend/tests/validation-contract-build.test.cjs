'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const UUID_A = '12345678-1234-4234-8234-123456789abc';
const UUID_B = '22345678-1234-4234-8234-123456789abc';
const UUID_C = '32345678-1234-4234-8234-123456789abc';
const line = { productId: UUID_B, quantity: 2, unitPrice: 100, discountAmount: 0 };

test('Zod 4 rejects missing, null, empty, or invalid due dates for invoices', () => {
  const { createSalesInvoiceSchema } = require('../dist/validators/sales.validator');
  const base = { customerId: UUID_A, lines: [line] };
  for (const dueDate of [undefined, null, '', 'not-a-date']) {
    const parsed = createSalesInvoiceSchema.safeParse({ ...base, dueDate });
    assert.equal(parsed.success, false, 'Rejected dueDate: ' + String(dueDate));
    assert.ok(parsed.error.issues.some(x => x.path.includes('dueDate')));
  }
  const valid = createSalesInvoiceSchema.safeParse({ ...base, dueDate: '2026-12-30' });
  assert.equal(valid.success, true);
  assert.ok(valid.data.dueDate instanceof Date);
});

test('Zod 4 invoice lines reject negative or zero quantities, and strip client totals', () => {
  const { createSalesInvoiceSchema } = require('../dist/validators/sales.validator');
  const base = { customerId: UUID_A, dueDate: '2026-12-30', lines: [line] };
  for (const quantity of [0, -1, '100', Number.POSITIVE_INFINITY]) {
    assert.equal(createSalesInvoiceSchema.safeParse({
      ...base, lines: [{...line, quantity}]
    }).success, false, 'Invalid quantity must fail: '+quantity);
  }
  const result = createSalesInvoiceSchema.safeParse({ ...base, totalAmount: 0.01, totalTax: 0.01, companyId: UUID_C });
  assert.equal(result.success, true);
  assert.equal(Object.hasOwn(result.data, 'totalAmount'), false);
  assert.equal(Object.hasOwn(result.data, 'totalTax'), false);
  assert.equal(Object.hasOwn(result.data, 'companyId'), false);
});

test('Zod 4 customer payments reject negative amounts and unsupported methods', () => {
  const { createCustomerPaymentSchema } = require('../dist/validators/sales.validator');
  const base = { customerId: UUID_A, salesInvoiceId: UUID_B, amount: 10, paymentMethod: 'UPI' };
  assert.equal(createCustomerPaymentSchema.safeParse(base).success, true);
  for (const changes of [{amount:0}, {amount:-100}, {amount:'100'}, {paymentMethod:'UNTRUSTED'}]) {
    assert.equal(createCustomerPaymentSchema.safeParse({ ...base, ...changes }).success, false);
  }
});

test('Zod 4 purchase orders reject empty, negative, and excessively large items', () => {
  const { createPurchaseOrderSchema } = require('../dist/validators/purchase-order.validator');
  const base = { supplierId: UUID_A, lines: [line] };
  assert.equal(createPurchaseOrderSchema.safeParse(base).success, true);
  for (const invalidLines of [[], [{...line, quantity:-1}], [{...line, unitPrice:-10}], Array(101).fill(line)]) {
    assert.equal(createPurchaseOrderSchema.safeParse({...base, lines: invalidLines}).success, false);
  }
});

test('Zod 4 user management rejects unsupported tenant fields and empty updates', () => {
  const { createTenantUserSchema, updateTenantUserSchema } = require('../dist/validators/tenant-user.validator');
  const valid = {
    fullName: 'Test User', email:'user@example.invalid',
    password: 'StrongPass1!', roleId: UUID_A,
  };
  assert.equal(createTenantUserSchema.safeParse(valid).success, true);
  assert.equal(createTenantUserSchema.safeParse({ ...valid, companyId: UUID_B }).success, false);
  assert.equal(updateTenantUserSchema.safeParse({}).success, false);
  assert.equal(updateTenantUserSchema.safeParse({ status:'ACTIVE', companyId:UUID_B }).success, false);
});

test('Zod 4 tax requests reject invalid rate, malformed inputs and unrecognized calculation data', () => {
  const { createTaxCategorySchema, calculateTaxSchema } = require('../dist/validators/tax.validator');
  const category = {code:'VAT_STD',name:'VAT Standard',taxRegime:'VAT',rate:5};
  assert.equal(createTaxCategorySchema.safeParse(category).success,true);
  assert.equal(createTaxCategorySchema.safeParse({ ...category, rate:101 }).success,false);
  assert.equal(createTaxCategorySchema.safeParse({ ...category, rate:'5' }).success,false);
  const data = { customerId:UUID_A, lines:[{...line}], pricingMode:'TAX_INCLUSIVE' };
  assert.equal(calculateTaxSchema.safeParse(data).success, true);
  assert.equal(calculateTaxSchema.safeParse({ ...data, lines:[] }).success, false);
  assert.equal(calculateTaxSchema.safeParse({ ...data, customerId:UUID_B, lines:[{...line, quantity:-1}] }).success, false);
});
