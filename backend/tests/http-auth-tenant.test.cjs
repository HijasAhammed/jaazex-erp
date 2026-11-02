'use strict';
// HTTP-level acceptance: ephemeral GitHub Actions PostgreSQL service ONLY.
// No production or preview credentials, no database reset or destructive cleanup.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE,'true');
assert.equal(process.env.NODE_ENV,'test');
assert.equal(process.env.DATABASE_URL,process.env.TEST_DATABASE_URL);
const db = new URL(process.env.TEST_DATABASE_URL);
assert.equal(db.hostname,'127.0.0.1');
assert.equal(db.port,'55432');
assert.equal(db.pathname,'/jaazex_erp_test_ci_acceptance');
assert.equal(db.username,'jaazex_test');
assert.equal(db.searchParams.get('schema'),'public');
const { assertIsolatedTestDatabase } = require('../dist/config/test-database');
assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);

const request = require('supertest');
const { app } = require('../dist/app');
const { prisma } = require('../dist/config/database');
const { PasswordService } = require('../dist/services/password.service');
const { TokenService } = require('../dist/services/token.service');

after(async()=>{await prisma.$disconnect();});

test('signed-in HTTP requests enforce fresh tenant, entitlement and permission boundaries', async()=>{
 const tag=randomUUID().replaceAll('-','');
 const password='OnlyCI-Safe1!'+tag.slice(0,5);
 const hash=await PasswordService.hash(password);
 const role=await prisma.role.create({data:{name:'CI_HTTP_ROLE_'+tag,isSystem:false}});
 const a=await prisma.company.create({data:{
   companyCode:'HTTP-A-'+tag,name:'HTTP Tenant A',country:'INDIA',currency:'INR',state:'Kerala'
 }});
 const b=await prisma.company.create({data:{
   companyCode:'HTTP-B-'+tag,name:'HTTP Tenant B',country:'INDIA',currency:'INR',state:'Karnataka'
 }});
 const userA=await prisma.user.create({data:{
   companyId:a.id,email:'http-a-'+tag+'@ci.invalid',passwordHash:hash,roleId:role.id,fullName:'HTTP A',
 }});
 const userB=await prisma.user.create({data:{
   companyId:b.id,email:'http-b-'+tag+'@ci.invalid',passwordHash:hash,roleId:role.id,fullName:'HTTP B',
 }});
 const customerA=await prisma.customer.create({data:{
   companyId:a.id,customerCode:'HTTP-CA-'+tag,name:'HTTP Customer A',
 }});
 const customerB=await prisma.customer.create({data:{
   companyId:b.id,customerCode:'HTTP-CB-'+tag,name:'HTTP Customer B',
 }});
 const invoiceA=await prisma.salesInvoice.create({data:{
   companyId:a.id,customerId:customerA.id,createdByUserId:userA.id,invoiceNumber:'HTTP-IA-'+tag,dueDate:new Date('2026-12-31'),
 }});
 const invoiceB=await prisma.salesInvoice.create({data:{
   companyId:b.id,customerId:customerB.id,createdByUserId:userB.id,invoiceNumber:'HTTP-IB-'+tag,dueDate:new Date('2026-12-31'),
 }});
 for(const code of ['customers','invoices','expenses','reports','inventory','purchases','accounts']){
   const module=await prisma.module.create({data:{code,name:'CI '+code}});
   await prisma.companyModuleOverride.createMany({data:[
     {companyId:a.id,moduleId:module.id,enabled:true,reason:'CI HTTP fixture'},
     {companyId:b.id,moduleId:module.id,enabled:true,reason:'CI HTTP fixture'},
   ]});
 }
 const grants={};
 for(const name of ['customers.read','invoices.read','invoices.delete']){
   const permission=await prisma.permission.create({data:{name,module:name.split('.')[0]}});
   grants[name]=await prisma.userPermissionGrant.create({data:{
      companyId:a.id,userId:userA.id,permissionId:permission.id,grantedByUserId:userA.id,
      reason:'CI-only HTTP test permission',
   }});
 }

 let response=await request(app).get('/api/v1/auth/me');
 assert.equal(response.status,401);
 response=await request(app).get('/api/v1/invoices');
 assert.equal(response.status,401);

 response=await request(app).post('/api/v1/auth/login').send({email:userA.email,password:'WrongCIpass1!'});
 assert.equal(response.status,401);
 assert.equal(response.body.error?.code,'INVALID_CREDENTIALS');

 const loginA=await request(app).post('/api/v1/auth/login').send({email:userA.email,password});
 const loginB=await request(app).post('/api/v1/auth/login').send({email:userB.email,password});
 assert.equal(loginA.status,200,JSON.stringify(loginA.body));
 assert.equal(loginB.status,200,JSON.stringify(loginB.body));
 const accessA=loginA.body.data?.tokens?.accessToken, refreshA=loginA.body.data?.tokens?.refreshToken;
 const accessB=loginB.body.data?.tokens?.accessToken;
 assert.ok(accessA&&refreshA&&accessB,'Both users must receive real signed sessions');
 const tokenA={Authorization:'Bearer '+accessA};
 const tokenB={Authorization:'Bearer '+accessB};

 const meA=await request(app).get('/api/v1/auth/me').set(tokenA);
 assert.equal(meA.status,200,JSON.stringify(meA.body));
 assert.equal(meA.body.data.company.id,a.id);
 assert.ok(meA.body.data.user.permissions.includes('invoices.read'));
 const meB=await request(app).get('/api/v1/auth/me').set(tokenB);
 assert.equal(meB.status,200);
 assert.equal(meB.body.data.company.id,b.id);
 assert.equal(meB.body.data.user.permissions.includes('invoices.read'),false);

 const invoices=await request(app).get('/api/v1/invoices').set(tokenA);
 assert.equal(invoices.status,200,JSON.stringify(invoices.body));
 assert.deepEqual(invoices.body.data.map(x=>x.id),[invoiceA.id]);
 const customers=await request(app).get('/api/v1/customers').set(tokenA);
 assert.equal(customers.status,200,JSON.stringify(customers.body));
 assert.deepEqual(customers.body.data?.items?.map(x=>x.id) ?? customers.body.data?.map(x=>x.id),[customerA.id]);
 const tenantBInvoice=await request(app).get('/api/v1/invoices/'+invoiceB.id).set(tokenA);
 assert.equal(tenantBInvoice.status,404);
 const tenantBCustomer=await request(app).get('/api/v1/customers/'+customerB.id).set(tokenA);
 assert.equal(tenantBCustomer.status,404);
 const forcedTenant=await request(app).get('/api/v1/invoices').query({companyId:b.id}).set(tokenA);
 assert.equal(forcedTenant.status,403);
 assert.equal(forcedTenant.body.error.code,'TENANT_ISOLATION_VIOLATION');
 const forcedHeader=await request(app).get('/api/v1/customers').set({...tokenA,'x-company-id':b.id});
 assert.equal(forcedHeader.status,403);
 // A matching first selector must not hide another supplied tenant identity.
 const maskedHeader=await request(app).get('/api/v1/invoices')
   .query({companyId:a.id}).set({...tokenA,'x-company-id':b.id});
 assert.equal(maskedHeader.status,403);
 assert.equal(maskedHeader.body.error?.code,'TENANT_ISOLATION_VIOLATION');
 const repeatedTenant=await request(app).get('/api/v1/invoices?companyId='+a.id+'&companyId='+b.id).set(tokenA);
 assert.equal(repeatedTenant.status,403);
 assert.equal(repeatedTenant.body.error?.code,'TENANT_ISOLATION_VIOLATION');
 const matchingSelectors=await request(app).get('/api/v1/invoices')
   .query({companyId:a.id}).set({...tokenA,'x-company-id':a.id});
 assert.equal(matchingSelectors.status,200,JSON.stringify(matchingSelectors.body));
 // A matching query/header must not hide a conflicting POST body tenant selector.
 // Rejected request must preserve the owner's draft invoice unchanged.
 const maskedBody=await request(app).post('/api/v1/invoices/'+invoiceA.id+'/cancel')
   .query({companyId:a.id}).set({...tokenA,'x-company-id':a.id}).send({companyId:b.id});
 assert.equal(maskedBody.status,403,JSON.stringify(maskedBody.body));
 assert.equal(maskedBody.body.error?.code,'TENANT_ISOLATION_VIOLATION');
 assert.equal((await prisma.salesInvoice.findUniqueOrThrow({where:{id:invoiceA.id}})).status,'DRAFT');
 const denyCrossCancel=await request(app).post('/api/v1/invoices/'+invoiceB.id+'/cancel').set(tokenA).send({});
 assert.equal(denyCrossCancel.status,404);
 assert.equal((await prisma.salesInvoice.findUniqueOrThrow({where:{id:invoiceB.id}})).status,'DRAFT');

 const unauthorizedCompanyB=await request(app).get('/api/v1/invoices').set(tokenB);
 assert.equal(unauthorizedCompanyB.status,403);
 assert.equal(unauthorizedCompanyB.body.error.code,'INSUFFICIENT_PERMISSION');
 const forbiddenPlatform=await request(app).get('/api/v1/super-admin/companies').set(tokenA);
 assert.equal(forbiddenPlatform.status,403);
 const noExpenses=await request(app).get('/api/v1/expenses').set(tokenA);
 assert.equal(noExpenses.status,403);
 assert.equal(noExpenses.body.error.code,'INSUFFICIENT_PERMISSION');
 const noReports=await request(app).get('/api/v1/reports/inventory').set(tokenA);
 assert.equal(noReports.status,403);
 assert.equal(noReports.body.error.code,'INSUFFICIENT_PERMISSION');



 // Additional signed-in HTTP acceptance: warehouse bin permissions and supplier payment posting.
 // All records are fictional and live only in the disposable CI database.
 const warehouseA=await prisma.warehouse.create({data:{
   companyId:a.id,warehouseCode:'HTTP-WA-'+tag,name:'HTTP Warehouse A',
 }});
 const warehouseB=await prisma.warehouse.create({data:{
   companyId:b.id,warehouseCode:'HTTP-WB-'+tag,name:'HTTP Warehouse B',
 }});
 await prisma.warehouseLocation.create({data:{
   warehouseId:warehouseB.id,code:'B01',name:'Tenant B Private Bin',
 }});
 const beforeBBins=await prisma.warehouseLocation.count({where:{warehouseId:warehouseB.id}});
 const beforePayments=await prisma.supplierPayment.count();

 // Authentication alone is insufficient to read warehouses or perform stock operations.
 const noWarehouseRead=await request(app).get('/api/v1/warehouses').set(tokenA);
 assert.equal(noWarehouseRead.status,403);
 assert.equal(noWarehouseRead.body.error?.code,'INSUFFICIENT_PERMISSION');
 const noInventoryIssue=await request(app).post('/api/v1/inventory/issue').set(tokenA).send({});
 assert.equal(noInventoryIssue.status,403);
 assert.equal(noInventoryIssue.body.error?.code,'INSUFFICIENT_PERMISSION');

 async function grantCiHttpPermission(name,module) {
   const permission=await prisma.permission.create({data:{name,module}});
   return prisma.userPermissionGrant.create({data:{
     companyId:a.id,userId:userA.id,permissionId:permission.id,grantedByUserId:userA.id,
     reason:'CI-only HTTP authorization boundary',
   }});
 }
 await grantCiHttpPermission('warehouses.read','inventory');
 const listWarehouses=await request(app).get('/api/v1/warehouses').set(tokenA);
 assert.equal(listWarehouses.status,200,JSON.stringify(listWarehouses.body));
 assert.deepEqual(listWarehouses.body.data.map(w=>w.id),[warehouseA.id]);
 const crossWarehouse=await request(app).get('/api/v1/warehouses/'+warehouseB.id).set(tokenA);
 assert.equal(crossWarehouse.status,404);
 const crossBinRead=await request(app).get('/api/v1/warehouses/'+warehouseB.id+'/locations').set(tokenA);
 assert.equal(crossBinRead.status,404);

 // Adding the create permission must not permit writing another tenant's bins.
 await grantCiHttpPermission('warehouses.create','inventory');
 const deniedBinWrite=await request(app).post('/api/v1/warehouses/'+warehouseB.id+'/locations')
   .set(tokenA).send({code:'A-ATTEMPT',name:'Cross-tenant bin'});
 assert.equal(deniedBinWrite.status,404,JSON.stringify(deniedBinWrite.body));
 assert.equal(await prisma.warehouseLocation.count({where:{warehouseId:warehouseB.id}}),beforeBBins);
 const ownBinWrite=await request(app).post('/api/v1/warehouses/'+warehouseA.id+'/locations')
   .set(tokenA).send({code:'A01',name:'Tenant A Own Bin'});
 assert.equal(ownBinWrite.status,201,JSON.stringify(ownBinWrite.body));
 assert.equal(ownBinWrite.body.data.warehouseId,warehouseA.id);
 assert.equal(await prisma.warehouseLocation.count({where:{warehouseId:warehouseA.id}}),1);

 // A session's warehouse permission is not a bypass for a disabled inventory module.
 const inventoryModule=await prisma.module.findUniqueOrThrow({where:{code:'inventory'}});
 await prisma.companyModuleOverride.update({
   where:{companyId_moduleId:{companyId:a.id,moduleId:inventoryModule.id}},data:{enabled:false},
 });
 const disabledInventory=await request(app).get('/api/v1/warehouses').set(tokenA);
 assert.equal(disabledInventory.status,403);
 assert.equal(disabledInventory.body.error?.code,'MODULE_DISABLED');
 await prisma.companyModuleOverride.update({
   where:{companyId_moduleId:{companyId:a.id,moduleId:inventoryModule.id}},data:{enabled:true},
 });

 // Payment recording requires all three distinct permissions, before payload validation.
 async function assertPaymentPostingDenied() {
   const response=await request(app).post('/api/v1/supplier-payments').set(tokenA).send({});
   assert.equal(response.status,403,JSON.stringify(response.body));
   assert.equal(response.body.error?.code,'INSUFFICIENT_PERMISSION');
 }
 await assertPaymentPostingDenied();
 await grantCiHttpPermission('supplier_payments.read','purchases');
 await assertPaymentPostingDenied();
 await grantCiHttpPermission('supplier_payments.create','purchases');
 await assertPaymentPostingDenied(); // Still missing supplier_invoices.read.
 assert.equal(await prisma.supplierPayment.count(),beforePayments);



 // CI-only accounts subscription boundary. A user grant does not bypass a disabled module.
 const noAccountingPermission=await request(app).get('/api/v1/accounting/accounts').set(tokenA);
 assert.equal(noAccountingPermission.status,403);
 assert.equal(noAccountingPermission.body.error?.code,'INSUFFICIENT_PERMISSION');
 await grantCiHttpPermission('accounting.read','accounting');
 const allowedAccounts=await request(app).get('/api/v1/accounting/accounts').set(tokenA);
 assert.equal(allowedAccounts.status,200,JSON.stringify(allowedAccounts.body));
 assert.deepEqual(allowedAccounts.body.data,[]);
 const accountDeniedB=await request(app).get('/api/v1/accounting/accounts').set(tokenB);
 assert.equal(accountDeniedB.status,403);
 assert.equal(accountDeniedB.body.error?.code,'INSUFFICIENT_PERMISSION');

 const accountsModule=await prisma.module.findUniqueOrThrow({where:{code:'accounts'}});
 await prisma.companyModuleOverride.update({
   where:{companyId_moduleId:{companyId:a.id,moduleId:accountsModule.id}},data:{enabled:false},
 });
 const accountDisabled=await request(app).get('/api/v1/accounting/accounts').set(tokenA);
 assert.equal(accountDisabled.status,403);
 assert.equal(accountDisabled.body.error?.code,'MODULE_DISABLED');
 // The accounting entitlement also guards financial posting and finance reports.
 const postingDisabled=await request(app).post('/api/v1/accounting/post/supplier-bills/'+invoiceA.id)
   .set(tokenA).send({});
 assert.equal(postingDisabled.status,403);
 assert.equal(postingDisabled.body.error?.code,'MODULE_DISABLED');
 const reportDisabled=await request(app).get('/api/v1/accounting/reports/trial-balance').set(tokenA);
 assert.equal(reportDisabled.status,403);
 assert.equal(reportDisabled.body.error?.code,'MODULE_DISABLED');
 await prisma.companyModuleOverride.update({
   where:{companyId_moduleId:{companyId:a.id,moduleId:accountsModule.id}},data:{enabled:true},
 });
 const postingNoPermission=await request(app).post('/api/v1/accounting/post/supplier-bills/'+invoiceA.id)
   .set(tokenA).send({});
 assert.equal(postingNoPermission.status,403);
 assert.equal(postingNoPermission.body.error?.code,'INSUFFICIENT_PERMISSION');
 assert.equal(await prisma.journalEntry.count(),0,'Authorization denials cannot post journals');

 // CI-only India unregistered GST fixture (NOT the protected browser fourth fixture).
 // Production-like signed HTTP route tests run on the pinned disposable CI database.
 const noGst=await prisma.companyTaxConfig.create({data:{
   companyId:a.id,taxRegime:'GST',state:'Kerala',gstin:null,isRegistered:false,
   taxRegistrationType:'UNREGISTERED',taxRegistrationStatus:'INACTIVE',
 }});
 assert.equal(noGst.gstin,null);
 const taxCat=await prisma.productCategory.create({data:{
   companyId:a.id,code:'HTTP-TAX-'+tag,name:'Synthetic GST category',
 }});
 const taxUnit=await prisma.unitOfMeasure.create({data:{
   companyId:a.id,code:'PCS-'+tag,name:'Synthetic unit',symbol:'pcs',
 }});
 const taxProduct=await prisma.product.create({data:{
   companyId:a.id,sku:'HTTP-TAX-'+tag,name:'Synthetic 18% standard tax goods',
   categoryId:taxCat.id,unitId:taxUnit.id,currency:'INR',
   productType:'GOODS',taxCategory:'GST_STANDARD',defaultTaxRate:18,
 }});
 const taxInput={customerId:customerA.id,lines:[{productId:taxProduct.id,quantity:2,unitPrice:100}]};
 const unregisteredTax=await request(app).post('/api/v1/tax/calculate').set(tokenA).send(taxInput);
 assert.equal(unregisteredTax.status,200,JSON.stringify(unregisteredTax.body));
 assert.equal(unregisteredTax.body.data.taxRegime,'NONE');
 assert.equal(unregisteredTax.body.data.taxTreatment,'UNREGISTERED');
 assert.equal(unregisteredTax.body.data.sellerGstin,null);
 for(const field of ['totalTax','cgstTotal','sgstTotal','igstTotal','vatTotal']){
   assert.equal(Number(unregisteredTax.body.data[field]),0,field+' must remain untaxed');
 }
 assert.equal(Number(unregisteredTax.body.data.totalAmount),200);

 // Server-authoritative invoice creation must preserve zero tax despite the
 // product's 18% GST metadata; otherwise the API preview would be misleading.
 await grantCiHttpPermission('invoices.create','invoices');
 const noGstInvoice=await request(app).post('/api/v1/invoices').set(tokenA).send({
   ...taxInput,dueDate:'2026-12-31T00:00:00.000Z',
 });
 assert.equal(noGstInvoice.status,201,JSON.stringify(noGstInvoice.body));
 assert.equal(noGstInvoice.body.data.companyId,a.id);
 assert.equal(noGstInvoice.body.data.taxRegime,'NONE');
 assert.equal(noGstInvoice.body.data.taxTreatment,'UNREGISTERED');
 assert.equal(noGstInvoice.body.data.sellerGstin,null);
 assert.equal(Number(noGstInvoice.body.data.totalTax),0);
 assert.equal(Number(noGstInvoice.body.data.totalAmount),200);
 const persistedUnregistered=await prisma.salesInvoice.findUniqueOrThrow({where:{id:noGstInvoice.body.data.id}});
 assert.equal(persistedUnregistered.companyId,a.id);
 assert.equal(persistedUnregistered.status,'DRAFT');
 assert.equal(persistedUnregistered.taxRegime,'NONE');
 assert.equal(persistedUnregistered.sellerGstin,null);
 assert.equal(Number(persistedUnregistered.totalTax),0);
 assert.equal(Number(persistedUnregistered.totalAmount),200);
 assert.equal(await prisma.salesInvoice.count({where:{companyId:b.id}}),1,
   'Unregistered India invoice cannot mutate the UAE/second-tenant baseline');

 // A validly signed claim with the wrong company may never grant access to a user.
 const mismatched=TokenService.generateAuthTokens(userA.id,b.id,role.name);
 const forgedClaim=await request(app).get('/api/v1/auth/me').set('Authorization','Bearer '+mismatched.tokens.accessToken);
 assert.equal(forgedClaim.status,403);
 assert.equal(forgedClaim.body.error.code,'PERMISSION_TENANT_MISMATCH');

 // A module disabled while a session is active must block even a granted permission.
 const invoiceModule=await prisma.module.findUniqueOrThrow({where:{code:'invoices'}});
 await prisma.companyModuleOverride.update({
   where:{companyId_moduleId:{companyId:a.id,moduleId:invoiceModule.id}},data:{enabled:false},
 });
 const moduleDenied=await request(app).get('/api/v1/invoices').set(tokenA);
 assert.equal(moduleDenied.status,403);
 assert.equal(moduleDenied.body.error.code,'MODULE_DISABLED');
 await prisma.companyModuleOverride.update({
   where:{companyId_moduleId:{companyId:a.id,moduleId:invoiceModule.id}},data:{enabled:true},
 });

 // Permissions are hydrated freshly from DB for every request.
 await prisma.userPermissionGrant.delete({where:{id:grants['invoices.read'].id}});
 const permissionDenied=await request(app).get('/api/v1/invoices').set(tokenA);
 assert.equal(permissionDenied.status,403);
 assert.equal(permissionDenied.body.error.code,'INSUFFICIENT_PERMISSION');

 // Status is also read from the database, not solely from the signed JWT.
 await prisma.user.update({where:{id:userA.id},data:{status:'SUSPENDED'}});
 const statusDenied=await request(app).get('/api/v1/auth/me').set(tokenA);
 assert.equal(statusDenied.status,403);
 assert.equal(statusDenied.body.error.code,'ACCOUNT_INACTIVE');
 await prisma.user.update({where:{id:userA.id},data:{status:'ACTIVE'}});

 // Real refresh flow: old refresh token must not be accepted twice.
 const rotated=await request(app).post('/api/v1/auth/refresh').send({refreshToken:refreshA});
 assert.equal(rotated.status,200,JSON.stringify(rotated.body));
 assert.ok(rotated.body.data.tokens.refreshToken!==refreshA);
 const replay=await request(app).post('/api/v1/auth/refresh').send({refreshToken:refreshA});
 assert.equal(replay.status,401);
 assert.ok(['TOKEN_REVOKED','INVALID_REFRESH_TOKEN'].includes(replay.body.error?.code));

 // Cross-tenant composite FK rejects an incorrectly assigned individual grant.
 const crossPermission=await prisma.permission.findUniqueOrThrow({where:{name:'customers.read'}});
 await assert.rejects(prisma.userPermissionGrant.create({data:{
   companyId:b.id,userId:userA.id,permissionId:crossPermission.id,
   grantedByUserId:userB.id,reason:'CI intentional FK violation',
 }}),e=>e.code==='P2003');
});
