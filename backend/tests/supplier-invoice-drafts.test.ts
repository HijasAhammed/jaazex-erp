import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { SeedService } from '../src/services/seed.service';
import { TokenService } from '../src/services/token.service';
import { PasswordService } from '../src/services/password.service';
import { createTestPassword } from './helpers/fixtures';
import { createSuperAdminFixture } from './helpers/fixtures';
import { UserPermissionGrantService } from '../src/services/user-permission-grant.service';

const app = createApp(); let a: any, b: any, uae: any; let reader: string, customerOnly: string;
let grantActorId: string;
async function tenant(country = 'INDIA') {
  const key = randomUUID(); const currency = country === 'INDIA' ? 'INR' : 'AED';
  const company = await prisma.company.create({ data: { companyCode: `BILL-${key}`, name: 'Disposable billing tenant', country, currency, state: 'Kerala' } });
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'COMPANY_ADMIN' } });
  const user = await prisma.user.create({ data: { companyId: company.id, roleId: role.id, email: `${key}@example.test`, fullName: 'Disposable bill operator',
    passwordHash: await PasswordService.hash(createTestPassword()), status: 'ACTIVE' } });
  const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'ENTERPRISE' } });
  await prisma.companySubscription.create({ data: { companyId: company.id, planId: plan.id, status: 'ACTIVE' } });
  await prisma.companyTaxConfig.create({ data: { companyId: company.id, taxRegime: country === 'INDIA' ? 'GST' : 'VAT', state: 'Kerala',
    gstin: country === 'INDIA' ? '32ABCDE1234F1Z5' : null, trn: country === 'UAE' ? '100123456789003' : null,
    taxRegistrationType: 'REGULAR', isRegistered: true } });
  const supplier = await prisma.supplier.create({ data: { companyId: company.id, supplierCode: 'SUP-001', name: 'Disposable supplier', country, currency,
    state: 'Kerala', taxRegistrationType: 'REGULAR', taxRegistrationNumber: country === 'INDIA' ? '32ABCDE1234F1Z5' : '100123456789003' } });
  const category = await prisma.productCategory.create({ data: { companyId: company.id, code: 'BILL', name: 'Disposable goods' } });
  const unit = await prisma.unitOfMeasure.create({ data: { companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs' } });
  await UserPermissionGrantService.provision({companyId:company.id,userId:user.id,permissions:['supplier_invoices.read','supplier_invoices.create'],reason:'Explicit disposable supplier billing fixture'},
    {authorized:true,actorUserId:grantActorId});
  return { company, user, supplier, category, unit, token: TokenService.generateAuthTokens(user.id, company.id, role.name).tokens.accessToken };
}
async function receiving(owner = a, cost = '9.1234') {
  const product = await prisma.product.create({ data: { companyId: owner.company.id, sku: randomUUID(), name: 'Disposable billed product',
    categoryId: owner.category.id, unitId: owner.unit.id, currency: owner.company.currency,
    taxCategory: owner.company.country === 'INDIA' ? 'GST_STANDARD' : 'VAT_STANDARD', defaultTaxRate: owner.company.country === 'INDIA' ? 18 : 5 } });
  const po = await prisma.purchaseOrder.create({ data: { companyId: owner.company.id, poNumber: `BILL-PO-${randomUUID()}`,
    supplierId: owner.supplier.id, currency: owner.company.currency, status: 'RECEIVED', createdByUserId: owner.user.id,
    lines: { create: { productId: product.id, quantity: '2', unitPrice: '9.12', lineTotal: '18.24' } } }, include: { lines: true } });
  // Historical receiving fixture only, in the disposable DB. No receiving API/stock writer called.
  const grn = await prisma.goodsReceipt.create({ data: { companyId: owner.company.id, grnNumber: `BILL-GRN-${randomUUID()}`,
    purchaseOrderId: po.id, receivedByUserId: owner.user.id, status: 'COMPLETED', lines: { create: {
      purchaseOrderLineId: po.lines[0].id, productId: product.id, orderedQuantity: '2', receivedQuantity: '2', unitCost: cost, lineTotal: '18.25' } } }, include: { lines: true } });
  return { owner, product, po, grn };
}
function payload(source: any) {
  return { requestId: randomUUID(), supplierInvoiceNumber: `BILL-${randomUUID()}`, supplierId: source.owner.supplier.id,
    purchaseOrderId: source.po.id, goodsReceiptId: source.grn.id, invoiceDate: '2026-10-13', dueDate: '2026-11-12',
    currency: source.owner.company.currency, taxMode: 'STANDARD_DOMESTIC',
    lines: [{ goodsReceiptLineId: source.grn.lines[0].id, productId: source.product.id, quantity: '1.0000' }] };
}
const post = (body: any, token = a.token) => request(app).post('/api/v1/supplier-invoices').set('Authorization', `Bearer ${token}`).send(body);
const get = (id: string, token = a.token) => request(app).get(`/api/v1/supplier-invoices/${id}`).set('Authorization', `Bearer ${token}`);
async function roleToken(names: string[]) {
  const role = await prisma.role.create({ data: { name: `BILL-ROLE-${randomUUID()}` } });
  const permissions = await prisma.permission.findMany({ where: { name: { in: names } } });
  await prisma.rolePermission.createMany({ data: permissions.map(p => ({ roleId: role.id, permissionId: p.id })) });
  const user = await prisma.user.create({ data: { companyId: a.company.id, roleId: role.id, email: `${randomUUID()}@example.test`,
    fullName: 'Disposable restricted operator', passwordHash: a.user.passwordHash } });
  return TokenService.generateAuthTokens(user.id, a.company.id, role.name).tokens.accessToken;
}
beforeAll(async () => {
  await SeedService.seedAll();
  const actor = await createSuperAdminFixture();
  grantActorId = (await prisma.user.findUniqueOrThrow({where:{email:actor.email}})).id;
  a = await tenant(); b = await tenant(); uae = await tenant('UAE');
  reader = await roleToken(['supplier_invoices.read']); customerOnly = await roleToken(['invoices.read', 'invoices.create']);
});
describe('Supplier invoice draft foundations (fresh disposable PostgreSQL only)', () => {
  it('creates and retrieves a persisted draft with exact money, allocations and audit', async () => {
    const source = await receiving(); const body = payload(source); const result = await post(body);
    expect(result.status).toBe(201); expect(result.body.data.replayed).toBe(false);
    const invoice = result.body.data.invoice;
    expect(invoice.status).toBe('DRAFT'); expect(invoice.finalizedAt).toBeNull(); expect(invoice.payloadHash).toBeUndefined();
    expect(invoice).toMatchObject({ subtotal: '9.12', taxableAmount: '9.12', totalTax: '1.64', totalAmount: '10.76', paidAmount: '0.00', balanceAmount: '10.76' });
    expect(invoice.lines[0]).toMatchObject({ quantity: '1.0000', receivingUnitCost: '9.1234', unitPrice: '9.12', goodsReceiptLineId: source.grn.lines[0].id });
    const read = await get(invoice.id); expect(read.status).toBe(200); expect(read.body.data).toEqual(invoice);
    const list = await request(app).get('/api/v1/supplier-invoices').query({ goodsReceiptId: source.grn.id, page: 1, limit: 1 }).set('Authorization', `Bearer ${reader}`);
    expect(list.status).toBe(200); expect(list.body.meta.totalCount).toBe(1); expect(list.body.data[0].id).toBe(invoice.id);
    expect(await prisma.auditLog.count({ where: { companyId: a.company.id, event: 'SUPPLIER_INVOICE_DRAFT_CREATED', details: { path: ['invoiceId'], equals: invoice.id } } })).toBe(1);
  });
  it('allows identical tenant-local first invoice numbers in different companies', async () => {
    const x = await tenant(); const y = await tenant(); const first = await post(payload(await receiving(x)), x.token); const second = await post(payload(await receiving(y)), y.token);
    expect(first.status).toBe(201); expect(second.status).toBe(201);
    expect(first.body.data.invoice.internalRefNumber).toBe('JZX-SINV-000001'); expect(second.body.data.invoice.internalRefNumber).toBe('JZX-SINV-000001');
  });
  it('normalizes ASCII case, surrounding whitespace and internal whitespace for duplicate references', async () => {
    const source = await receiving(); const body = payload(source); body.supplierInvoiceNumber = '  Vendor\t  Ref-001  ';
    const first = await post(body); expect(first.status).toBe(201); expect(first.body.data.invoice.supplierInvoiceNumber).toBe('VENDOR REF-001');
    const duplicate = await post({ ...body, requestId: randomUUID(), supplierInvoiceNumber: 'vendor ref-001' });
    expect(duplicate.status).toBe(409); expect(duplicate.body.error.code).toBe('DUPLICATE_SUPPLIER_INVOICE_REFERENCE');
  });
  it('allows the same supplier reference for different tenant-owned suppliers', async () => {
    const source = await receiving(); const body = payload(source); expect((await post(body)).status).toBe(201);
    const another = await prisma.supplier.create({ data: { ...a.supplier, id: randomUUID(), supplierCode: randomUUID() } });
    const second = await receiving({ ...a, supplier: another });
    expect((await post({ ...payload(second), supplierInvoiceNumber: body.supplierInvoiceNumber })).status).toBe(201);
  });
  it('replays a canonical payload and does not duplicate invoice, lines or audit', async () => {
    const source = await receiving(); const body = payload(source); const first = await post(body);
    const retry = await post({ ...body, requestId: body.requestId.toUpperCase(), lines: [{ ...body.lines[0], quantity: '1', discountAmount: '0.00' }] });
    expect(retry.status).toBe(200); expect(retry.body.data.replayed).toBe(true); expect(retry.body.data.invoice.id).toBe(first.body.data.invoice.id);
    expect(await prisma.supplierInvoice.count({ where: { companyId: a.company.id, requestId: body.requestId } })).toBe(1);
  });
  it('rejects conflicting idempotency payloads', async () => {
    const body = payload(await receiving()); expect((await post(body)).status).toBe(201);
    const changed = await post({ ...body, notes: 'Changed payload' }); expect(changed.status).toBe(409); expect(changed.body.error.code).toBe('SUPPLIER_INVOICE_REQUEST_CONFLICT');
  });
  it('serializes simultaneous identical requests and competing supplier references', async () => {
    const body = payload(await receiving()); const duplicates = await Promise.all([post(body), post(body)]);
    expect(duplicates.map(r => r.status).sort()).toEqual([200, 201]);
    const another = payload(await receiving()); const conflict = await Promise.all([post(another), post({ ...another, requestId: randomUUID() })]);
    expect(conflict.map(r => r.status).sort()).toEqual([201, 409]);
  });
  it('keeps multiple full-quantity drafts on one GRN without consuming/reserving stock or receipt quantities', async () => {
    const source = await receiving(); const before = await prisma.goodsReceipt.findUnique({ where: { id: source.grn.id }, include: { lines: true } });
    const warehouse = await prisma.warehouse.create({ data: { companyId: a.company.id, warehouseCode: randomUUID(), name: 'Disposable stocked warehouse' } });
    await prisma.inventoryStock.create({ data: { companyId: a.company.id, warehouseId: warehouse.id, productId: source.product.id, quantity: '20', reservedQuantity: '3', averageCost: '9.1234' } });
    const poBefore = await prisma.purchaseOrder.findUnique({ where: { id: source.po.id } });
    const balances = await prisma.inventoryStock.findMany({ where: { companyId: a.company.id } });
    const moves = await prisma.stockMovement.count({ where: { companyId: a.company.id } });
    const body = payload(source); body.lines[0].quantity = '2';
    expect((await post(body)).status).toBe(201); expect((await post({ ...body, requestId: randomUUID(), supplierInvoiceNumber: randomUUID() })).status).toBe(201);
    expect(await prisma.goodsReceipt.findUnique({ where: { id: source.grn.id }, include: { lines: true } })).toEqual(before);
    expect(await prisma.purchaseOrder.findUnique({ where: { id: source.po.id } })).toEqual(poBefore);
    expect(await prisma.inventoryStock.findMany({ where: { companyId: a.company.id } })).toEqual(balances);
    expect(await prisma.stockMovement.count({ where: { companyId: a.company.id } })).toBe(moves);
    expect(await prisma.supplierPayment.count({ where: { companyId: a.company.id } })).toBe(0);
  });
  it('rounds receiving costs half-up and supports fractional quantities and two-decimal discounts', async () => {
    const body: any = payload(await receiving(a, '9.1250')); body.lines[0].quantity = '0.5000'; body.lines[0].discountAmount = '0.01';
    const result = await post(body); expect(result.status).toBe(201);
    expect(result.body.data.invoice.lines[0]).toMatchObject({ receivingUnitCost: '9.1250', unitPrice: '9.13', quantity: '0.5000', taxableAmount: '4.56' });
    expect(result.body.data.invoice).toMatchObject({ subtotal: '4.57', discountAmount: '0.01', taxableAmount: '4.56', totalTax: '0.82', totalAmount: '5.38' });
  });
  it('persists explicit two-decimal prices without changing receiving valuation', async () => {
    const source = await receiving(); const body: any = payload(source); body.lines[0].unitPrice = '10.01';
    const result = await post(body); expect(result.status).toBe(201); expect(result.body.data.invoice.lines[0].unitPrice).toBe('10.01');
    expect((await prisma.goodsReceiptLine.findUniqueOrThrow({ where: { id: source.grn.lines[0].id } })).unitCost.toFixed(4)).toBe('9.1234');
  });
  it('uses AED/VAT for explicitly configured domestic UAE purchases', async () => {
    const result = await post(payload(await receiving(uae)), uae.token); expect(result.status).toBe(201);
    expect(result.body.data.invoice).toMatchObject({ currency: 'AED', taxRegime: 'VAT', vatTotal: '0.46', totalAmount: '9.58' });
  });
  it('uses IGST for supported domestic interstate purchases', async () => {
    const source = await receiving(); const other = await prisma.supplier.create({ data: { ...a.supplier, id: randomUUID(), supplierCode: randomUUID(), state: 'Maharashtra', taxRegistrationNumber: '27ABCDE1234F1Z5' } });
    await prisma.purchaseOrder.update({ where: { id: source.po.id }, data: { supplierId: other.id } });
    const body = { ...payload(source), supplierId: other.id }; const result = await post(body);
    expect(result.status).toBe(201); expect(result.body.data.invoice).toMatchObject({ taxTreatment: 'INTER_STATE', igstTotal: '1.64', cgstTotal: '0.00' });
  });
  it('classifies GST by registered state codes even when free-text state labels differ', async () => {
    const owner = await tenant(); const source = await receiving(owner);
    await prisma.supplier.update({ where: { id: owner.supplier.id }, data: { state: 'Kerala State' } });
    const result = await post(payload(source), owner.token); expect(result.status).toBe(201);
    expect(result.body.data.invoice).toMatchObject({ taxTreatment: 'INTRA_STATE', cgstTotal: '0.82', sgstTotal: '0.82', igstTotal: '0.00' });
  });
  it('isolates create, details, listing and request IDs between tenants', async () => {
    const source = await receiving(); const body = payload(source); const first = await post(body);
    expect((await get(first.body.data.invoice.id, b.token)).status).toBe(404);
    expect((await post(body, b.token)).status).toBe(404);
    const list = await request(app).get('/api/v1/supplier-invoices').query({ goodsReceiptId: source.grn.id }).set('Authorization', `Bearer ${b.token}`);
    expect(list.status).toBe(200); expect(list.body.data).toEqual([]);
    const second = await receiving(b); expect((await post({ ...payload(second), requestId: body.requestId }, b.token)).status).toBe(201);
    expect((await post({ ...body, companyId: b.company.id })).status).toBe(403);
  });
  it.each(['supplierId', 'purchaseOrderId', 'goodsReceiptId'])('rejects foreign %s', async field => {
    const local = await receiving(); const foreign = await receiving(b); const body: any = payload(local);
    body[field] = field === 'supplierId' ? b.supplier.id : field === 'purchaseOrderId' ? foreign.po.id : foreign.grn.id;
    expect((await post(body)).status).toBe(404);
  });
  it('rejects unrelated PO/GRN/supplier and mismatched product/line references', async () => {
    const first = await receiving(); const other = await receiving(); const body = payload(first);
    expect((await post({ ...body, goodsReceiptId: other.grn.id })).status).toBe(400);
    expect((await post({ ...body, lines: [{ ...body.lines[0], goodsReceiptLineId: other.grn.lines[0].id }] })).status).toBe(400);
    expect((await post({ ...body, lines: [{ ...body.lines[0], productId: other.product.id }] })).status).toBe(400);
    const differentSupplier = await prisma.supplier.create({ data: { ...a.supplier, id: randomUUID(), supplierCode: randomUUID() } });
    expect((await post({ ...body, supplierId: differentSupplier.id })).status).toBe(400);
  });
  it('rejects incomplete receipts', async () => {
    const source = await receiving(); await prisma.goodsReceipt.update({ where: { id: source.grn.id }, data: { status: 'DRAFT' } });
    expect((await post(payload(source))).status).toBe(400);
  });
  it.each(['0', '-1', '2.0001', '1.00001', '1e0'])('rejects invalid or excessive quantities %s', async quantity => {
    const body = payload(await receiving()); body.lines[0].quantity = quantity; expect((await post(body)).status).toBe(400);
  });
  it('rejects invalid dates, prices, discounts, duplicate lines and client financial fields', async () => {
    const body = payload(await receiving());
    for (const changed of [{ ...body, invoiceDate: '2026-02-30' }, { ...body, dueDate: '2026-01-01' },
      { ...body, lines: [{ ...body.lines[0], unitPrice: '9.1234' }] }, { ...body, lines: [{ ...body.lines[0], discountAmount: '100.00' }] },
      { ...body, lines: [body.lines[0], body.lines[0]] }, { ...body, totalAmount: '1.00' }, { ...body, status: 'FINALIZED' }]) {
      expect((await post(changed)).status).toBe(400);
    }
  });
  it('rejects unsupported tax modes, tax-inclusive prices and inconsistent tax configuration', async () => {
    const source = await receiving(); const body = payload(source);
    expect((await post({ ...body, taxMode: 'REVERSE_CHARGE' })).status).toBe(400);
    expect((await post({ ...body, pricingMode: 'TAX_INCLUSIVE' })).status).toBe(400);
    await prisma.product.update({ where: { id: source.product.id }, data: { defaultTaxRate: '17' } });
    const result = await post(body); expect(result.status).toBe(400); expect(result.body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
  });
  it('rejects foreign purchases and company/supplier/product currency mismatches', async () => {
    const source = await receiving(); const body = payload(source);
    expect((await post({ ...body, currency: 'AED' })).status).toBe(400);
    const supplier = await prisma.supplier.create({ data: { ...a.supplier, id: randomUUID(), supplierCode: randomUUID(), country: 'UAE' } });
    await prisma.purchaseOrder.update({ where: { id: source.po.id }, data: { supplierId: supplier.id } });
    const result = await post({ ...body, supplierId: supplier.id }); expect(result.status).toBe(400); expect(result.body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
  });
  it('rejects inactive suppliers/products and missing or unregistered tax configuration', async () => {
    const owner = await tenant(); const source = await receiving(owner); const body = payload(source);
    await prisma.product.update({ where: { id: source.product.id }, data: { isActive: false } });
    expect((await post(body, owner.token)).status).toBe(400);
    await prisma.product.update({ where: { id: source.product.id }, data: { isActive: true } });
    await prisma.supplier.update({ where: { id: owner.supplier.id }, data: { isActive: false } });
    expect((await post(body, owner.token)).status).toBe(404);
    await prisma.supplier.update({ where: { id: owner.supplier.id }, data: { isActive: true } });
    await prisma.companyTaxConfig.update({ where: { companyId: owner.company.id }, data: { taxRegistrationType: 'COMPOSITION' } });
    expect((await post(body, owner.token)).body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
    await prisma.companyTaxConfig.delete({ where: { companyId: owner.company.id } });
    expect((await post(body, owner.token)).body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
    expect(await prisma.companyTaxConfig.count({ where: { companyId: owner.company.id } })).toBe(0);
  });
  it('enforces supplier, product and PO currency without coercion', async () => {
    const owner = await tenant(); const source = await receiving(owner); const body = payload(source);
    for (const model of ['supplier', 'product', 'purchaseOrder'] as const) {
      const id = model === 'supplier' ? owner.supplier.id : model === 'product' ? source.product.id : source.po.id;
      await (prisma[model] as any).update({ where: { id }, data: { currency: 'AED' } });
      expect((await post(body, owner.token)).body.error.code).toBe('CURRENCY_MISMATCH');
      await (prisma[model] as any).update({ where: { id }, data: { currency: 'INR' } });
    }
  });
  it('preserves large two-decimal prices exactly and rejects overflowing amounts', async () => {
    const body: any = payload(await receiving()); body.lines[0].unitPrice = '1000000000.01'; body.lines[0].quantity = '0.5000';
    const first = await post(body); expect(first.status).toBe(201); expect(first.body.data.invoice.taxableAmount).toBe('500000000.01');
    const overflow: any = payload(await receiving()); overflow.lines[0].unitPrice = '9999999999999.99'; overflow.lines[0].quantity = '2';
    expect((await post(overflow)).body.error.code).toBe('INVALID_INVOICE_AMOUNT');
  });
  it('supports distinct GRN lines, canonical line ordering and rejects a foreign product on a local GRN line', async () => {
    const source = await receiving(); const other = await receiving();
    const poLine = await prisma.purchaseOrderLine.create({ data: { purchaseOrderId: source.po.id, productId: other.product.id, quantity: '1', unitPrice: '1.00', lineTotal: '1.00' } });
    const received = await prisma.goodsReceiptLine.create({ data: { goodsReceiptId: source.grn.id, purchaseOrderLineId: poLine.id,
      productId: other.product.id, orderedQuantity: '1', receivedQuantity: '1', unitCost: '1.0000', lineTotal: '1.00' } });
    const body = payload(source); body.lines.push({ goodsReceiptLineId: received.id, productId: other.product.id, quantity: '0.5' });
    const first = await post(body); expect(first.status).toBe(201); expect(first.body.data.invoice.lines).toHaveLength(2);
    const retry = await post({ ...body, lines: [...body.lines].reverse() }); expect(retry.status).toBe(200); expect(retry.body.data.replayed).toBe(true);
    const foreign = await receiving(b);
    await prisma.goodsReceiptLine.update({ where: { id: source.grn.lines[0].id }, data: { productId: foreign.product.id } });
    const invalid = payload(source); invalid.lines[0].productId = foreign.product.id;
    expect((await post(invalid)).body.error.code).toBe('INVALID_SUPPLIER_INVOICE_LINE');
  });
  it('rolls back invoice, lines, allocation, audit and numbering when audit creation fails', async () => {
    const source = await receiving(); const body = payload(source); const constraint = `bill_audit_${randomUUID().replace(/-/g, '_')}`;
    const before = await prisma.tenantSequence.findUnique({ where: { companyId_entityType: { companyId: a.company.id, entityType: 'SUPPLIER_INVOICE' } } });
    await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" ADD CONSTRAINT "${constraint}" CHECK ("event" <> 'SUPPLIER_INVOICE_DRAFT_CREATED' OR "details"->>'goodsReceiptId' <> '${source.grn.id}') NOT VALID`);
    try { expect((await post(body)).status).toBe(500); }
    finally { await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" DROP CONSTRAINT "${constraint}"`); }
    expect(await prisma.supplierInvoice.count({ where: { goodsReceiptId: source.grn.id } })).toBe(0);
    expect(await prisma.supplierInvoiceLine.count({ where: { goodsReceiptLineId: source.grn.lines[0].id } })).toBe(0);
    expect(await prisma.tenantSequence.findUnique({ where: { companyId_entityType: { companyId: a.company.id, entityType: 'SUPPLIER_INVOICE' } } })).toEqual(before);
    expect((await post(body)).status).toBe(201);
  });
  it('requires explicit supplier permissions; customer permissions cannot grant supplier access', async () => {
    const body = payload(await receiving()); const first = await post(body);
    expect((await post(payload(await receiving()), reader)).status).toBe(403);
    expect((await post(payload(await receiving()), customerOnly)).status).toBe(403);
    expect((await get(first.body.data.invoice.id, customerOnly)).status).toBe(403);
    expect((await get(first.body.data.invoice.id, reader)).status).toBe(200);
    expect((await request(app).get('/api/v1/supplier-invoices')).status).toBe(401);
  });
  it('enforces subscription module access and denies finalization without its explicit permission', async () => {
    const owner = await tenant(); const source = await receiving(owner);
    const module = await prisma.module.findUniqueOrThrow({ where: { code: 'purchases' } });
    await prisma.companyModuleOverride.create({ data: { companyId: owner.company.id, moduleId: module.id, enabled: false } });
    expect((await post(payload(source), owner.token)).status).toBe(403);
    expect((await request(app).post(`/api/v1/supplier-invoices/${randomUUID()}/finalize`).set('Authorization', `Bearer ${a.token}`)).status).toBe(403);
  });
});


describe('Supplier bill UI read and preview contracts',()=>{
 it('previews exact taxes and lists paginated completed receipts without creating drafts or consuming quantities',async()=>{
  const source=await receiving();const body=payload(source);const count=await prisma.supplierInvoice.count();const audits=await prisma.auditLog.count();
  const preview=await request(app).post('/api/v1/supplier-invoices/preview').set('Authorization',`Bearer ${a.token}`).send(body);
  expect(preview.status).toBe(200);expect(preview.body.data).toMatchObject({currency:'INR',subtotal:'9.12',totalTax:'1.64',totalAmount:'10.76'});
  const options=await request(app).get('/api/v1/supplier-invoices/receiving-options').query({supplierId:a.supplier.id,search:source.grn.grnNumber,limit:1}).set('Authorization',`Bearer ${a.token}`);
  expect(options.status).toBe(200);expect(options.body.meta.totalCount).toBe(1);expect(options.body.data[0].lines[0]).toMatchObject({id:source.grn.lines[0].id,receivedQuantity:'2.0000',remainingQuantity:'2.0000',unitCost:'9.1234'});
  expect(await prisma.supplierInvoice.count()).toBe(count);expect(await prisma.auditLog.count()).toBe(audits);
  expect((await request(app).get('/api/v1/supplier-invoices/receiving-options').query({supplierId:a.supplier.id}).set('Authorization',`Bearer ${b.token}`)).status).toBe(404);
 });
 it('uses server search/date pagination and protects preview permissions',async()=>{
  const source=await receiving();const created=await post(payload(source));expect(created.status).toBe(201);
  const list=await request(app).get('/api/v1/supplier-invoices').query({search:created.body.data.invoice.supplierInvoiceNumber,from:'2026-10-13',to:'2026-10-13',limit:1}).set('Authorization',`Bearer ${a.token}`);
  expect(list.status).toBe(200);expect(list.body.meta.totalCount).toBe(1);
  expect((await request(app).post('/api/v1/supplier-invoices/preview').set('Authorization',`Bearer ${reader}`).send(payload(source))).status).toBe(403);
 });
});
