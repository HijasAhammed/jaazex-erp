'use strict';
// Live Postgres tests ONLY for the ephemeral, localhost-only GitHub Actions service.
// No delete/reset/migration logic belongs in this file.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

function assertCiIsolation() {
  assert.equal(process.env.GITHUB_ACTIONS, 'true', 'GitHub Actions runner required');
  assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE, 'true');
  assert.equal(process.env.NODE_ENV, 'test');
  assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
  const parsed = new URL(process.env.TEST_DATABASE_URL);
  assert.equal(parsed.protocol, 'postgresql:');
  assert.equal(parsed.hostname, '127.0.0.1');
  assert.equal(parsed.port, '55432');
  assert.equal(parsed.pathname, '/jaazex_erp_test_ci_acceptance');
  assert.equal(parsed.username, 'jaazex_test');
  assert.equal(parsed.searchParams.get('schema'), 'public');
  const { assertIsolatedTestDatabase } = require('../dist/config/test-database');
  assert.equal(assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL), process.env.TEST_DATABASE_URL);
}
assertCiIsolation();

const { prisma } = require('../dist/config/database');
const { CustomerService } = require('../dist/services/customer.service');
const { SalesInvoiceService } = require('../dist/services/sales-invoice.service');
const { InventoryService } = require('../dist/services/inventory.service');
const { AuditService } = require('../dist/services/audit.service');

let fixture;

before(async () => {
  // This is a fresh, uniquely scoped CI database. Fail if any fixture data is present.
  assert.equal(await prisma.company.count(), 0, 'Fresh CI database required; refusing an existing database');
  const tag = randomUUID().replaceAll('-', '');
  const role = await prisma.role.create({data:{name:'CI_ONLY_ROLE_'+tag,isSystem:false}});
  const companyA = await prisma.company.create({data:{
    companyCode:'CI-A-'+tag,name:'CI Tenant A',country:'INDIA',currency:'INR',state:'Kerala',
  }});
  const companyB = await prisma.company.create({data:{
    companyCode:'CI-B-'+tag,name:'CI Tenant B',country:'INDIA',currency:'INR',state:'Karnataka',
  }});
  const userA = await prisma.user.create({data:{
    companyId:companyA.id,email:'a-'+tag+'@ci.invalid',passwordHash:'CI_NON_LOGIN_FIXTURE',
    fullName:'CI A',roleId:role.id,
  }});
  const userB = await prisma.user.create({data:{
    companyId:companyB.id,email:'b-'+tag+'@ci.invalid',passwordHash:'CI_NON_LOGIN_FIXTURE',
    fullName:'CI B',roleId:role.id,
  }});
  const customerA = await prisma.customer.create({data:{
    companyId:companyA.id,customerCode:'CA-'+tag,name:'Tenant A Customer',
  }});
  const customerB = await prisma.customer.create({data:{
    companyId:companyB.id,customerCode:'CB-'+tag,name:'Tenant B Customer',
  }});
  const categoryA=await prisma.productCategory.create({data:{companyId:companyA.id,code:'CAT-'+tag,name:'Category A'}});
  const categoryB=await prisma.productCategory.create({data:{companyId:companyB.id,code:'CAT-'+tag,name:'Category B'}});
  const unitA=await prisma.unitOfMeasure.create({data:{companyId:companyA.id,code:'EA-'+tag,name:'Each',symbol:'ea'}});
  const unitB=await prisma.unitOfMeasure.create({data:{companyId:companyB.id,code:'EA-'+tag,name:'Each',symbol:'ea'}});
  const productA=await prisma.product.create({data:{
    companyId:companyA.id,sku:'SKU-A-'+tag,name:'Fixture Product A',categoryId:categoryA.id,unitId:unitA.id,
    isStockTracked:true,
  }});
  const productB=await prisma.product.create({data:{
    companyId:companyB.id,sku:'SKU-B-'+tag,name:'Fixture Product B',categoryId:categoryB.id,unitId:unitB.id,
    isStockTracked:true,
  }});
  const warehouseA=await prisma.warehouse.create({data:{
    companyId:companyA.id,warehouseCode:'WA-'+tag,name:'Warehouse A',
  }});
  const warehouseB=await prisma.warehouse.create({data:{
    companyId:companyB.id,warehouseCode:'WB-'+tag,name:'Warehouse B',
  }});
  const stockA=await prisma.inventoryStock.create({data:{
    companyId:companyA.id,productId:productA.id,warehouseId:warehouseA.id,
    locationId:null,quantity:'10.0000',averageCost:'12.0000',
  }});
  const stockB=await prisma.inventoryStock.create({data:{
    companyId:companyB.id,productId:productB.id,warehouseId:warehouseB.id,
    locationId:null,quantity:'25.0000',averageCost:'6.0000',
  }});
  const invoiceA=await prisma.salesInvoice.create({data:{
    companyId:companyA.id,customerId:customerA.id,createdByUserId:userA.id,
    invoiceNumber:'INV-A-'+tag,dueDate:new Date('2026-12-31'),
  }});
  const invoiceB=await prisma.salesInvoice.create({data:{
    companyId:companyB.id,customerId:customerB.id,createdByUserId:userB.id,
    invoiceNumber:'INV-B-'+tag,dueDate:new Date('2026-12-31'),
  }});
  fixture={companyA,companyB,userA,userB,customerA,customerB,productA,productB,warehouseA,warehouseB,stockA,stockB,invoiceA,invoiceB};
});

after(async () => {
  // The GitHub Actions PostgreSQL service is destroyed with the runner.
  // No DROP DATABASE, truncate, reset, or cross-environment cleanup.
  await prisma.$disconnect();
});

test('customer reads and mutations never expose another tenant', async () => {
  const f=fixture;
  const a=await CustomerService.listCustomers({companyId:f.companyA.id});
  const b=await CustomerService.listCustomers({companyId:f.companyB.id});
  assert.equal(a.meta.total,1);
  assert.equal(b.meta.total,1);
  assert.deepEqual(a.items.map(x=>x.id),[f.customerA.id]);
  assert.deepEqual(b.items.map(x=>x.id),[f.customerB.id]);
  await assert.rejects(CustomerService.getCustomerById(f.companyA.id,f.customerB.id),
    e=>e.code==='CUSTOMER_NOT_FOUND');
  await assert.rejects(CustomerService.updateCustomer({
    companyId:f.companyA.id,id:f.customerB.id,actorUserId:f.userA.id,data:{name:'Should Not Change'},
  }),e=>e.code==='CUSTOMER_NOT_FOUND');
  const stillB=await prisma.customer.findUniqueOrThrow({where:{id:f.customerB.id}});
  assert.equal(stillB.name,'Tenant B Customer');
});

test('invoice list and detail read are tenant-scoped, and cross-tenant cancel fails', async () => {
  const f=fixture;
  const a=await SalesInvoiceService.listSalesInvoices(f.companyA.id);
  const b=await SalesInvoiceService.listSalesInvoices(f.companyB.id);
  assert.equal(a.meta.totalCount,1);
  assert.equal(b.meta.totalCount,1);
  assert.equal(a.data[0].id,f.invoiceA.id);
  assert.equal(b.data[0].id,f.invoiceB.id);
  await assert.rejects(SalesInvoiceService.getSalesInvoiceById(f.companyA.id,f.invoiceB.id),
    e=>e.code==='INVOICE_NOT_FOUND');
  await assert.rejects(SalesInvoiceService.cancelInvoice(f.companyA.id,f.userA.id,f.invoiceB.id),
    e=>e.code==='INVOICE_NOT_FOUND');
  const stillB=await prisma.salesInvoice.findUniqueOrThrow({where:{id:f.invoiceB.id}});
  assert.equal(stillB.status,'DRAFT');
});

test('real PostgreSQL FK audit failure rolls back stock and movement writes', async () => {
  const f=fixture, priorStock=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  const beforeMovement=await prisma.stockMovement.count({where:{companyId:f.companyA.id}});
  const beforeAudit=await prisma.auditLog.count({where:{companyId:f.companyA.id}});
  await assert.rejects(prisma.$transaction(async tx=>{
    await tx.inventoryStock.update({where:{id:f.stockA.id},data:{quantity:'9.0000'}});
    await tx.stockMovement.create({data:{
      companyId:f.companyA.id,productId:f.productA.id,warehouseId:f.warehouseA.id,
      movementType:'ISSUE',quantity:'1.0000',unitCost:'12.0000',balanceBefore:'10.0000',
      balanceAfter:'9.0000',performedByUserId:f.userA.id,
    }});
    // A nonexistent user must fail the actual audit_logs FK write.
    await AuditService.log({companyId:f.companyA.id,userId:randomUUID(),
      event:'STOCK_ISSUE_CREATED',details:{testOnly:true}},tx);
  }));
  const stock=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  assert.equal(stock.quantity.toString(),priorStock.quantity.toString());
  assert.equal(await prisma.stockMovement.count({where:{companyId:f.companyA.id}}),beforeMovement);
  assert.equal(await prisma.auditLog.count({where:{companyId:f.companyA.id}}),beforeAudit);
});

test('stock issue service rolls back when transactional audit logging fails', async () => {
  const f=fixture;
  const old=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  const movementCount=await prisma.stockMovement.count({where:{companyId:f.companyA.id}});
  const auditCount=await prisma.auditLog.count({where:{companyId:f.companyA.id}});
  const original=AuditService.log;
  let auditCalled=false;
  try {
    AuditService.log=async (_params,tx)=>{
      assert.ok(tx,'stock audit must use its transaction');
      auditCalled=true;
      throw new Error('CI_SYNTHETIC_AUDIT_OUTAGE');
    };
    await assert.rejects(InventoryService.createStockIssue(f.companyA.id,f.userA.id,{
      productId:f.productA.id,warehouseId:f.warehouseA.id,quantity:2,reason:'CI rollback test',
    }),/CI_SYNTHETIC_AUDIT_OUTAGE/);
  } finally {
    AuditService.log=original;
  }
  assert.equal(auditCalled,true);
  const stock=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  assert.equal(stock.quantity.toString(),old.quantity.toString());
  assert.equal(await prisma.stockMovement.count({where:{companyId:f.companyA.id}}),movementCount);
  assert.equal(await prisma.auditLog.count({where:{companyId:f.companyA.id}}),auditCount);
});

test('successful stock issue persists the balance, movement and audit together', async () => {
  const f=fixture;
  const result=await InventoryService.createStockIssue(f.companyA.id,f.userA.id,{
    productId:f.productA.id,warehouseId:f.warehouseA.id,quantity:2,reason:'CI success test',
  });
  assert.equal(result.stock.quantity.toString(),'8');
  const stock=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  assert.equal(stock.quantity.toString(),'8');
  const movement=await prisma.stockMovement.findFirstOrThrow({where:{
    companyId:f.companyA.id,productId:f.productA.id,movementType:'ISSUE',
  }});
  assert.equal(movement.quantity.toString(),'2');
  assert.equal(movement.balanceAfter.toString(),'8');
  const audit=await prisma.auditLog.findFirst({where:{
    companyId:f.companyA.id,event:'STOCK_ISSUE_CREATED',
  }});
  assert.ok(audit);
});

test('stock service cannot issue another tenant product or warehouse', async () => {
  const f=fixture;
  const before=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockB.id}});
  await assert.rejects(InventoryService.createStockIssue(f.companyA.id,f.userA.id,{
    productId:f.productB.id,warehouseId:f.warehouseB.id,quantity:1,
  }),e=>e.code==='PRODUCT_NOT_FOUND');
  await assert.rejects(InventoryService.createStockIssue(f.companyA.id,f.userA.id,{
    productId:f.productA.id,warehouseId:f.warehouseB.id,quantity:1,
  }),e=>e.code==='WAREHOUSE_NOT_FOUND');
  const after=await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockB.id}});
  assert.equal(after.quantity.toString(),before.quantity.toString());
  assert.equal(await prisma.stockMovement.count({where:{companyId:f.companyB.id}}),0);
});

test('concurrent stock issues cannot oversell or duplicate movements and audits', async () => {
  const f = fixture;
  // Tenant B starts with 25 units. Two independent requests each want 15:
  // precisely one may succeed, with an auditable 10-unit remainder.
  const initialB = await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockB.id}});
  assert.equal(initialB.quantity.toString(), '25');
  const initialA = await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  const beforeMovements = await prisma.stockMovement.count({where:{companyId:f.companyB.id}});
  const beforeAudits = await prisma.auditLog.count({where:{
    companyId:f.companyB.id,event:'STOCK_ISSUE_CREATED',
  }});
  const results = await Promise.allSettled([
    InventoryService.createStockIssue(f.companyB.id,f.userB.id,{
      productId:f.productB.id,warehouseId:f.warehouseB.id,quantity:15,reason:'CI concurrent first',
    }),
    InventoryService.createStockIssue(f.companyB.id,f.userB.id,{
      productId:f.productB.id,warehouseId:f.warehouseB.id,quantity:15,reason:'CI concurrent second',
    }),
  ]);
  const successes = results.filter(result => result.status === 'fulfilled');
  const failures = results.filter(result => result.status === 'rejected');
  assert.equal(successes.length,1,JSON.stringify(results.map(r=>r.status)));
  assert.equal(failures.length,1);
  assert.equal(failures[0].reason?.code,'INSUFFICIENT_STOCK');

  const endingB = await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockB.id}});
  assert.equal(endingB.quantity.toString(),'10');
  const issues = await prisma.stockMovement.findMany({where:{
    companyId:f.companyB.id,productId:f.productB.id,movementType:'ISSUE',
  }});
  assert.equal(issues.length,1);
  assert.equal(issues[0].quantity.toString(),'15');
  assert.equal(issues[0].balanceBefore.toString(),'25');
  assert.equal(issues[0].balanceAfter.toString(),'10');
  assert.equal(await prisma.stockMovement.count({where:{companyId:f.companyB.id}}),beforeMovements+1);
  assert.equal(await prisma.auditLog.count({where:{
    companyId:f.companyB.id,event:'STOCK_ISSUE_CREATED',
  }}),beforeAudits+1);

  // A concurrent operation for B must never modify A's inventory.
  const endingA = await prisma.inventoryStock.findUniqueOrThrow({where:{id:f.stockA.id}});
  assert.equal(endingA.quantity.toString(),initialA.quantity.toString());
});
