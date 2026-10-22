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
import { AccountsPayableService, accountsPayableQuery } from '../src/services/accounts-payable.service';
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
    // Synthetic, structure-only identifiers confined to disposable fixtures; not genuine registrations.
    gstin: country === 'INDIA' ? '32ABCDE1234F1Z5' : null, trn: country === 'UAE' ? '100123456789003' : null,
    taxRegistrationType: 'REGULAR', isRegistered: true } });
  const supplier = await prisma.supplier.create({ data: { companyId: company.id, supplierCode: 'SUP-001', name: 'Disposable supplier', country, currency,
    state: 'Kerala', taxRegistrationType: 'REGULAR', taxRegistrationNumber: country === 'INDIA' ? '32ABCDE1234F1Z5' : '100123456789003' } });
  const category = await prisma.productCategory.create({ data: { companyId: company.id, code: 'BILL', name: 'Disposable goods' } });
  const unit = await prisma.unitOfMeasure.create({ data: { companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs' } });
  await UserPermissionGrantService.provision({companyId:company.id,userId:user.id,permissions:['supplier_invoices.read','supplier_invoices.create','supplier_invoices.finalize','supplier_payments.read','supplier_payments.create'],reason:'Explicit disposable supplier finalization fixture'},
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


const payment=(body:any,token=a.token)=>request(app).post('/api/v1/supplier-payments').set('Authorization',`Bearer ${token}`).send(body);
async function payable(owner=a){const source=await receiving(owner,'100.0000');const created=await post(payload(source),owner.token);expect(created.status).toBe(201);const finalized=await request(app).post(`/api/v1/supplier-invoices/${created.body.data.invoice.id}/finalize`).set('Authorization',`Bearer ${owner.token}`).send({});expect(finalized.status).toBe(200);return {source,invoice:finalized.body.data.invoice};}
function paymentBody(invoice:any,amount='40.25'){return {requestId:randomUUID(),supplierInvoiceId:invoice.id,supplierId:invoice.supplierId,amount,currency:invoice.currency,paymentDate:'2026-10-14',paymentMethod:'BANK_TRANSFER',referenceNumber:'Synthetic remittance',notes:null};}
describe('Durable supplier payments (new disposable PostgreSQL)',()=>{
 it('records partial then full payments and preserves financial totals, line items, GRN and inventory',async()=>{
  const {source,invoice}=await payable();const original=await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id},include:{lines:true}});
  const stocks=await prisma.inventoryStock.findMany(),moves=await prisma.stockMovement.count(),grn=await prisma.goodsReceipt.findUnique({where:{id:source.grn.id},include:{lines:true}});
  const first=await payment(paymentBody(invoice));expect(first.status).toBe(201);expect(first.body.data.payment.amount).toBe('40.25');expect(first.body.data.payment.payloadHash).toBeUndefined();
  expect(await prisma.supplierInvoice.findUnique({where:{id:invoice.id}})).toMatchObject({status:'PARTIALLY_PAID'});
  const last=await payment(paymentBody(invoice,'77.75'));expect(last.status).toBe(201);const after=await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id},include:{lines:true}});
  expect(after.status).toBe('PAID');expect(after.paidAmount.toFixed(2)).toBe('118.00');expect(after.balanceAmount.toFixed(2)).toBe('0.00');
  for(const key of ['totalAmount','subtotal','totalTax','taxableAmount','finalizedAt','lines'] as const)expect(after[key]).toEqual(original[key]);
  expect(await prisma.inventoryStock.findMany()).toEqual(stocks);expect(await prisma.stockMovement.count()).toBe(moves);expect(await prisma.goodsReceipt.findUnique({where:{id:source.grn.id},include:{lines:true}})).toEqual(grn);
 });
 it('replays an identical canonical request without duplicating payment or audit, including after full payment',async()=>{
  const {invoice}=await payable();const body=paymentBody(invoice,'118.0');const x=await payment(body);expect(x.status).toBe(201);
  const retry=await payment({...body,amount:'118.00',requestId:body.requestId.toUpperCase()});expect(retry.status).toBe(200);expect(retry.body.data.replayed).toBe(true);expect(retry.body.data.payment.id).toBe(x.body.data.payment.id);
  expect(await prisma.supplierPayment.count({where:{supplierInvoiceId:invoice.id}})).toBe(1);expect(await prisma.auditLog.count({where:{event:'SUPPLIER_PAYMENT_RECORDED',details:{path:['invoiceId'],equals:invoice.id}}})).toBe(1);
 });
 it('rejects a conflicting payload for the same durable request ID',async()=>{const {invoice}=await payable();const body=paymentBody(invoice);expect((await payment(body)).status).toBe(201);expect((await payment({...body,amount:'41.00'})).body.error.code).toBe('SUPPLIER_PAYMENT_REQUEST_CONFLICT');});
 it('serializes concurrent identical requests',async()=>{const {invoice}=await payable();const body=paymentBody(invoice);const results=await Promise.all([payment(body),payment(body)]);expect(results.map(r=>r.status).sort()).toEqual([200,201]);expect(await prisma.supplierPayment.count({where:{supplierInvoiceId:invoice.id}})).toBe(1);});
 it('prevents concurrent overpayment while allowing concurrent exact partial settlement',async()=>{const {invoice}=await payable();const contested=await Promise.all([payment(paymentBody(invoice,'80')),payment(paymentBody(invoice,'80'))]);expect(contested.map(r=>r.status).sort()).toEqual([201,409]);const next=await payable();const paid=await Promise.all([payment(paymentBody(next.invoice,'59')),payment(paymentBody(next.invoice,'59'))]);expect(paid.map(r=>r.status)).toEqual([201,201]);expect((await prisma.supplierInvoice.findUniqueOrThrow({where:{id:next.invoice.id}})).balanceAmount.toFixed(2)).toBe('0.00');});
 it('rejects overpayment, zero/negative amounts, excessive precision and invalid dates',async()=>{const {invoice}=await payable();const body=paymentBody(invoice);for(const changed of [{amount:'119'},{amount:'0'},{amount:'-1'},{amount:'0.001'},{paymentDate:'2026-02-30'},{paymentDate:'2026-10-12'}])expect((await payment({...body,...changed,requestId:randomUUID()})).status).toBeGreaterThanOrEqual(400);expect(await prisma.supplierPayment.count({where:{supplierInvoiceId:invoice.id}})).toBe(0);});
 it('isolates create, list, view and request IDs across tenants',async()=>{const {invoice}=await payable();const body=paymentBody(invoice);expect((await payment(body,b.token)).status).toBe(404);const result=await payment(body);expect(result.status).toBe(201);expect((await request(app).get('/api/v1/supplier-payments/'+result.body.data.payment.id).set('Authorization',`Bearer ${b.token}`)).status).toBe(404);const list=await request(app).get('/api/v1/supplier-payments').query({supplierInvoiceId:invoice.id}).set('Authorization',`Bearer ${b.token}`);expect(list.body.data).toEqual([]);const other=await payable(b);expect((await payment({...paymentBody(other.invoice),requestId:body.requestId},b.token)).status).toBe(201);});
 it('rejects mismatched suppliers and currencies',async()=>{const {invoice}=await payable();expect((await payment({...paymentBody(invoice),supplierId:b.supplier.id})).body.error.code).toBe('SUPPLIER_PAYMENT_SUPPLIER_MISMATCH');expect((await payment({...paymentBody(invoice),currency:'AED'})).body.error.code).toBe('CURRENCY_MISMATCH');});
 it('rejects draft and cancelled bills and inconsistent payment-ledger balances',async()=>{const source=await receiving();const draft=await post(payload(source));expect((await payment(paymentBody(draft.body.data.invoice))).body.error.code).toBe('SUPPLIER_INVOICE_NOT_PAYABLE');const {invoice}=await payable();await prisma.supplierInvoice.update({where:{id:invoice.id},data:{paidAmount:'1'}});expect((await payment(paymentBody(invoice))).body.error.code).toBe('SUPPLIER_PAYMENT_INTEGRITY_ERROR');});
 it('enforces payment permissions, module entitlement and immutable API scope',async()=>{const {invoice}=await payable();expect((await payment(paymentBody(invoice),reader)).status).toBe(403);expect((await request(app).get('/api/v1/supplier-payments')).status).toBe(401);const owner=await tenant();const other=await payable(owner);const module=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});await prisma.companyModuleOverride.create({data:{companyId:owner.company.id,moduleId:module.id,enabled:false}});expect((await payment(paymentBody(other.invoice),owner.token)).body.error.code).toBe('MODULE_DISABLED');expect((await request(app).delete('/api/v1/supplier-payments/'+randomUUID()).set('Authorization',`Bearer ${a.token}`)).status).toBe(404);});
 it('rolls back payment, invoice balance, sequence and audit on real PostgreSQL audit failure',async()=>{const {invoice}=await payable();const before=await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id}});const sequence=await prisma.tenantSequence.findUnique({where:{companyId_entityType:{companyId:a.company.id,entityType:'SUPPLIER_PAYMENT'}}});const constraint='payment_audit_'+randomUUID().replace(/-/g,'_');await prisma.$executeRawUnsafe(`ALTER TABLE audit_logs ADD CONSTRAINT "${constraint}" CHECK (event <> 'SUPPLIER_PAYMENT_RECORDED' OR details->>'invoiceId' <> '${invoice.id}') NOT VALID`);const body=paymentBody(invoice);try{expect((await payment(body)).status).toBe(500);}finally{await prisma.$executeRawUnsafe(`ALTER TABLE audit_logs DROP CONSTRAINT "${constraint}"`);}expect(await prisma.supplierPayment.count({where:{supplierInvoiceId:invoice.id}})).toBe(0);expect(await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id}})).toEqual(before);expect(await prisma.tenantSequence.findUnique({where:{companyId_entityType:{companyId:a.company.id,entityType:'SUPPLIER_PAYMENT'}}})).toEqual(sequence);expect((await payment(body)).status).toBe(201);});
 it('lists paginated exact payment history and globally safe tenant-local payment numbers',async()=>{const x=await payable(),y=await payable(b);const first=await payment(paymentBody(x.invoice)),second=await payment(paymentBody(y.invoice),b.token);expect(first.status).toBe(201);expect(second.status).toBe(201);expect(first.body.data.payment.paymentNumber).not.toBe(second.body.data.payment.paymentNumber);const list=await request(app).get('/api/v1/supplier-payments').query({supplierInvoiceId:x.invoice.id,limit:1,from:'2026-10-14',to:'2026-10-14'}).set('Authorization',`Bearer ${a.token}`);expect(list.body.meta.totalCount).toBe(1);expect(list.body.data[0].amount).toBe('40.25');});
 it('keeps both payment permissions out of every standard global role mapping',async()=>{const roles=await prisma.role.findMany({where:{name:{in:['COMPANY_ADMIN','SUPER_ADMIN','MANAGER','EMPLOYEE']}},include:{rolePermissions:{include:{permission:true}}}});for(const role of roles)expect(role.rolePermissions.some(r=>r.permission.name.startsWith('supplier_payments.'))).toBe(false);});
});

it('resolves durable payment outcome read-only and never exposes another tenant request',async()=>{const {invoice}=await payable();const body=paymentBody(invoice);const created=await payment(body);expect(created.status).toBe(201);const path='/api/v1/supplier-payments/request/'+body.requestId;expect((await request(app).get(path).set('Authorization',`Bearer ${a.token}`)).body.data.id).toBe(created.body.data.payment.id);expect((await request(app).get(path).set('Authorization',`Bearer ${b.token}`)).status).toBe(404);});

it('rejects a stale optional balance precondition across different payment requests',async()=>{const {invoice}=await payable();const first={...paymentBody(invoice,'40.25'),expectedBalance:'118.00'};expect((await payment(first)).status).toBe(201);const stale=await payment({...first,requestId:randomUUID()});expect(stale.body.error.code).toBe('SUPPLIER_PAYABLE_CHANGED');expect(await prisma.supplierPayment.count({where:{supplierInvoiceId:invoice.id}})).toBe(1);expect((await payment(first)).body.data.replayed).toBe(true);});

// Set only the real service transaction's local timezone; never change database/role defaults.
describe('Supplier payment calendar-date representation', () => {
 for (const timezone of ['Asia/Kolkata', 'Asia/Dubai', 'UTC']) {
  for (const country of ['INDIA', 'UAE']) {
   it(`preserves midnight, settlement and replay for ${country} under ${timezone}`, async () => {
    const [identity] = await prisma.$queryRaw<{ database: string }[]>`SELECT current_database() AS database`;
    expect(identity.database).toMatch(/^jaazex_erp_test_/);
    expect(identity.database).not.toBe('jaazex_erp_test_1791976553312_6a91fb7b');
    const owner = await tenant(country);
    const { invoice } = await payable(owner);
    const transaction = prisma.$transaction.bind(prisma);

    // Real PostgreSQL transactions and financial writes; only connection-local test setup is injected.
    prisma.$transaction = ((callback: any, options: any) => transaction(async (tx: any) => {
     await tx.$queryRaw`SELECT set_config('TimeZone', ${timezone}, true)`;
     const [setting] = await tx.$queryRaw`SELECT current_setting('TimeZone') AS timezone`;
     expect(setting.timezone).toBe(timezone);
     // Independently reproduce the old raw-Date coercion without inserting any historical record.
     const [conversion] = await tx.$queryRaw`SELECT ${new Date('2026-10-14T00:00:00Z')}::timestamp AS previous`;
     expect(conversion.previous.toISOString()).toBe(timezone === 'Asia/Kolkata'
      ? '2026-10-14T05:30:00.000Z' : timezone === 'Asia/Dubai'
      ? '2026-10-14T04:00:00.000Z' : '2026-10-14T00:00:00.000Z');
     return callback(tx);
    }, options)) as typeof prisma.$transaction;
    try {
     const body = paymentBody(invoice);
     const first = await payment(body, owner.token);
     expect(first.status).toBe(201);
     expect(first.body.data.payment.paymentDate).toBe('2026-10-14T00:00:00.000Z');
     const stored = await prisma.supplierPayment.findUniqueOrThrow({where:{id:first.body.data.payment.id}});
     expect(stored.paymentDate.toISOString()).toBe('2026-10-14T00:00:00.000Z');
     const balance = country === 'INDIA' ? '77.75' : '64.75';
     const partiallyPaid = await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id}});
     expect(partiallyPaid.status).toBe('PARTIALLY_PAID');
     expect(partiallyPaid.balanceAmount.toFixed(2)).toBe(balance);
     // The due date is November 12: tenant-local midnight controls overdue, not payment timestamps.
     for (const [instant, overdue] of country === 'INDIA'
      ? [['2026-11-12T18:29:59.999Z', '0.00'], ['2026-11-12T18:30:00.000Z', balance]]
      : [['2026-11-12T19:59:59.999Z', '0.00'], ['2026-11-12T20:00:00.000Z', balance]]) {
      const report = await AccountsPayableService.report(owner.company.id, accountsPayableQuery.parse({}), new Date(instant));
      expect(report.summary.totalOutstanding).toBe(balance);
      expect(report.summary.overdueAmount).toBe(overdue);
     }
     // Year boundary is another calendar date, not a host-local instant.
     const finalBody = {...paymentBody(invoice, balance), paymentDate:'2027-01-01'};
     const last = await payment(finalBody, owner.token);
     expect(last.status).toBe(201);
     expect(last.body.data.payment.paymentDate).toBe('2027-01-01T00:00:00.000Z');
     const replay = await payment(finalBody, owner.token);
     expect(replay.status).toBe(200);
     expect(replay.body.data.replayed).toBe(true);
     expect(replay.body.data.payment).toEqual(last.body.data.payment);
     const settled = await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id}});
     expect(settled.status).toBe('PAID');
     expect(settled.balanceAmount.toFixed(2)).toBe('0.00');
     expect(settled.paidAmount.toFixed(2)).toBe(invoice.totalAmount);
     expect(await prisma.supplierPayment.count({where:{supplierInvoiceId:invoice.id}})).toBe(2);
     expect(await prisma.auditLog.count({where:{event:'SUPPLIER_PAYMENT_RECORDED',details:{path:['invoiceId'],equals:invoice.id}}})).toBe(2);
     const list = await request(app).get('/api/v1/supplier-payments').query({supplierInvoiceId:invoice.id,from:'2027-01-01',to:'2027-01-01'}).set('Authorization', `Bearer ${owner.token}`);
     expect(list.status).toBe(200);
     expect(list.body.meta.totalCount).toBe(1);
     expect(list.body.data[0].id).toBe(last.body.data.payment.id);
     expect((await AccountsPayableService.report(owner.company.id, accountsPayableQuery.parse({}), new Date('2027-01-01T00:00:00Z'))).summary.totalOutstanding).toBe('0.00');
    } finally { prisma.$transaction = transaction; }
   });
  }
 }
});
