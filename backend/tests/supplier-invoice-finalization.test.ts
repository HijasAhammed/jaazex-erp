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
    // Synthetic, structure-only identifiers confined to disposable fixtures; not genuine registrations.
    gstin: country === 'INDIA' ? '32ABCDE1234F1Z5' : null, trn: country === 'UAE' ? '100123456789003' : null,
    taxRegistrationType: 'REGULAR', isRegistered: true } });
  const supplier = await prisma.supplier.create({ data: { companyId: company.id, supplierCode: 'SUP-001', name: 'Disposable supplier', country, currency,
    state: 'Kerala', taxRegistrationType: 'REGULAR', taxRegistrationNumber: country === 'INDIA' ? '32ABCDE1234F1Z5' : '100123456789003' } });
  const category = await prisma.productCategory.create({ data: { companyId: company.id, code: 'BILL', name: 'Disposable goods' } });
  const unit = await prisma.unitOfMeasure.create({ data: { companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs' } });
  await UserPermissionGrantService.provision({companyId:company.id,userId:user.id,permissions:['supplier_invoices.read','supplier_invoices.create','supplier_invoices.finalize'],reason:'Explicit disposable supplier finalization fixture'},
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

const finalize = (id: string, token = a.token, body = {}) => request(app).post(`/api/v1/supplier-invoices/${id}/finalize`).set('Authorization', `Bearer ${token}`).send(body);
async function draft(owner = a, quantity = '1', cost = '100.0000') {
  const source = await receiving(owner, cost); const body = payload(source); body.lines[0].quantity = quantity;
  const response = await post(body, owner.token); expect(response.status).toBe(201);
  return { source, invoice: response.body.data.invoice };
}
const auditCount = (id: string) => prisma.auditLog.count({ where: { event: 'SUPPLIER_INVOICE_FINALIZED', details: { path: ['invoiceId'], equals: id } } });
describe('Supplier invoice finalization in disposable PostgreSQL', () => {
  it('recalculates intrastate GST and recognizes exactly one payable, without inventory or payment writes', async () => {
    const { source, invoice } = await draft();
    const warehouse = await prisma.warehouse.create({ data: { companyId: a.company.id, warehouseCode: randomUUID(), name: 'Disposable unchanged stock' } });
    await prisma.inventoryStock.create({ data: { companyId: a.company.id, warehouseId: warehouse.id, productId: source.product.id, quantity: '20', reservedQuantity: '3', averageCost: '7.1234' } });
    const stocks = await prisma.inventoryStock.findMany({ where: { companyId: a.company.id } });
    const movements = await prisma.stockMovement.count(); const payments = await prisma.supplierPayment.count();
    const grn = await prisma.goodsReceipt.findUnique({where:{id:source.grn.id},include:{lines:true}});
    const po = await prisma.purchaseOrder.findUnique({where:{id:source.po.id}});
    await prisma.supplierInvoice.update({ where: { id: invoice.id }, data: { totalAmount: '1', totalTax: '0', balanceAmount: '1' } });
    const response = await finalize(invoice.id); expect(response.status).toBe(200);
    expect(response.body.data.replayed).toBe(false);
    expect(response.body.data.invoice).toMatchObject({ status: 'FINALIZED', subtotal: '100.00', taxableAmount: '100.00', cgstTotal: '9.00', sgstTotal: '9.00', igstTotal: '0.00', totalTax: '18.00', totalAmount: '118.00', paidAmount: '0.00', balanceAmount: '118.00' });
    expect(response.body.data.invoice.finalizedAt).toBeTruthy(); expect(await auditCount(invoice.id)).toBe(1);
    expect(await prisma.inventoryStock.findMany({where:{companyId:a.company.id}})).toEqual(stocks);
    expect(await prisma.stockMovement.count()).toBe(movements); expect(await prisma.supplierPayment.count()).toBe(payments);
    expect(await prisma.goodsReceipt.findUnique({where:{id:source.grn.id},include:{lines:true}})).toEqual(grn);
    expect(await prisma.purchaseOrder.findUnique({where:{id:source.po.id}})).toEqual(po);
  });
  it('calculates interstate IGST from registered state prefixes', async () => {
    const owner = await tenant(); const { invoice } = await draft(owner);
    // Synthetic structure-only fixture, not a genuine GST registration.
    await prisma.supplier.update({ where: { id: owner.supplier.id }, data: { taxRegistrationNumber: '27ABCDE1234F1Z5' } });
    const result = await finalize(invoice.id, owner.token); expect(result.status).toBe(200);
    expect(result.body.data.invoice).toMatchObject({ taxTreatment: 'INTER_STATE', igstTotal: '18.00', cgstTotal: '0.00', sgstTotal: '0.00', balanceAmount: '118.00' });
  });
  it('uses normalized validated registrations for GST prefixes without changing configured records', async () => {
    const owner=await tenant();const {invoice}=await draft(owner);
    await prisma.supplier.update({where:{id:owner.supplier.id},data:{taxRegistrationNumber:'  32abcde1234f1z5  '}});
    await prisma.companyTaxConfig.update({where:{companyId:owner.company.id},data:{gstin:'32ABCDE1234F1Z5 '}});
    const result=await finalize(invoice.id,owner.token);expect(result.status).toBe(200);
    expect(result.body.data.invoice).toMatchObject({taxTreatment:'INTRA_STATE',cgstTotal:'9.00',sgstTotal:'9.00',supplierGstin:'32ABCDE1234F1Z5',companyGstin:'32ABCDE1234F1Z5'});
    expect((await prisma.supplier.findUniqueOrThrow({where:{id:owner.supplier.id}})).taxRegistrationNumber).toBe('  32abcde1234f1z5  ');
  });
  it('calculates domestic UAE VAT in AED', async () => {
    const { invoice } = await draft(uae); const result = await finalize(invoice.id, uae.token);
    expect(result.status).toBe(200); expect(result.body.data.invoice).toMatchObject({currency:'AED',vatTotal:'5.00',totalAmount:'105.00',balanceAmount:'105.00'});
  });
  it.each(['GST_ZERO_RATED', 'GST_EXEMPT'])('supports validated domestic %s goods', async category => {
    const { source, invoice } = await draft(); await prisma.product.update({where:{id:source.product.id},data:{taxCategory:category,defaultTaxRate:'0'}});
    const result=await finalize(invoice.id);expect(result.status).toBe(200);expect(result.body.data.invoice.totalTax).toBe('0.00');expect(result.body.data.invoice.lines[0].taxCategory).toBe(category);
  });
  it.each(['VAT_ZERO_RATED', 'VAT_EXEMPT'])('supports validated domestic %s goods', async category => {
    const { source, invoice } = await draft(uae); await prisma.product.update({where:{id:source.product.id},data:{taxCategory:category,defaultTaxRate:'0'}});
    const result=await finalize(invoice.id,uae.token);expect(result.status).toBe(200);expect(result.body.data.invoice.totalTax).toBe('0.00');
  });
  it('preserves fractional quantities, discounts, four-decimal receiving cost and half-up money rounding', async () => {
    const source=await receiving(a,'9.1250');const body:any=payload(source);body.lines[0].quantity='0.5000';body.lines[0].discountAmount='0.01';
    const created=await post(body);expect(created.status).toBe(201);const result=await finalize(created.body.data.invoice.id);
    expect(result.status).toBe(200);expect(result.body.data.invoice).toMatchObject({subtotal:'4.57',discountAmount:'0.01',taxableAmount:'4.56',totalTax:'0.82',totalAmount:'5.38'});
    expect(result.body.data.invoice.lines[0]).toMatchObject({quantity:'0.5000',receivingUnitCost:'9.1250',unitPrice:'9.13'});
  });
  it('rejects invalid registrations and unsupported tax/category configurations without finalizing', async () => {
    const owner=await tenant();const {source,invoice}=await draft(owner);
    await prisma.supplier.update({where:{id:owner.supplier.id},data:{taxRegistrationNumber:'INVALID'}});
    expect((await finalize(invoice.id,owner.token)).body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
    await prisma.supplier.update({where:{id:owner.supplier.id},data:{taxRegistrationNumber:'32ABCDE1234F1Z5'}});
    await prisma.companyTaxConfig.update({where:{companyId:owner.company.id},data:{taxRegistrationType:'COMPOSITION'}});
    expect((await finalize(invoice.id,owner.token)).body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
    await prisma.companyTaxConfig.update({where:{companyId:owner.company.id},data:{taxRegistrationType:'REGULAR'}});
    await prisma.product.update({where:{id:source.product.id},data:{defaultTaxRate:'17'}});
    expect((await finalize(invoice.id,owner.token)).body.error.code).toBe('UNSUPPORTED_PURCHASE_TAX');
    expect((await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id}})).status).toBe('DRAFT');expect(await auditCount(invoice.id)).toBe(0);
  });
  it('rejects cross-tenant access without leaking existence', async () => {
    const {invoice}=await draft();expect((await finalize(invoice.id,b.token)).status).toBe(404);
    expect((await finalize(randomUUID())).status).toBe(404);
  });
  it('rejects mismatched suppliers, incomplete GRNs and cancelled POs', async () => {
    const {source,invoice}=await draft();const another=await prisma.supplier.create({data:{...a.supplier,id:randomUUID(),supplierCode:randomUUID()}});
    await prisma.supplierInvoice.update({where:{id:invoice.id},data:{supplierId:another.id}});
    expect((await finalize(invoice.id)).body.error.code).toBe('INVALID_RECEIVING_RELATIONSHIP');
    await prisma.supplierInvoice.update({where:{id:invoice.id},data:{supplierId:a.supplier.id}});
    await prisma.goodsReceipt.update({where:{id:source.grn.id},data:{status:'CANCELLED'}});
    expect((await finalize(invoice.id)).body.error.code).toBe('INVALID_RECEIVING_RELATIONSHIP');
    await prisma.goodsReceipt.update({where:{id:source.grn.id},data:{status:'COMPLETED'}});
    await prisma.purchaseOrder.update({where:{id:source.po.id},data:{status:'CANCELLED'}});
    expect((await finalize(invoice.id)).body.error.code).toBe('INVALID_RECEIVING_RELATIONSHIP');
  });
  it('rejects invalid or missing line allocations, zero quantities and financial overrides', async () => {
    const {source,invoice}=await draft();expect((await finalize(invoice.id,a.token,{totalAmount:'1'})).status).toBe(400);
    await prisma.supplierInvoiceLine.update({where:{id:invoice.lines[0].id},data:{quantity:'0'}});
    expect((await finalize(invoice.id)).body.error.code).toBe('INVALID_SUPPLIER_INVOICE_DRAFT');
    await prisma.supplierInvoiceLine.update({where:{id:invoice.lines[0].id},data:{quantity:'1',goodsReceiptLineId:null,receivingUnitCost:null}});
    expect((await finalize(invoice.id)).body.error.code).toBe('INVALID_SUPPLIER_INVOICE_DRAFT');
    await prisma.supplierInvoiceLine.update({where:{id:invoice.lines[0].id},data:{goodsReceiptLineId:source.grn.lines[0].id,receivingUnitCost:'100.0000'}});
    await expect(prisma.supplierInvoiceLine.create({data:{...await prisma.supplierInvoiceLine.findUniqueOrThrow({where:{id:invoice.lines[0].id}}),id:randomUUID()}})).rejects.toMatchObject({code:'P2002'});
  });
  it('rejects overbilling and allows partial drafts followed by exact completion', async () => {
    const source=await receiving();const body=payload(source);body.lines[0].quantity='1.5000';const first=await post(body);const second=await post({...body,requestId:randomUUID(),supplierInvoiceNumber:randomUUID()});
    expect(first.status).toBe(201);expect(second.status).toBe(201);expect((await finalize(first.body.data.invoice.id)).status).toBe(200);
    expect((await finalize(second.body.data.invoice.id)).body.error.code).toBe('SUPPLIER_INVOICE_OVERBILLING');
    const remaining=payload(source);remaining.lines[0].quantity='0.5000';const third=await post(remaining);expect(third.status).toBe(201);expect((await finalize(third.body.data.invoice.id)).status).toBe(200);
  });
  it('serializes competing invoices on one GRN so exactly one full receipt is billed', async () => {
    const source=await receiving();const body=payload(source);body.lines[0].quantity='2';const x=await post(body),y=await post({...body,requestId:randomUUID(),supplierInvoiceNumber:randomUUID()});
    const results=await Promise.all([finalize(x.body.data.invoice.id),finalize(y.body.data.invoice.id)]);expect(results.map(r=>r.status).sort()).toEqual([200,409]);
    expect(await prisma.supplierInvoice.count({where:{goodsReceiptId:source.grn.id,status:'FINALIZED'}})).toBe(1);
  });
  it('allows concurrent partial invoices that exactly consume a receipt', async () => {
    const source=await receiving();const x=await post(payload(source)),y=await post(payload(source));
    const results=await Promise.all([finalize(x.body.data.invoice.id),finalize(y.body.data.invoice.id)]);expect(results.map(r=>r.status)).toEqual([200,200]);
  });
  it('replays concurrent and later retries without rewriting finalized values or auditing twice', async () => {
    const {invoice}=await draft();const results=await Promise.all([finalize(invoice.id),finalize(invoice.id)]);
    expect(results.map(r=>r.status)).toEqual([200,200]);expect(results.map(r=>r.body.data.replayed).sort()).toEqual([false,true]);
    const persisted=await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id},include:{lines:true}});
    const retry=await finalize(invoice.id);expect(retry.body.data.replayed).toBe(true);
    expect(await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id},include:{lines:true}})).toEqual(persisted);expect(await auditCount(invoice.id)).toBe(1);
  });
  it('rejects cancelled and paid drafts', async () => {
    const {invoice}=await draft();await prisma.supplierInvoice.update({where:{id:invoice.id},data:{status:'CANCELLED'}});expect((await finalize(invoice.id)).status).toBe(409);
    await prisma.supplierInvoice.update({where:{id:invoice.id},data:{status:'DRAFT',paidAmount:'1'}});expect((await finalize(invoice.id)).status).toBe(409);
  });
  it('requires explicit finalization permission, authentication and the purchasing module', async () => {
    const {invoice}=await draft();expect((await request(app).post(`/api/v1/supplier-invoices/${invoice.id}/finalize`).send({})).status).toBe(401);
    expect((await finalize(invoice.id,reader)).status).toBe(403);expect((await finalize(invoice.id,customerOnly)).status).toBe(403);
    const readMissing=await roleToken(['supplier_invoices.finalize']);expect((await finalize(invoice.id,readMissing)).status).toBe(403);
    const owner=await tenant();const other=await draft(owner);const mod=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});
    await prisma.companyModuleOverride.create({data:{companyId:owner.company.id,moduleId:mod.id,enabled:false,reason:'Disposable denial fixture'}});
    expect((await finalize(other.invoice.id,owner.token)).body.error.code).toBe('MODULE_DISABLED');
    const adminRole=await prisma.role.findUniqueOrThrow({where:{name:'COMPANY_ADMIN'},include:{rolePermissions:{include:{permission:true}}}});
    expect(adminRole.rolePermissions.some(r=>r.permission.name==='supplier_invoices.finalize')).toBe(false);
  });
  it.each(['PARTIALLY_PAID', 'PAID'])('counts previously %s allocations when checking remaining quantities', async status => {
    const source=await receiving();const body=payload(source);body.lines[0].quantity='2';const first=await post(body),second=await post({...body,requestId:randomUUID(),supplierInvoiceNumber:randomUUID()});
    expect((await finalize(first.body.data.invoice.id)).status).toBe(200);
    // Simulated later accounting state in this disposable fixture only; no payment API exists.
    await prisma.supplierInvoice.update({where:{id:first.body.data.invoice.id},data:{status}});
    expect((await finalize(second.body.data.invoice.id)).body.error.code).toBe('SUPPLIER_INVOICE_OVERBILLING');
  });
  it('revalidates currency and ownership of received products at finalization', async () => {
    const {source,invoice}=await draft();await prisma.supplierInvoice.update({where:{id:invoice.id},data:{currency:'AED'}});
    expect((await finalize(invoice.id)).body.error.code).toBe('CURRENCY_MISMATCH');
    await prisma.supplierInvoice.update({where:{id:invoice.id},data:{currency:'INR'}});
    const foreign=await receiving(b);await prisma.goodsReceiptLine.update({where:{id:source.grn.lines[0].id},data:{productId:foreign.product.id}});
    expect((await finalize(invoice.id)).body.error.code).toBe('INVALID_SUPPLIER_INVOICE_LINE');
    expect(await auditCount(invoice.id)).toBe(0);
  });
  it('keeps each persisted line paired with its allocation when recalculating multiple lines', async () => {
    const source=await receiving();const other=await receiving();
    const poLine=await prisma.purchaseOrderLine.create({data:{purchaseOrderId:source.po.id,productId:other.product.id,quantity:'1',unitPrice:'25',lineTotal:'25'}});
    const received=await prisma.goodsReceiptLine.create({data:{goodsReceiptId:source.grn.id,purchaseOrderLineId:poLine.id,productId:other.product.id,orderedQuantity:'1',receivedQuantity:'1',unitCost:'25',lineTotal:'25'}});
    const body=payload(source);body.lines.push({goodsReceiptLineId:received.id,productId:other.product.id,quantity:'1'});
    const created=await post(body);expect(created.status).toBe(201);const result=await finalize(created.body.data.invoice.id);expect(result.status).toBe(200);
    expect(result.body.data.invoice.lines.find((l:any)=>l.goodsReceiptLineId===received.id)).toMatchObject({productId:other.product.id,unitPrice:'25.00',lineTotal:'29.50'});
    expect(result.body.data.invoice.lines.find((l:any)=>l.goodsReceiptLineId===source.grn.lines[0].id)).toMatchObject({productId:source.product.id,unitPrice:'9.12',lineTotal:'10.76'});
    expect(result.body.data.invoice.totalAmount).toBe('40.26');
  });
  it('does not silently seed finalization permission into any standard global role', async () => {
    const roles=await prisma.role.findMany({where:{name:{in:['COMPANY_ADMIN','SUPER_ADMIN','MANAGER','EMPLOYEE']}},include:{rolePermissions:{include:{permission:true}}}});
    expect(roles).toHaveLength(4);for(const role of roles)expect(role.rolePermissions.some(p=>p.permission.name==='supplier_invoices.finalize')).toBe(false);
  });
  it('rolls back invoice and line recalculation when mandatory audit fails, then allows retry', async () => {
    const {invoice}=await draft();await prisma.supplierInvoice.update({where:{id:invoice.id},data:{totalAmount:'1',balanceAmount:'1'}});
    const before=await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id},include:{lines:true}});
    await prisma.product.update({where:{id:invoice.lines[0].productId},data:{taxCategory:'GST_REDUCED_5',defaultTaxRate:'5'}});
    const constraint=`finalize_audit_${randomUUID().replace(/-/g,'_')}`;
    // Real PostgreSQL failure in a disposable database, after financial updates.
    await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" ADD CONSTRAINT "${constraint}" CHECK ("event" <> 'SUPPLIER_INVOICE_FINALIZED' OR "details"->>'invoiceId' <> '${invoice.id}') NOT VALID`);
    try { expect((await finalize(invoice.id)).status).toBe(500); }
    finally { await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" DROP CONSTRAINT "${constraint}"`); }
    expect(await prisma.supplierInvoice.findUniqueOrThrow({where:{id:invoice.id},include:{lines:true}})).toEqual(before);expect(await auditCount(invoice.id)).toBe(0);
    expect((await finalize(invoice.id)).status).toBe(200);
  });
});
