'use strict';
// Database-free safety tests: imports cannot read credentials, connect, or run migrations.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const g=require('../scripts/recovery-migrate-13.cjs');
const args=['--recovery-database',g.APPROVAL.database,'--confirm-migration13'];
const env={JAAZEX_RECOVERY_MIGRATION_AUTHORIZED:g.APPROVAL.database};
const reject=(fn)=>assert.throws(fn,g.RecoveryGuardError);
const dir=path.resolve(__dirname,'../prisma/migrations');
const files=fs.readdirSync(dir).filter(n=>fs.existsSync(path.join(dir,n,'migration.sql'))).sort().map(name=>({name,checksum:crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,name,'migration.sql'))).digest('hex')}));
const rows=files.filter(f=>f.name!==g.APPROVAL.migration).map(f=>({migration_name:f.name,checksum:f.checksum,completed:true,rolled_back:false}));
test('accepts only exact recovery name with both operator confirmations',()=>assert.equal(g.authorize(args,env),g.APPROVAL.database));
test('accepts explicit read-only preflight mode with identical target and confirmation guards',()=>assert.equal(g.authorize([...args,'--check-only'],env),g.APPROVAL.database));
test('accepts read-only verification separately and rejects combined execution modes',()=>{
  assert.equal(g.authorize([...args,'--verify-only'],env),g.APPROVAL.database);
  reject(()=>g.authorize([...args,'--check-only','--verify-only'],env));
});
for(const database of ['jaazex_erp','jaazex_erp_dev_20261012_5862a873','jaazex_erp_dev_recovery_20261013_161326','',g.APPROVAL.database+' ',g.APPROVAL.database+'; DROP DATABASE postgres','$(whoami)','"&whoami']) {
  test('rejects prohibited, malformed or injected target: '+JSON.stringify(database),()=>reject(()=>g.authorize(['--recovery-database',database,'--confirm-migration13'],env)));
}
test('rejects missing, duplicated, alternate and ambiguous arguments',()=>{
  for(const argv of [[],args.slice(0,2),['--database',...args.slice(1)],[...args,'--recovery-database',g.APPROVAL.database],['--confirm-migration13','--recovery-database',g.APPROVAL.database]])reject(()=>g.authorize(argv,env));
});
test('rejects missing or incorrect session authorization',()=>{reject(()=>g.authorize(args,{}));reject(()=>g.authorize(args,{JAAZEX_RECOVERY_MIGRATION_AUTHORIZED:'true'}));});
test('rejects inherited database overrides, production and executable overrides',()=>{
  for(const addition of [{DATABASE_URL:'postgresql://sensitive@other/db'},{DIRECT_URL:'untrusted'},{NODE_ENV:'production'},{NODE_OPTIONS:'--require untrusted'},{PRISMA_SCHEMA_ENGINE_BINARY:'untrusted'}])reject(()=>g.authorize(args,{...env,...addition}));
});
const fakeCredential='postgresql://postgres:test-only-example@localhost:5432/jaazex_erp?schema=public';
test('loads protected credential without ever returning its original database target',()=>{
  const result=new URL(g.protectedConnection(()=>Buffer.from('DATABASE_URL='+fakeCredential)));
  assert.equal(result.pathname,'/'+g.APPROVAL.database);assert.equal(result.hostname,'127.0.0.1');
});
test('rejects missing and malformed protected credentials',()=>{
  for(const read of [()=>{throw Error('sensitive-file-error')},()=>Buffer.from(''),()=>Buffer.from('DATABASE_URL=malformed')])reject(()=>g.protectedConnection(read));
});
for(const changed of ['postgresql://postgres:example@other:5432/db','postgresql://postgres:example@localhost:5433/db','postgresql://other:example@localhost:5432/db','postgresql://postgres@localhost:5432/db','postgresql://postgres:example@localhost:5432/db?schema=private','postgresql://postgres:example@localhost:5432/db?host=other','postgresql://postgres:example@localhost:5432/db#fragment']) {
  test('rejects unexpected protected connection '+new URL(changed).hostname+':'+new URL(changed).port+new URL(changed).search,()=>reject(()=>g.protectedConnection(()=>Buffer.from('DATABASE_URL="'+changed+'"'))));
}
const identity={database:g.APPROVAL.database,oid:g.APPROVAL.oid,system_identifier:g.APPROVAL.systemIdentifier,server_address:g.APPROVAL.host,port:5432,version:160015,role:g.APPROVAL.role,owner:g.APPROVAL.role,owns_payment:true,owns_migrations:true,can_migrate:true};
test('accepts approved database, cluster and migration authority',()=>g.validateIdentity(identity));
for(const [key,value] of Object.entries({database:'jaazex_erp',oid:'1',system_identifier:'unapproved-cluster',server_address:'192.0.2.1',port:5433,version:170000,role:'unapproved',owner:'unapproved',owns_payment:false,owns_migrations:false,can_migrate:false})) {
  test('rejects unexpected identity or insufficient authority: '+key,()=>reject(()=>g.validateIdentity({...identity,[key]:value})));
}
test('accepts exactly 12 verified completed migrations and only approved pending file',()=>g.validateMigrationState(rows,files,rows));
test('rejects extra, missing, duplicated, failed and applied migration states',()=>{
  for(const changed of [rows.slice(1),[...rows,rows[0]],rows.map((r,i)=>i? r:{...r,completed:false}),rows.map((r,i)=>i? r:{...r,rolled_back:true}),[...rows,{migration_name:g.APPROVAL.migration,checksum:g.APPROVAL.migrationHash,completed:true,rolled_back:false}]])reject(()=>g.validateMigrationState(changed,files,rows));
  reject(()=>g.validateMigrationState(rows,[...files,{name:'unexpected',checksum:'x'}],rows));
});
test('rejects altered history, old migration files and pending migration checksum',()=>{
  reject(()=>g.validateMigrationState(rows.map((r,i)=>i?r:{...r,checksum:'0'.repeat(64)}),files,rows));
  for(const index of [0,files.length-1])reject(()=>g.validateMigrationState(rows,files.map((r,i)=>i===index?{...r,checksum:'0'.repeat(64)}:r),rows));
});
test('child environment contains only reviewed database and selected OS variables',()=>{
  const result=g.buildChildEnvironment('reviewed-url',{PATH:'test-path',DATABASE_URL:'bad',JWT_ACCESS_SECRET:'secret-sentinel',NODE_OPTIONS:'bad',PGOPTIONS:'bad',PRISMA_SCHEMA_ENGINE_BINARY:'bad'});
  assert.equal(result.DATABASE_URL,'reviewed-url');assert.equal(result.PATH,'test-path');
  for(const k of ['JWT_ACCESS_SECRET','NODE_OPTIONS','PGOPTIONS','PRISMA_SCHEMA_ENGINE_BINARY'])assert.equal(result[k],undefined);
});
test('missing or changed restored baseline fails closed',()=>{
  const fixture={business:Object.fromEntries(Array.from({length:43},(_,i)=>['table_'+i,{count:0,sha256:'test'}])),inventoryValuation:'14228',grn:[],schema:{},runtimePrivileges:{}};
  g.validateBaseline(fixture,fixture);
  reject(()=>g.validateBaseline({},{}));
  reject(()=>g.validateBaseline({...fixture,inventoryValuation:'0'},fixture));
  reject(()=>g.validateBaseline({...fixture,schema:undefined},fixture));
});
test('real process rejects missing confirmation and injected arguments before loading credentials, without secret output',()=>{
  for(const argv of [[],['--database','jaazex_erp'],['--recovery-database',g.APPROVAL.database+';whoami','--confirm-migration13']]) {
    const result=spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/recovery-migrate-13.cjs'),...argv],{encoding:'utf8',env:{...process.env,DATABASE_URL:'postgresql://secret-sentinel:secret-sentinel@unexpected/db',JAAZEX_RECOVERY_MIGRATION_AUTHORIZED:g.APPROVAL.database}});
    assert.equal(result.status,1);assert.match(result.stderr,/EXPLICIT_RECOVERY_CONFIRMATION_REQUIRED/);
    assert.doesNotMatch(result.stdout+result.stderr,/secret-sentinel|postgresql:\/\/|Prisma|password/i);
  }
});
test('Windows npm.cmd forwards target and confirmation to the rejection guard without database access',{skip:process.platform!=='win32'},()=>{
  const result=spawnSync(process.env.ComSpec||'cmd.exe',['/d','/s','/c','npm.cmd run dev:recovery:migrate:13 -- --recovery-database jaazex_erp --confirm-migration13'],{
    cwd:path.resolve(__dirname,'../..'),encoding:'utf8',windowsHide:true,env:{...process.env,JAAZEX_RECOVERY_MIGRATION_AUTHORIZED:g.APPROVAL.database,DATABASE_URL:'secret-sentinel'}});
  assert.equal(result.status,1);assert.match(result.stdout+result.stderr,/EXPLICIT_RECOVERY_CONFIRMATION_REQUIRED/);
  assert.doesNotMatch(result.stdout+result.stderr,/secret-sentinel|postgresql:\/\//);
});
test('post-DDL verification disconnects the old prepared-statement pool before creating a fresh one',async()=>{
  const calls=[];const old={$disconnect:async()=>{calls.push('disconnect-old');}};
  const replacement={fresh:true};
  const result=await g.freshPostMigrationClient(old,'reviewed-target',connection=>{calls.push('create-new');assert.equal(connection,'reviewed-target');return replacement;});
  assert.deepEqual(calls,['disconnect-old','create-new']);assert.equal(result,replacement);
});
function schemaFixture() {
  const before={business:{SupplierPayment:{count:2,sha256:'preserved-payments'}},inventoryValuation:'14228',grn:[{status:'COMPLETED'}],runtimePrivileges:{can_select:false},schema:{tables:[{tablename:'SupplierPayment'}],columns:[],indexes:[{indexname:'SupplierPayment_paymentNumber_key'}],constraints:[{conname:'SupplierPayment_paymentNumber_key'}],grants:[]}};
  const after=structuredClone(before);
  after.schema.columns=['requestId','payloadHash'].map(column_name=>({table_name:'SupplierPayment',column_name,data_type:'text',is_nullable:'YES',column_default:null}));
  after.schema.indexes.push({indexname:'SupplierPayment_companyId_requestId_key',indexdef:'CREATE UNIQUE INDEX "SupplierPayment_companyId_requestId_key" ON public."SupplierPayment" USING btree ("companyId", "requestId")'},
    {indexname:'SupplierPayment_companyId_supplierInvoiceId_paymentDate_idx',indexdef:'CREATE INDEX "SupplierPayment_companyId_supplierInvoiceId_paymentDate_idx" ON public."SupplierPayment" USING btree ("companyId", "supplierInvoiceId", "paymentDate")'});
  after.schema.constraints.push({conname:'SupplierPayment_request_pair_check',contype:'c',convalidated:true});
  return {before,after};
}
test('post-migration verifier accepts only reviewed additive schema with preserved historical records',()=>{
  const {before,after}=schemaFixture();const added=g.verifyRestoredDataAndSchema(before,after);assert.equal(added.columnAdded.length,2);
});
test('post-migration verifier rejects financial, permission, numbering and unrelated schema regressions',()=>{
  for(const mutate of [a=>{a.business.SupplierPayment.count=1},a=>{a.runtimePrivileges.can_select=true},a=>{a.inventoryValuation='0'},
    a=>{a.schema.indexes.shift()},a=>{a.schema.constraints.shift()},a=>{a.schema.grants.push({unexpected:true})},
    a=>{a.schema.columns.push({column_name:'unrelated'})},a=>{a.schema.constraints[1].convalidated=false},a=>{a.schema.indexes[1].indexdef='non-tenant index'}]) {
    const {before,after}=schemaFixture();mutate(after);reject(()=>g.verifyRestoredDataAndSchema(before,after));
  }
});
