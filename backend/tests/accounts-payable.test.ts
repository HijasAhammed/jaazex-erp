import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {AccountsPayableService,accountsPayableQuery,tenantReportingDate} from '../src/services/accounts-payable.service';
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

const asOf=new Date('2026-10-13T12:00:00Z');const query=(extra:any={})=>accountsPayableQuery.parse(extra);
async function apBill(owner:any,dueDate='2026-10-13',finalize=true){const source=await receiving(owner,'100.0000');const body={...payload(source),invoiceDate:'2026-01-01',dueDate};const created=await post(body,owner.token);expect(created.status).toBe(201);if(!finalize)return created.body.data.invoice;const response=await request(app).post(`/api/v1/supplier-invoices/${created.body.data.invoice.id}/finalize`).set('Authorization',`Bearer ${owner.token}`).send({});expect(response.status).toBe(200);return response.body.data.invoice;}
describe('Current accounts payable in a disposable PostgreSQL snapshot',()=>{
 it('returns precise zero summaries, all aging buckets and paginated empty lists for an empty tenant',async()=>{const owner=await tenant();const r=await AccountsPayableService.report(owner.company.id,query(),asOf);expect(r.summary).toMatchObject({totalOutstanding:'0.00',overdueAmount:'0.00',dueSoonAmount:'0.00',outstandingBillCount:0});expect(r.aging).toHaveLength(5);expect(r.aging.every(a=>a.amount==='0.00')).toBe(true);expect(r.suppliers.data).toEqual([]);expect(r.bills.data).toEqual([]);expect(r.trend.available).toBe(false);});
 it('excludes draft/cancelled bills and subtracts actual partial/full payments exactly once',async()=>{const owner=await tenant();await apBill(owner,'2026-10-12',false);const canceled=await apBill(owner,'2026-10-12');await prisma.supplierInvoice.update({where:{id:canceled.id},data:{status:'CANCELLED'}});const partial=await apBill(owner,'2026-10-12'),paid=await apBill(owner,'2026-10-12'),unpaid=await apBill(owner,'2026-10-13');expect((await payment({...paymentBody(partial,'11.80'),paymentDate:'2026-10-13'},owner.token)).status).toBe(201);expect((await payment({...paymentBody(paid,'118.00'),paymentDate:'2026-10-13'},owner.token)).status).toBe(201);const r=await AccountsPayableService.report(owner.company.id,query({billWindow:'all'}),asOf);expect(r.summary).toEqual({totalOutstanding:'224.20',overdueAmount:'106.20',dueSoonAmount:'118.00',outstandingBillCount:2,unpaidBillCount:1,partiallyPaidBillCount:1,paidBillCount:1});expect(r.bills.data.map(b=>b.id).sort()).toEqual([partial.id,unpaid.id].sort());});
 it('defines exact overdue/day-soon and all aging boundary buckets',async()=>{const owner=await tenant();const days=[0,-7,1,30,31,60,61,90,91];for(const delta of days){const date=new Date(Date.UTC(2026,9,13-delta)).toISOString().slice(0,10);await apBill(owner,date);}const r=await AccountsPayableService.report(owner.company.id,query({billWindow:'upcoming'}),asOf);expect(r.summary.totalOutstanding).toBe('1062.00');expect(r.summary.overdueAmount).toBe('826.00');expect(r.summary.dueSoonAmount).toBe('236.00');expect(r.aging.map(a=>[a.bucket,a.amount,a.billCount])).toEqual([['current','236.00',2],['1-30','236.00',2],['31-60','236.00',2],['61-90','236.00',2],['90+','118.00',1]]);expect(r.bills.meta.totalCount).toBe(2);});
 it('uses India/UAE local dates without mixing INR/AED',async()=>{const india=await tenant(),emirates=await tenant('UAE');await apBill(india,'2026-10-12');await apBill(emirates,'2026-10-12');const utc=new Date('2026-10-12T19:00:00Z');const first=await AccountsPayableService.report(india.company.id,query(),utc),second=await AccountsPayableService.report(emirates.company.id,query(),utc);expect(first).toMatchObject({currency:'INR',reportingDate:'2026-10-13',timezone:'Asia/Kolkata'});expect(first.summary.overdueAmount).toBe('118.00');expect(second).toMatchObject({currency:'AED',reportingDate:'2026-10-12',timezone:'Asia/Dubai'});expect(second.summary.totalOutstanding).toBe('105.00');expect(second.summary.overdueAmount).toBe('0.00');expect(tenantReportingDate(utc,'UAE').date).toBe('2026-10-12');});
 it('paginates aggregated supplier balances and overdue/upcoming bills on the server',async()=>{const owner=await tenant();const second=await prisma.supplier.create({data:{...owner.supplier,id:randomUUID(),supplierCode:'SECOND',name:'Second synthetic supplier'}});await apBill(owner,'2026-10-12');await apBill({...owner,supplier:second},'2026-10-12');const first=await AccountsPayableService.report(owner.company.id,query({limit:1}),asOf),next=await AccountsPayableService.report(owner.company.id,query({limit:1,page:2,billPage:2}),asOf);expect(first.suppliers.meta.totalCount).toBe(2);expect(first.bills.meta.totalCount).toBe(2);expect(first.suppliers.data[0].supplierId).not.toBe(next.suppliers.data[0].supplierId);expect(first.bills.data[0].id).not.toBe(next.bills.data[0].id);const filtered=await AccountsPayableService.report(owner.company.id,query({supplierSearch:'Second'}),asOf);expect(filtered.suppliers.data).toHaveLength(1);expect(filtered.summary.totalOutstanding).toBe('236.00');});
 it('fails closed for stored balances inconsistent with recorded payments',async()=>{const owner=await tenant();const bill=await apBill(owner);await prisma.supplierInvoice.update({where:{id:bill.id},data:{balanceAmount:'1'}});await expect(AccountsPayableService.report(owner.company.id,query(),asOf)).rejects.toMatchObject({code:'SUPPLIER_PAYABLE_INTEGRITY_ERROR'});});
 it('fails closed for invoice/payment/supplier currency or ownership corruption',async()=>{const owner=await tenant();const bill=await apBill(owner);const p=await payment({...paymentBody(bill,'1'),paymentDate:'2026-10-13'},owner.token);expect(p.status).toBe(201);await prisma.supplierPayment.update({where:{id:p.body.data.payment.id},data:{currency:'AED'}});await expect(AccountsPayableService.report(owner.company.id,query(),asOf)).rejects.toMatchObject({code:'SUPPLIER_PAYABLE_INTEGRITY_ERROR'});await prisma.supplierPayment.update({where:{id:p.body.data.payment.id},data:{currency:'INR',companyId:b.company.id}});await expect(AccountsPayableService.report(owner.company.id,query(),asOf)).rejects.toMatchObject({code:'SUPPLIER_PAYABLE_INTEGRITY_ERROR'});});
 it('rejects missing due dates at the database boundary instead of inventing dates',async()=>{const owner=await tenant();const bill=await apBill(owner);await expect(prisma.$executeRaw`UPDATE "SupplierInvoice" SET "dueDate"=NULL WHERE id=${bill.id} AND "companyId"=${owner.company.id}`).rejects.toBeDefined();expect((await AccountsPayableService.report(owner.company.id,query(),asOf)).summary.totalOutstanding).toBe('118.00');});
 it('enforces authentication, both read permissions, Purchasing, query validation and tenant isolation',async()=>{const owner=await tenant();await apBill(owner);const endpoint='/api/v1/dashboard/accounts-payable';expect((await request(app).get(endpoint)).status).toBe(401);expect((await request(app).get(endpoint).set('Authorization',`Bearer ${reader}`)).status).toBe(403);const allowed=await request(app).get(endpoint).set('Authorization',`Bearer ${owner.token}`);expect(allowed.status).toBe(200);expect(allowed.body.data.companyId).toBe(owner.company.id);const other=await request(app).get(endpoint).set('Authorization',`Bearer ${b.token}`);expect(other.status).toBe(200);expect(other.body.data.summary.totalOutstanding).toBe('0.00');expect((await request(app).get(endpoint).query({companyId:owner.company.id}).set('Authorization',`Bearer ${b.token}`)).status).toBe(403);expect((await request(app).get(endpoint).query({asOf:'2020-01-01'}).set('Authorization',`Bearer ${owner.token}`)).status).toBe(400);const module=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});await prisma.companyModuleOverride.create({data:{companyId:owner.company.id,moduleId:module.id,enabled:false}});expect((await request(app).get(endpoint).set('Authorization',`Bearer ${owner.token}`)).body.error.code).toBe('MODULE_DISABLED');});
 it.each([
   { reportingInstant: '2026-10-13T12:00:00Z', overdue: '0.00' },
   { reportingInstant: '2026-10-14T12:00:00Z', overdue: '118.00' },
 ])('adds permission-gated AP to financial-summary at $reportingInstant without changing sales/AR', async ({ reportingInstant, overdue }) => {
   // Freeze Date only: PostgreSQL, HTTP and transaction timers must remain real.
   vi.useFakeTimers({ toFake: ['Date'] });
   vi.setSystemTime(new Date(reportingInstant));
   try {
     const owner = await tenant();
     await apBill(owner, '2026-10-13');
     const result = await request(app).get('/api/v1/dashboard/financial-summary').set('Authorization', `Bearer ${owner.token}`);
     expect(result.status).toBe(200);
     expect(result.body.data.asOf).toBe(new Date(reportingInstant).toISOString());
     expect(result.body.data.accountsPayable).toEqual({ available: true, amount: '118.00', overdue });
     expect(result.body.data.invoicedSales.netSales).toBe('0.00');
     expect(result.body.data.accountsReceivable.totalOutstanding).toBe('0.00');
     const module = await prisma.module.findUniqueOrThrow({ where: { code: 'purchases' } });
     await prisma.companyModuleOverride.create({ data: { companyId: owner.company.id, moduleId: module.id, enabled: false } });
     const denied = await request(app).get('/api/v1/dashboard/financial-summary').set('Authorization', `Bearer ${owner.token}`);
     expect(denied.status).toBe(200);
     expect(denied.body.data.accountsPayable).toEqual({ available: false, amount: null });
   } finally {
     vi.useRealTimers();
   }
 });
 it.each([
   { label: 'yesterday', dueDate: '2026-10-12', overdueDays: 1, overdue: '118.00', dueSoon: '0.00' },
   { label: 'today', dueDate: '2026-10-13', overdueDays: 0, overdue: '0.00', dueSoon: '118.00' },
   { label: 'tomorrow', dueDate: '2026-10-14', overdueDays: -1, overdue: '0.00', dueSoon: '118.00' },
   { label: 'in seven days', dueDate: '2026-10-20', overdueDays: -7, overdue: '0.00', dueSoon: '118.00' },
   { label: 'in eight days', dueDate: '2026-10-21', overdueDays: -8, overdue: '0.00', dueSoon: '0.00' },
 ])('classifies a bill due $label using the fixed tenant reporting date', async ({ dueDate, overdueDays, overdue, dueSoon }) => {
   const owner = await tenant();
   const bill = await apBill(owner, dueDate);
   const report = await AccountsPayableService.report(owner.company.id, query({ billWindow: 'all' }), asOf);
   expect(report.reportingDate).toBe('2026-10-13');
   expect(report.summary).toMatchObject({ totalOutstanding: '118.00', overdueAmount: overdue, dueSoonAmount: dueSoon });
   expect(report.bills.data).toHaveLength(1);
   expect(report.bills.data[0]).toMatchObject({ id: bill.id, overdueDays, outstanding: '118.00' });
   const bucket = overdueDays > 0 ? '1-30' : 'current';
   expect(report.aging.find(row => row.bucket === bucket)).toMatchObject({ amount: '118.00', billCount: 1 });
   const upcoming = await AccountsPayableService.report(owner.company.id, query({ billWindow: 'upcoming' }), asOf);
   expect(upcoming.bills.meta.totalCount).toBe(dueSoon === '118.00' ? 1 : 0);
   const pastDue = await AccountsPayableService.report(owner.company.id, query({ billWindow: 'overdue' }), asOf);
   expect(pastDue.bills.meta.totalCount).toBe(overdueDays > 0 ? 1 : 0);
 });
 it.each([
   { country: 'INDIA', timezone: 'Asia/Kolkata', currency: 'INR', amount: '118.00',
     beforeMidnight: '2026-10-13T18:29:59.999Z', midnight: '2026-10-13T18:30:00.000Z' },
   { country: 'UAE', timezone: 'Asia/Dubai', currency: 'AED', amount: '105.00',
     beforeMidnight: '2026-10-13T19:59:59.999Z', midnight: '2026-10-13T20:00:00.000Z' },
 ])('moves a bill from due today to overdue exactly at $country local midnight', async ({ country, timezone, currency, amount, beforeMidnight, midnight }) => {
   const owner = await tenant(country);
   const bill = await apBill(owner, '2026-10-13');
   const before = await AccountsPayableService.report(owner.company.id, query({ billWindow: 'all' }), new Date(beforeMidnight));
   const after = await AccountsPayableService.report(owner.company.id, query({ billWindow: 'all' }), new Date(midnight));
   expect(before).toMatchObject({ reportingDate: '2026-10-13', timezone, currency });
   expect(before.summary).toMatchObject({ totalOutstanding: amount, overdueAmount: '0.00', dueSoonAmount: amount });
   expect(before.bills.data[0]).toMatchObject({ id: bill.id, overdueDays: 0 });
   expect(before.aging.find(row => row.bucket === 'current')).toMatchObject({ amount, billCount: 1 });
   expect(after).toMatchObject({ reportingDate: '2026-10-14', timezone, currency });
   expect(after.summary).toMatchObject({ totalOutstanding: amount, overdueAmount: amount, dueSoonAmount: '0.00' });
   expect(after.bills.data[0]).toMatchObject({ id: bill.id, overdueDays: 1 });
   expect(after.aging.find(row => row.bucket === '1-30')).toMatchObject({ amount, billCount: 1 });
 });
 it('is read-only and leaves bills, payments, stock and receipts unchanged',async()=>{const owner=await tenant();const bill=await apBill(owner);const invoice=await prisma.supplierInvoice.findUnique({where:{id:bill.id},include:{lines:true}}),payments=await prisma.supplierPayment.count(),stock=await prisma.inventoryStock.findMany(),ledger=await prisma.stockMovement.count(),receipts=await prisma.goodsReceipt.findMany({where:{companyId:owner.company.id},include:{lines:true}});await AccountsPayableService.report(owner.company.id,query(),asOf);expect(await prisma.supplierInvoice.findUnique({where:{id:bill.id},include:{lines:true}})).toEqual(invoice);expect(await prisma.supplierPayment.count()).toBe(payments);expect(await prisma.inventoryStock.findMany()).toEqual(stock);expect(await prisma.stockMovement.count()).toBe(ledger);expect(await prisma.goodsReceipt.findMany({where:{companyId:owner.company.id},include:{lines:true}})).toEqual(receipts);});
});
