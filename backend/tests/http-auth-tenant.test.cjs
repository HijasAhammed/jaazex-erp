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
 for(const code of ['customers','invoices','expenses','reports']){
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
