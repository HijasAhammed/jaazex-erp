import {randomUUID,createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import request from 'supertest';
import {prisma} from '../src/config/database';
import {createApp} from '../src/app';
import {SeedService} from '../src/services/seed.service';
import {PasswordService} from '../src/services/password.service';
import {UserPermissionGrantService} from '../src/services/user-permission-grant.service';
import {GoodsReceiptService} from '../src/services/goods-receipt.service';
import {AccountsPayableService,accountsPayableQuery} from '../src/services/accounts-payable.service';
import {createSuperAdminFixture,createTestPassword} from './helpers/fixtures';

const app=createApp(),evidence:any[]=[];
const permissions=['supplier_invoices.read','supplier_invoices.create','supplier_invoices.finalize','supplier_payments.read','supplier_payments.create'] as const;
let actorId:string,a:any,b:any,uae:any,restricted:string,main:any,boundary:any,vat:any,rounding:any,inventoryBaseline:any;
const amountDate='2026-10-14',asOf=new Date('2026-10-14T12:00:00Z');
const invariantTables=['inventory_stocks','stock_movements','PurchaseOrder','PurchaseOrderLine','GoodsReceipt','GoodsReceiptLine'];
async function hashes(tables:string[]){const output:any={};for(const table of tables){const rows=await prisma.$queryRawUnsafe<any[]>('SELECT * FROM "'+table+'" ORDER BY id');output[table]={count:rows.length,sha256:createHash('sha256').update(JSON.stringify(rows)).digest('hex')};}return output;}
async function invariant(){expect(await hashes(invariantTables)).toEqual(inventoryBaseline);}
async function financial(){return hashes(['SupplierInvoice','SupplierInvoiceLine','SupplierPayment','tenant_sequences','audit_logs']);}
async function login(email:string,password:string){const response=await request(app).post('/api/v1/auth/login').send({email,password});expect(response.status).toBe(200);expect(response.body.data.tokens.accessToken).toEqual(expect.any(String));return response.body.data.tokens.accessToken as string;}
async function tenant(country='INDIA'){
 const key=randomUUID(),currency=country==='INDIA'?'INR':'AED',password=createTestPassword();
 const company=await prisma.company.create({data:{companyCode:'ACCEPT-'+key,name:'Synthetic acceptance company',country,currency,state:'Kerala'}});
 const role=await prisma.role.findUniqueOrThrow({where:{name:'COMPANY_ADMIN'}});
 const user=await prisma.user.create({data:{companyId:company.id,roleId:role.id,email:key+'@example.test',fullName:'Synthetic acceptance operator',passwordHash:await PasswordService.hash(password)}});
 const plan=await prisma.plan.findUniqueOrThrow({where:{code:'ENTERPRISE'}});
 await prisma.companySubscription.create({data:{companyId:company.id,planId:plan.id,status:'ACTIVE'}});
 // Structure-only synthetic identifiers; never legitimate registrations or populated-database fixtures.
 await prisma.companyTaxConfig.create({data:{companyId:company.id,taxRegime:country==='INDIA'?'GST':'VAT',state:'Kerala',gstin:country==='INDIA'?'32ABCDE1234F1Z5':null,trn:country==='UAE'?'100123456789003':null,taxRegistrationType:'REGULAR',taxRegistrationStatus:'ACTIVE',isRegistered:true}});
 const supplier=await prisma.supplier.create({data:{companyId:company.id,supplierCode:'SYNTHETIC',name:'Synthetic acceptance supplier',country,currency,state:'Kerala',taxRegistrationType:'REGULAR',taxRegistrationNumber:country==='INDIA'?'32ABCDE1234F1Z5':'100123456789003'}});
 const category=await prisma.productCategory.create({data:{companyId:company.id,code:'ACCEPT',name:'Synthetic goods'}});
 const unit=await prisma.unitOfMeasure.create({data:{companyId:company.id,code:'PCS',name:'Pieces',symbol:'pcs'}});
 const warehouse=await prisma.warehouse.create({data:{companyId:company.id,warehouseCode:'ACCEPT-WH',name:'Synthetic receiving warehouse',country}});
 await UserPermissionGrantService.provision({companyId:company.id,userId:user.id,permissions:[...permissions],reason:'Explicit Phase 4D-3G6C disposable acceptance fixture only'},{authorized:true,actorUserId:actorId});
 return{company,user,supplier,category,unit,warehouse,token:await login(user.email,password)};
}
async function receiving(owner:any,tracked=false,quantity='1.0000',cost='100.0000',lineTotal='100.00'){
 const product=await prisma.product.create({data:{companyId:owner.company.id,sku:randomUUID(),name:'Synthetic acceptance product',categoryId:owner.category.id,unitId:owner.unit.id,currency:owner.company.currency,productType:'GOODS',isStockTracked:tracked,taxCategory:owner.company.country==='INDIA'?'GST_STANDARD':'VAT_STANDARD',defaultTaxRate:owner.company.country==='INDIA'?18:5}});
 const po=await prisma.purchaseOrder.create({data:{companyId:owner.company.id,poNumber:'ACCEPT-'+randomUUID(),supplierId:owner.supplier.id,currency:owner.company.currency,status:'CONFIRMED',subtotal:cost==='9.1250'?'18.26':lineTotal,discountAmount:cost==='9.1250'?'0.01':'0.00',totalAmount:lineTotal,createdByUserId:owner.user.id,lines:{create:{productId:product.id,quantity,unitPrice:cost==='9.1250'?'9.13':'100.00',discountAmount:cost==='9.1250'?'0.01':'0.00',lineTotal}}},include:{lines:true}});
 const receipt=await GoodsReceiptService.create(owner.company.id,owner.user.id,po.id,{requestId:randomUUID(),warehouseId:owner.warehouse.id,lines:[{purchaseOrderLineId:po.lines[0].id,productId:product.id,quantity,unitCost:cost}]});
 return{owner,product,po,grn:receipt.receipt};
}
function draftBody(source:any,quantity='1.0000'){return{requestId:randomUUID(),supplierInvoiceNumber:'ACCEPT-'+randomUUID(),supplierId:source.owner.supplier.id,purchaseOrderId:source.po.id,goodsReceiptId:source.grn.id,invoiceDate:'2026-10-13',dueDate:'2026-10-13',currency:source.owner.company.currency,taxMode:'STANDARD_DOMESTIC',pricingMode:'TAX_EXCLUSIVE',lines:[{goodsReceiptLineId:source.grn.lines[0].id,productId:source.product.id,quantity}]};}
const postDraft=(source:any,body=draftBody(source),token=source.owner.token)=>request(app).post('/api/v1/supplier-invoices').set('Authorization','Bearer '+token).send(body);
const finalize=(id:string,token=a.token)=>request(app).post('/api/v1/supplier-invoices/'+id+'/finalize').set('Authorization','Bearer '+token).send({});
const pay=(body:any,token=a.token)=>request(app).post('/api/v1/supplier-payments').set('Authorization','Bearer '+token).send(body);
const paymentBody=(id:string,amount:string,balance:string)=>({requestId:randomUUID(),supplierInvoiceId:id,supplierId:a.supplier.id,amount,expectedBalance:balance,currency:'INR',paymentDate:amountDate,paymentMethod:'BANK_TRANSFER',referenceNumber:'Synthetic acceptance',notes:null});
async function ap(owner=a){const response=await request(app).get('/api/v1/dashboard/accounts-payable').set('Authorization','Bearer '+owner.token);expect(response.status).toBe(200);return response.body.data;}
async function record(stage:string,response:any,id?:string){await invariant();const bill=id?await prisma.supplierInvoice.findUniqueOrThrow({where:{id}}):null;const audits=id?await prisma.auditLog.findMany({where:{companyId:a.company.id},select:{event:true,details:true}}):[];const related=audits.filter(r=>(r.details as any)?.invoiceId===id);const row={stage,httpStatus:response?.status,errorCode:response?.body?.error?.code||null,replayed:response?.body?.data?.replayed??false,bill:bill?{id,status:bill.status,subtotal:bill.subtotal.toFixed(2),cgst:bill.cgstTotal.toFixed(2),sgst:bill.sgstTotal.toFixed(2),total:bill.totalAmount.toFixed(2),paid:bill.paidAmount.toFixed(2),balance:bill.balanceAmount.toFixed(2)}:null,paymentCount:id?await prisma.supplierPayment.count({where:{supplierInvoiceId:id}}):0,auditCounts:related.reduce((out:any,r)=>{out[r.event]=(out[r.event]||0)+1;return out;},{}),snapshot:await financial(),inventory:await hashes(invariantTables)};evidence.push(row);return row;}
beforeAll(async()=>{
 const [identity]=await prisma.$queryRaw<{database:string}[]>`SELECT current_database() database`;
 expect(identity.database).toMatch(/^jaazex_erp_test_[a-z0-9_]+$/);
 vi.useFakeTimers({toFake:['Date']});vi.setSystemTime(asOf);
 await SeedService.seedAll();const actor=await createSuperAdminFixture();actorId=(await prisma.user.findUniqueOrThrow({where:{email:actor.email}})).id;
 a=await tenant();b=await tenant();uae=await tenant('UAE');
 const employee=await prisma.role.findUniqueOrThrow({where:{name:'EMPLOYEE'}}),password=createTestPassword();
 const reader=await prisma.user.create({data:{companyId:a.company.id,roleId:employee.id,email:randomUUID()+'@example.test',fullName:'Synthetic restricted operator',passwordHash:await PasswordService.hash(password)}});
 restricted=await login(reader.email,password);
 main=await receiving(a,true);boundary=await receiving(a);vat=await receiving(uae);rounding=await receiving(a,false,'2.0000','9.1250','18.25');
 inventoryBaseline=await hashes(invariantTables);
 const [stock]=await prisma.$queryRaw<{valuation:string}[]>`SELECT sum(quantity*"averageCost")::text valuation FROM inventory_stocks WHERE "companyId"=${a.company.id}`;
 expect(Number(stock.valuation)).toBe(100);expect(await prisma.stockMovement.count({where:{companyId:a.company.id}})).toBe(1);
},60000);
afterAll(async()=>{vi.useRealTimers();if(process.env.JAAZEX_ACCEPTANCE_REPORT_PATH)writeFileSync(process.env.JAAZEX_ACCEPTANCE_REPORT_PATH,JSON.stringify({database:new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1),authentication:'normal fixture login; no manually signed tokens',stages:evidence,inventoryBaseline},null,2)+'\n');});

describe('Supplier finance transactional acceptance, normal login and disposable database only',()=>{
 it('A–I: accepts draft, finalization, partial/full payments, idempotency and rejects unsafe requests atomically',async()=>{
  expect((await ap()).summary.totalOutstanding).toBe('0.00');
  const created=await postDraft(main);expect(created.status).toBe(201);const id=created.body.data.invoice.id;
  expect(created.body.data.invoice).toMatchObject({status:'DRAFT',subtotal:'100.00',cgstTotal:'9.00',sgstTotal:'9.00',totalAmount:'118.00'});
  expect((await ap()).summary.totalOutstanding).toBe('0.00');await record('A draft',created,id);
  const ready=await finalize(id);expect(ready.status).toBe(200);expect((await ap()).summary).toMatchObject({totalOutstanding:'118.00',overdueAmount:'118.00'});
  const finalized=await record('B finalized',ready,id);expect(finalized.bill.balance).toBe('118.00');expect(finalized.auditCounts.SUPPLIER_INVOICE_FINALIZED).toBe(1);
  const options=await request(app).get('/api/v1/supplier-invoices/receiving-options').query({supplierId:a.supplier.id}).set('Authorization','Bearer '+a.token);expect(options.status).toBe(200);
  const competing=await postDraft(main);expect(competing.status).toBe(201);
  const beforeDuplicate=await financial();const duplicate=await finalize(competing.body.data.invoice.id);expect(duplicate.status).toBe(409);expect(duplicate.body.error.code).toBe('SUPPLIER_INVOICE_OVERBILLING');expect(await financial()).toEqual(beforeDuplicate);await record('G duplicate GRN billing rejected',duplicate,id);
  const partial=await pay(paymentBody(id,'40.25','118.00'));expect(partial.status).toBe(201);expect(partial.body.data.payment.paymentDate).toBe(amountDate+'T00:00:00.000Z');
  const partialState=await record('C partial payment',partial,id);expect(partialState.bill).toMatchObject({status:'PARTIALLY_PAID',paid:'40.25',balance:'77.75'});expect(partialState.paymentCount).toBe(1);expect(partialState.auditCounts.SUPPLIER_PAYMENT_RECORDED).toBe(1);
  const partialAP=await ap();expect(partialAP.summary).toMatchObject({totalOutstanding:'77.75',overdueAmount:'77.75'});expect(partialAP.suppliers.data).toHaveLength(1);expect(partialAP.suppliers.data[0].outstanding).toBe('77.75');expect(partialAP.aging.find((r:any)=>r.bucket==='1-30').amount).toBe('77.75');
  const beforeOver=await financial();const over=await pay(paymentBody(id,'77.76','77.75'));expect(over.status).toBe(409);expect(over.body.error.code).toBe('SUPPLIER_OVERPAYMENT');expect(await financial()).toEqual(beforeOver);await record('D overpayment rejected',over,id);
  const finalBody=paymentBody(id,'77.75','77.75');const settled=await pay(finalBody);expect(settled.status).toBe(201);expect(settled.body.data.payment.paymentDate).toBe(amountDate+'T00:00:00.000Z');const settledState=await record('E fully paid',settled,id);expect(settledState.bill).toMatchObject({status:'PAID',paid:'118.00',balance:'0.00'});expect(settledState.paymentCount).toBe(2);expect(settledState.auditCounts.SUPPLIER_PAYMENT_RECORDED).toBe(2);
  const paidAP=await ap();expect(paidAP.summary.totalOutstanding).toBe('0.00');expect(paidAP.aging.every((r:any)=>r.amount==='0.00')).toBe(true);expect(paidAP.suppliers.data).toEqual([]);
  const beforeReplay=await financial();const replay=await pay(finalBody);expect(replay.status).toBe(200);expect(replay.body.data.replayed).toBe(true);expect(replay.body.data.payment.id).toBe(settled.body.data.payment.id);expect(await financial()).toEqual(beforeReplay);await record('F identical payment replay',replay,id);
  const beforeSecurity=await financial();
  const otherRead=await request(app).get('/api/v1/supplier-invoices/'+id).set('Authorization','Bearer '+b.token);expect(otherRead.status).toBe(404);
  const otherPayment=await request(app).get('/api/v1/supplier-payments/'+settled.body.data.payment.id).set('Authorization','Bearer '+b.token);expect(otherPayment.status).toBe(404);
  const otherWrite=await pay(paymentBody(id,'1.00','0.00'),b.token);expect(otherWrite.status).toBe(404);
  const restrictedRead=await request(app).get('/api/v1/supplier-payments').set('Authorization','Bearer '+restricted);expect(restrictedRead.status).toBe(403);
  const restrictedWrite=await pay(paymentBody(id,'1.00','0.00'),restricted);expect(restrictedWrite.status).toBe(403);
  expect((await request(app).get('/api/v1/supplier-payments')).status).toBe(401);
  expect(await financial()).toEqual(beforeSecurity);
  const module=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});await prisma.companyModuleOverride.create({data:{companyId:b.company.id,moduleId:module.id,enabled:false}});
  const disabled=await request(app).get('/api/v1/dashboard/accounts-payable').set('Authorization','Bearer '+b.token);expect(disabled.status).toBe(403);expect(disabled.body.error.code).toBe('MODULE_DISABLED');
  evidence.push({stage:'G security',crossTenantInvoice:otherRead.status,crossTenantPayment:otherPayment.status,crossTenantWrite:otherWrite.status,missingPermissionRead:restrictedRead.status,missingPermissionWrite:restrictedWrite.status,moduleDisabled:disabled.status,financialSnapshotUnchanged:true});
  await invariant();evidence.push({stage:'H/I AP and inventory reconciliation',fullyPaidAP:paidAP.summary,stockQuantity:'1.0000',averageCost:'100.0000',inventoryValuation:'100.00',stockMovements:1,allInventoryPOGRNHashesUnchanged:true});
 },60000);
 it('regresses yesterday/today/tomorrow/seven/eight day aging and both tenant-local midnights',async()=>{
  for(const source of [boundary,vat]){const body=draftBody(source);body.invoiceDate='2026-01-01';const created=await postDraft(source,body);expect(created.status).toBe(201);expect((await finalize(created.body.data.invoice.id,source.owner.token)).status).toBe(200);}
  const cases=[['yesterday','2026-10-14','118.00','0.00',1],['today','2026-10-13','0.00','118.00',0],['tomorrow','2026-10-12','0.00','118.00',-1],['in seven days','2026-10-06','0.00','118.00',-7],['in eight days','2026-10-05','0.00','0.00',-8]] as const;
  for(const [label,date,overdue,dueSoon,days]of cases){const r=await AccountsPayableService.report(a.company.id,accountsPayableQuery.parse({billWindow:'all'}),new Date(date+'T12:00:00Z'));expect(r.summary).toMatchObject({totalOutstanding:'118.00',overdueAmount:overdue,dueSoonAmount:dueSoon});expect(r.bills.data).toHaveLength(1);expect(r.bills.data[0].overdueDays).toBe(days);evidence.push({stage:'date boundary '+label,reportingDate:r.reportingDate,summary:r.summary});}
  for(const [owner,before,after,amount]of [[a,'2026-10-13T18:29:59.999Z','2026-10-13T18:30:00Z','118.00'],[uae,'2026-10-13T19:59:59.999Z','2026-10-13T20:00:00Z','105.00']] as const){const x=await AccountsPayableService.report(owner.company.id,accountsPayableQuery.parse({}),new Date(before)),y=await AccountsPayableService.report(owner.company.id,accountsPayableQuery.parse({}),new Date(after));expect(x.reportingDate).toBe('2026-10-13');expect(x.summary.overdueAmount).toBe('0.00');expect(x.summary.dueSoonAmount).toBe(amount);expect(y.reportingDate).toBe('2026-10-14');expect(y.summary.overdueAmount).toBe(amount);expect(y.summary.dueSoonAmount).toBe('0.00');evidence.push({stage:'local midnight '+owner.company.country,before:x.summary,after:y.summary});}
  await invariant();
 },60000);
 it('regresses four-decimal receiving costs to half-up two-decimal billing and fractional quantities',async()=>{
  const beforeAP=(await ap()).summary;
  for(const [quantity,subtotal,cgst,total]of [['1.0000','9.13','0.82','10.77'],['0.5000','4.57','0.41','5.39']]){const response=await postDraft(rounding,draftBody(rounding,quantity));expect(response.status).toBe(201);const bill=response.body.data.invoice;expect(bill.lines[0].unitPrice).toBe('9.13');expect(bill).toMatchObject({subtotal,cgstTotal:cgst,sgstTotal:cgst,totalAmount:total});evidence.push({stage:'rounding '+quantity,httpStatus:response.status,receivingCost:'9.1250',unitPrice:bill.lines[0].unitPrice,subtotal:bill.subtotal,cgst:bill.cgstTotal,sgst:bill.sgstTotal,total:bill.totalAmount});}
  expect((await ap()).summary).toEqual(beforeAP);await invariant();
 });
});
