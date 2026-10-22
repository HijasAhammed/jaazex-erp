import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, it, beforeAll, expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/database';
import { createApp } from '../src/app';
import { SeedService } from '../src/services/seed.service';
import { TokenService } from '../src/services/token.service';
import { PasswordService } from '../src/services/password.service';
import { UserPermissionGrantService, grantableUserPermissions } from '../src/services/user-permission-grant.service';
import { effectivePermissionInclude, resolveEffectivePermissions } from '../src/services/effective-permissions.service';
import { AuthService } from '../src/services/auth.service';
import { createTestPassword, createSuperAdminFixture } from './helpers/fixtures';

const app=createApp(); const names=['supplier_invoices.read','supplier_invoices.create'] as const;
let actor: any,a: any,b: any,third: any;
async function tenant() {
  const key=randomUUID();const password=createTestPassword();
  const company=await prisma.company.create({data:{companyCode:`GRANT-${key}`,name:'Disposable grants company',country:'INDIA',currency:'INR'}});
  const role=await prisma.role.findUniqueOrThrow({where:{name:'COMPANY_ADMIN'}});
  const user=await prisma.user.create({data:{companyId:company.id,roleId:role.id,email:`${key}@example.test`,fullName:'Disposable tenant administrator',status:'ACTIVE',passwordHash:await PasswordService.hash(password)}});
  const plan=await prisma.plan.findUniqueOrThrow({where:{code:'ENTERPRISE'}});
  await prisma.companySubscription.create({data:{companyId:company.id,planId:plan.id,status:'ACTIVE'}});
  return {company,user,password,token:TokenService.generateAuthTokens(user.id,company.id,role.name).tokens.accessToken};
}
const input=(owner:any,permissions:readonly (typeof grantableUserPermissions[number])[]=names)=>({companyId:owner.company.id,userId:owner.user.id,permissions:[...permissions],reason:'Explicit isolated regression test authorization'});
const provision=(owner:any,permissions:readonly (typeof grantableUserPermissions[number])[]=names)=>UserPermissionGrantService.provision(input(owner,permissions),{authorized:true,actorUserId:actor.id});
const profile=(owner:any,path='/api/v1/auth/me')=>request(app).get(path).set('Authorization',`Bearer ${owner.token}`);
beforeAll(async()=>{
  await SeedService.seedAll();const fixture=await createSuperAdminFixture();actor=await prisma.user.findUniqueOrThrow({where:{email:fixture.email}});
  a=await tenant();b=await tenant();third=await tenant();
});
describe('Tenant-bound grants (new disposable PostgreSQL only)',()=>{
  it('preserves COMPANY_ADMIN identity and all global role mappings',async()=>{
    const before=await prisma.rolePermission.findMany({orderBy:{id:'asc'}});
    expect((await profile(a)).body.data.user.permissions).not.toContain(names[0]);
    const result=await provision(a);expect(result.created).toEqual([...names].sort());
    expect(await prisma.rolePermission.findMany({orderBy:{id:'asc'}})).toEqual(before);
    expect((await prisma.user.findUniqueOrThrow({where:{id:a.user.id}})).roleId).toBe(a.user.roleId);
    const allowed=await request(app).get('/api/v1/tenant/admin-only').set('Authorization',`Bearer ${a.token}`);expect(allowed.status).toBe(200);
  });
  it('applies grants only to the intended user across three tenants',async()=>{
    for(const owner of [a,b,third]){
      const response=await profile(owner);expect(response.status).toBe(200);
      for(const name of names)expect(response.body.data.user.permissions.includes(name)).toBe(owner===a);
    }
    const colleague=await prisma.user.create({data:{companyId:a.company.id,roleId:a.user.roleId,email:`${randomUUID()}@example.test`,fullName:'Other same-tenant fixture',passwordHash:a.user.passwordHash}});
    const me=await AuthService.getMe(colleague.id,a.company.id);expect(me.user.permissions).not.toContain(names[0]);
  });
  it('makes duplicate and concurrent grants idempotent without duplicating audits or changing reasons',async()=>{
    const owner=await tenant();const results=await Promise.all([provision(owner),provision(owner)]);
    expect(results.map(r=>r.created.length).sort()).toEqual([0,2]);
    const before=await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id},orderBy:{id:'asc'}});
    const again=await UserPermissionGrantService.provision({...input(owner),reason:'A different retry explanation must not overwrite originals'}, {authorized:true,actorUserId:actor.id});
    expect(again.created).toEqual([]);expect(again.existing).toEqual([...names].sort());
    expect(await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id},orderBy:{id:'asc'}})).toEqual(before);
    expect(await prisma.auditLog.count({where:{event:'TENANT_USER_PERMISSIONS_GRANTED',details:{path:['targetUserId'],equals:owner.user.id}}})).toBe(1);
  });
  it('database rejects a target user owned by another company',async()=>{
    const permission=await prisma.permission.findUniqueOrThrow({where:{name:names[0]}});
    await expect(prisma.userPermissionGrant.create({data:{companyId:b.company.id,userId:a.user.id,permissionId:permission.id,grantedByUserId:actor.id,reason:'Cross-tenant ownership regression attempt'}})).rejects.toMatchObject({code:'P2003'});
  });
  it('database enforces grant uniqueness and prevents moving a granted user to another tenant',async()=>{
    const row=await prisma.userPermissionGrant.findFirstOrThrow({where:{userId:a.user.id}});
    await expect(prisma.userPermissionGrant.create({data:{...row,id:randomUUID()}})).rejects.toMatchObject({code:'P2002'});
    await expect(prisma.user.update({where:{id:a.user.id},data:{companyId:b.company.id}})).rejects.toMatchObject({code:'P2003'});
  });
  it('service rejects cross-tenant targets without writes',async()=>{
    await expect(UserPermissionGrantService.provision({...input(b),userId:a.user.id},{authorized:true,actorUserId:actor.id})).rejects.toMatchObject({code:'USER_GRANT_TARGET_NOT_FOUND'});
    expect(await prisma.userPermissionGrant.count({where:{companyId:b.company.id}})).toBe(0);
  });
  it('ordinary tenant administrators cannot authorize their own or another user grants',async()=>{
    await expect(UserPermissionGrantService.provision(input(b),{authorized:true,actorUserId:b.user.id})).rejects.toMatchObject({code:'USER_GRANT_ACTOR_FORBIDDEN'});
    await expect(UserPermissionGrantService.provision(input(a),{authorized:true,actorUserId:b.user.id})).rejects.toMatchObject({code:'USER_GRANT_ACTOR_FORBIDDEN'});
  });
  it('requires explicit authorization and accepts only the reviewed allowlist',async()=>{
    await expect(UserPermissionGrantService.provision(input(b),{authorized:false,actorUserId:actor.id})).rejects.toMatchObject({code:'USER_GRANT_NOT_AUTHORIZED'});
    await expect(UserPermissionGrantService.provision({...input(b),permissions:['users.update'] as any},{authorized:true,actorUserId:actor.id})).rejects.toBeDefined();
    await expect(UserPermissionGrantService.provision({...input(b),permissions:[names[0],names[0]]},{authorized:true,actorUserId:actor.id})).rejects.toBeDefined();
  });
  it('authentication middleware recognizes valid grants and denies ungranted tenants',async()=>{
    const allowed=await request(app).get('/api/v1/supplier-invoices').set('Authorization',`Bearer ${a.token}`);expect(allowed.status).toBe(200);
    for(const owner of [b,third])expect((await request(app).get('/api/v1/supplier-invoices').set('Authorization',`Bearer ${owner.token}`)).status).toBe(403);
  });
  it('login, /auth/me and tenant profile expose the identical effective permission contract',async()=>{
    const login=await request(app).post('/api/v1/auth/login').send({email:a.user.email,password:a.password});expect(login.status).toBe(200);
    const me=await profile(a);const tenantProfile=await profile(a,'/api/v1/tenant/profile');
    expect(login.body.data.user.permissions).toEqual(me.body.data.user.permissions);
    expect(tenantProfile.body.data.user.permissions).toEqual(me.body.data.user.permissions);
    expect(me.body.data.user.role).toBe('COMPANY_ADMIN');
    expect(new Set(me.body.data.user.permissions).size).toBe(me.body.data.user.permissions.length);
    const refreshed=await request(app).post('/api/v1/auth/refresh').send({refreshToken:login.body.data.tokens.refreshToken});expect(refreshed.status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization',`Bearer ${refreshed.body.data.tokens.accessToken}`)).body.data.user.permissions).toEqual(me.body.data.user.permissions);
  });
  it('refresh and new requests resolve current grants without placing permissions in JWTs',async()=>{
    const owner=await tenant();const login=await AuthService.login({email:owner.user.email,password:owner.password});
    expect(login.user.permissions).not.toContain(names[0]);await provision(owner);
    const token=TokenService.verifyAccessToken(login.tokens.accessToken);expect((token as any).permissions).toBeUndefined();
    const me=await profile({...owner,token:login.tokens.accessToken});expect(me.body.data.user.permissions).toContain(names[0]);
  });
  it('fails closed for a valid JWT with the wrong company identity',async()=>{
    const wrong=TokenService.generateAuthTokens(a.user.id,b.company.id,'COMPANY_ADMIN').tokens.accessToken;
    expect((await profile({...a,token:wrong})).status).toBe(403);
    await expect(AuthService.getMe(a.user.id,b.company.id)).rejects.toMatchObject({code:'PERMISSION_TENANT_MISMATCH'});
  });
  it('uses the database role instead of an elevated role claimed by a token',async()=>{
    const forgedRole=TokenService.generateAuthTokens(b.user.id,b.company.id,'SUPER_ADMIN').tokens.accessToken;
    expect((await request(app).get('/api/v1/supplier-invoices').set('Authorization',`Bearer ${forgedRole}`)).status).toBe(403);
  });
  it('deduplicates role/grant overlap and rejects inconsistent company identity or missing grant data',async()=>{
    const subject:any=await prisma.user.findUniqueOrThrow({where:{id:a.user.id},include:effectivePermissionInclude});
    subject.role.rolePermissions.push({permission:{name:names[0]}});
    expect(resolveEffectivePermissions(subject,a.company.id).filter(name=>name===names[0])).toHaveLength(1);
    expect(()=>resolveEffectivePermissions({...subject,company:{id:b.company.id}},a.company.id)).toThrow();
    expect(()=>resolveEffectivePermissions({...subject,permissionGrants:undefined},a.company.id)).toThrow();
  });
  it.each(['company','user','permission'])('resolver fails closed for inconsistent grant %s ownership',async field=>{
    const subject:any=await prisma.user.findUniqueOrThrow({where:{id:a.user.id},include:effectivePermissionInclude});
    if(field==='company')subject.permissionGrants[0].companyId=b.company.id;
    if(field==='user')subject.permissionGrants[0].userId=b.user.id;
    if(field==='permission')subject.permissionGrants[0].permissionId=randomUUID();
    expect(()=>resolveEffectivePermissions(subject,a.company.id)).toThrowError('Permission ownership or tenant identity is inconsistent');
  });
  it('valid grants never bypass a disabled module',async()=>{
    const owner=await tenant();await provision(owner);const module=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});
    await prisma.companyModuleOverride.create({data:{companyId:owner.company.id,moduleId:module.id,enabled:false}});
    const response=await request(app).get('/api/v1/supplier-invoices').set('Authorization',`Bearer ${owner.token}`);
    expect(response.status).toBe(403);expect(response.body.error.code).toBe('MODULE_DISABLED');
  });
  it('valid grants never bypass a missing subscription',async()=>{
    const owner=await tenant();await provision(owner);await prisma.companySubscription.deleteMany({where:{companyId:owner.company.id}});
    expect((await request(app).get('/api/v1/supplier-invoices').set('Authorization',`Bearer ${owner.token}`)).status).toBe(403);
  });
  it('audit failure rolls back all grants and preserves role mappings',async()=>{
    const owner=await tenant();const constraint=`grant_audit_${randomUUID().replace(/-/g,'_')}`;
    const roles=await prisma.rolePermission.findMany({orderBy:{id:'asc'}});
    await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" ADD CONSTRAINT "${constraint}" CHECK ("event" <> 'TENANT_USER_PERMISSIONS_GRANTED' OR "details"->>'targetUserId' <> '${owner.user.id}') NOT VALID`);
    try{await expect(provision(owner)).rejects.toBeDefined();}finally{await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" DROP CONSTRAINT "${constraint}"`);}
    expect(await prisma.userPermissionGrant.count({where:{userId:owner.user.id}})).toBe(0);
    expect(await prisma.rolePermission.findMany({orderBy:{id:'asc'}})).toEqual(roles);
    expect(await prisma.auditLog.count({where:{event:'TENANT_USER_PERMISSIONS_GRANTED',details:{path:['targetUserId'],equals:owner.user.id}}})).toBe(0);
  });
  it('inactive targets and platform Super Admin targets cannot receive tenant grants',async()=>{
    const owner=await tenant();await prisma.user.update({where:{id:owner.user.id},data:{status:'INACTIVE'}});
    await expect(provision(owner)).rejects.toMatchObject({code:'USER_GRANT_TARGET_FORBIDDEN'});
    await expect(UserPermissionGrantService.provision({companyId:actor.companyId,userId:actor.id,permissions:[names[0]],reason:'Platform target rejection regression'}, {authorized:true,actorUserId:actor.id})).rejects.toMatchObject({code:'USER_GRANT_TARGET_FORBIDDEN'});
  });
  it('inactive platform actors and inactive target companies cannot grant access',async()=>{
    const owner=await tenant();await prisma.user.update({where:{id:actor.id},data:{status:'INACTIVE'}});
    try{await expect(provision(owner)).rejects.toMatchObject({code:'USER_GRANT_ACTOR_FORBIDDEN'});}
    finally{await prisma.user.update({where:{id:actor.id},data:{status:'ACTIVE'}});}
    await prisma.company.update({where:{id:owner.company.id},data:{status:'INACTIVE'}});
    await expect(provision(owner)).rejects.toMatchObject({code:'USER_GRANT_TARGET_FORBIDDEN'});
  });
  it('Super Admin permission bypass and existing role-only users remain compatible',async()=>{
    const token=TokenService.generateAuthTokens(actor.id,actor.companyId,'SUPER_ADMIN').tokens.accessToken;
    expect((await request(app).get('/api/v1/tenant/admin-only').set('Authorization',`Bearer ${token}`)).status).toBe(200);
    const me=await profile(b);for(const name of ['invoices.read','purchase_orders.read','inventory.read'])expect(me.body.data.user.permissions).toContain(name);
    expect(me.body.data.user.role).toBe('COMPANY_ADMIN');
  });
  it('exposes no public provisioning endpoint or mass-assignment field',async()=>{
    for(const url of ['/api/v1/user-permission-grants','/api/v1/tenant/user-permission-grants'])expect((await request(app).post(url).set('Authorization',`Bearer ${b.token}`).send({...input(b),authorized:true,actorUserId:actor.id})).status).toBe(404);
    const login=await request(app).post('/api/v1/auth/login').send({email:b.user.email,password:b.password,permissions:[names[0]]});
    expect(login.status).toBe(200);expect(login.body.data.user.permissions).not.toContain(names[0]);
  });
  it('CLI parser requires session/argument authorization, explicit tenant and reviewed permissions',()=>{
    const require=createRequire(import.meta.url);const {parseGrantArguments}=require('../scripts/provision-user-grants.cjs');
    const argv=['--authorize-user-grants','--company-code','JZX-IND-000003','--user-id',a.user.id,'--actor-id',actor.id,'--permission',names[0],'--reason','Separately approved grant request'];
    expect(()=>parseGrantArguments(argv,{})).toThrow();expect(()=>parseGrantArguments(argv.slice(1),{USER_PERMISSION_GRANTS_AUTHORIZED:'true'})).toThrow();
    expect(parseGrantArguments(argv,{USER_PERMISSION_GRANTS_AUTHORIZED:'true'}).permissions).toEqual([names[0]]);
    expect(()=>parseGrantArguments([...argv,'--password','forbidden'],{USER_PERMISSION_GRANTS_AUTHORIZED:'true'})).toThrow();
    expect(()=>parseGrantArguments([...argv,'--permission','users.update'],{USER_PERMISSION_GRANTS_AUTHORIZED:'true'})).toThrow();
  });
  it('real CLI process rejects missing authorization before protected configuration or DB access',()=>{
    const env={...process.env};delete env.USER_PERMISSION_GRANTS_AUTHORIZED;
    const result=spawnSync(process.execPath,[resolve('scripts/provision-user-grants.cjs'),'--authorize-user-grants'],{env,encoding:'utf8',timeout:10000});
    expect(result.status).toBe(1);expect(result.stderr).toContain('User grant provisioning stopped');
    expect(result.stderr).not.toContain('DATABASE_URL');expect(result.stderr).not.toContain('password');
  });
});


describe('Finalization allowlist safety (disposable PostgreSQL only)', () => {
  const finalizePermission='supplier_invoices.finalize' as const;
  it('adds finalization to exactly one tenant user while preserving existing read/create and global mappings',async()=>{
    const owner=await tenant();const other=await tenant();await provision(owner);
    const existing=await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id},orderBy:{id:'asc'}});
    const roles=await prisma.rolePermission.findMany({orderBy:{id:'asc'}});
    const result=await provision(owner,[finalizePermission]);expect(result.created).toEqual([finalizePermission]);
    const me=await profile(owner);expect(me.status).toBe(200);expect(me.body.data.user.role).toBe('COMPANY_ADMIN');
    for(const name of [...names,finalizePermission])expect(me.body.data.user.permissions).toContain(name);
    for(const unchanged of existing)expect(await prisma.userPermissionGrant.findUnique({where:{id:unchanged.id}})).toEqual(unchanged);
    expect((await profile(other)).body.data.user.permissions).not.toContain(finalizePermission);
    expect(await prisma.rolePermission.findMany({orderBy:{id:'asc'}})).toEqual(roles);
    expect(await prisma.auditLog.count({where:{event:'TENANT_USER_PERMISSIONS_GRANTED',details:{path:['targetUserId'],equals:owner.user.id}}})).toBe(2);
  });
  it('idempotently handles concurrent finalization-only grants and preserves their original audit/reason',async()=>{
    const owner=await tenant();const results=await Promise.all([provision(owner,[finalizePermission]),provision(owner,[finalizePermission])]);
    expect(results.map(r=>r.created.length).sort()).toEqual([0,1]);
    const before=await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id}});
    const repeat=await provision(owner,[finalizePermission]);expect(repeat.created).toEqual([]);expect(repeat.existing).toEqual([finalizePermission]);
    expect(await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id}})).toEqual(before);
    expect(await prisma.auditLog.count({where:{event:'TENANT_USER_PERMISSIONS_GRANTED',details:{path:['targetUserId'],equals:owner.user.id}}})).toBe(1);
  });
  it('requires operator authority and a verified active platform actor for finalization grants',async()=>{
    const owner=await tenant();const payload=input(owner,[finalizePermission]);
    await expect(UserPermissionGrantService.provision(payload,{authorized:false,actorUserId:actor.id})).rejects.toMatchObject({code:'USER_GRANT_NOT_AUTHORIZED'});
    await expect(UserPermissionGrantService.provision(payload,{authorized:true,actorUserId:owner.user.id})).rejects.toMatchObject({code:'USER_GRANT_ACTOR_FORBIDDEN'});
    await expect(UserPermissionGrantService.provision(payload,{authorized:true,actorUserId:randomUUID()})).rejects.toMatchObject({code:'USER_GRANT_ACTOR_FORBIDDEN'});
    expect(await prisma.userPermissionGrant.count({where:{userId:owner.user.id}})).toBe(0);
  });
  it('rejects cross-company finalization assignment in both the service and composite foreign key',async()=>{
    const owner=await tenant();const other=await tenant();
    await expect(UserPermissionGrantService.provision({...input(owner,[finalizePermission]),companyId:other.company.id},{authorized:true,actorUserId:actor.id})).rejects.toMatchObject({code:'USER_GRANT_TARGET_NOT_FOUND'});
    const permission=await prisma.permission.findUniqueOrThrow({where:{name:finalizePermission}});
    await expect(prisma.userPermissionGrant.create({data:{companyId:other.company.id,userId:owner.user.id,permissionId:permission.id,grantedByUserId:actor.id,reason:'Disposable cross-company rejection fixture'}})).rejects.toMatchObject({code:'P2003'});
  });
  it('rolls back a finalization grant when mandatory auditing fails',async()=>{
    const owner=await tenant();await provision(owner);const before=await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id},orderBy:{id:'asc'}});
    const constraint=`final_grant_audit_${randomUUID().replace(/-/g,'_')}`;
    await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" ADD CONSTRAINT "${constraint}" CHECK ("event" <> 'TENANT_USER_PERMISSIONS_GRANTED' OR "details"->>'targetUserId' <> '${owner.user.id}') NOT VALID`);
    try{await expect(provision(owner,[finalizePermission])).rejects.toBeDefined();}finally{await prisma.$executeRawUnsafe(`ALTER TABLE "audit_logs" DROP CONSTRAINT "${constraint}"`);}
    expect(await prisma.userPermissionGrant.findMany({where:{userId:owner.user.id},orderBy:{id:'asc'}})).toEqual(before);
    expect((await profile(owner)).body.data.user.permissions).not.toContain(finalizePermission);
  });
  it('does not imply read access or bypass Purchasing module/subscription gates',async()=>{
    const owner=await tenant();await provision(owner,[finalizePermission]);const url=`/api/v1/supplier-invoices/${randomUUID()}/finalize`;
    expect((await request(app).post(url).set('Authorization',`Bearer ${owner.token}`).send({})).body.error.code).toBe('INSUFFICIENT_PERMISSION');
    await provision(owner,['supplier_invoices.read']);
    // 404 proves authentication/module/permission gates passed; business finalization is exercised separately.
    expect((await request(app).post(url).set('Authorization',`Bearer ${owner.token}`).send({})).status).toBe(404);
    const module=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});
    await prisma.companyModuleOverride.create({data:{companyId:owner.company.id,moduleId:module.id,enabled:false}});
    expect((await request(app).post(url).set('Authorization',`Bearer ${owner.token}`).send({})).body.error.code).toBe('MODULE_DISABLED');
    await prisma.companyModuleOverride.delete({where:{companyId_moduleId:{companyId:owner.company.id,moduleId:module.id}}});
    await prisma.companySubscription.delete({where:{companyId:owner.company.id}});
    expect((await request(app).post(url).set('Authorization',`Bearer ${owner.token}`).send({})).body.error.code).toBe('MODULE_DISABLED');
  });
  it('preserves platform Super Admin permission bypass without a finalization grant or role mapping',async()=>{
    const module=await prisma.module.findUniqueOrThrow({where:{code:'purchases'}});
    await prisma.companyModuleOverride.upsert({where:{companyId_moduleId:{companyId:actor.companyId,moduleId:module.id}},update:{enabled:true},create:{companyId:actor.companyId,moduleId:module.id,enabled:true}});
    const token=TokenService.generateAuthTokens(actor.id,actor.companyId,'SUPER_ADMIN').tokens.accessToken;
    expect(await prisma.userPermissionGrant.count({where:{userId:actor.id}})).toBe(0);
    const role=await prisma.role.findUniqueOrThrow({where:{name:'SUPER_ADMIN'},include:{rolePermissions:{include:{permission:true}}}});
    expect(role.rolePermissions.some(r=>r.permission.name===finalizePermission)).toBe(false);
    expect((await request(app).post(`/api/v1/supplier-invoices/${randomUUID()}/finalize`).set('Authorization',`Bearer ${token}`).send({})).status).toBe(404);
  });
  it('CLI and service allow exactly the five supplier finance permissions, reject duplicates and unrelated permissions',()=>{
    const require=createRequire(import.meta.url);const {parseGrantArguments}=require('../scripts/provision-user-grants.cjs');
    expect([...grantableUserPermissions].sort()).toEqual([...names,finalizePermission,'supplier_payments.read','supplier_payments.create'].sort());
    const base=['--authorize-user-grants','--company-code','JZX-IND-000003','--user-id',a.user.id,'--actor-id',actor.id,'--reason','Separately approved finalization permission'];
    const env={USER_PERMISSION_GRANTS_AUTHORIZED:'true'};
    for(const permission of grantableUserPermissions)expect(parseGrantArguments([...base,'--permission',permission],env).permissions).toEqual([permission]);
    expect(parseGrantArguments([...base,...grantableUserPermissions.flatMap(p=>['--permission',p])],env).permissions).toEqual([...grantableUserPermissions]);
    expect(()=>parseGrantArguments([...base,'--permission',finalizePermission],{})).toThrow();
    for(const permission of ['users.update','supplier_invoices.delete','supplier_invoices.pay'])expect(()=>parseGrantArguments([...base,'--permission',permission],env)).toThrow();
    expect(()=>parseGrantArguments([...base,'--permission',finalizePermission,'--permission',finalizePermission],env)).toThrow();
  });
});
