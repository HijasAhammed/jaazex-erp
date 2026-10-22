'use strict';
// Explicit neutral-catalog credential only. No backend/.env or development credential fallback.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {PrismaClient}=require('@prisma/client');
const {APPROVAL,validateMigrationState}=require('./recovery-migrate-13.cjs');
const root=path.resolve(__dirname,'../..');
const directory=path.join(root,'node_modules/.cache');
const checkpoint=path.join(directory,'supplier-finance-acceptance-database.local.json');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const guard=c=>{if(!c)throw Error('Guard rejected');};
let admin,test,stage='operator approval',createdName;
function childEnvironment(url){const env={DATABASE_URL:url,NODE_ENV:'test',CI:'true',NO_COLOR:'1',PRISMA_HIDE_UPDATE_MESSAGE:'true'};for(const k of ['SystemRoot','SYSTEMROOT','WINDIR','PATH','Path','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','ComSpec','COMSPEC','PATHEXT'])if(process.env[k])env[k]=process.env[k];return env;}
async function main(){
 guard(process.env.JAAZEX_TRANSACTIONAL_ACCEPTANCE_AUTHORIZED==='4D-3G6C'&&process.argv.length===2);
 guard(!fs.existsSync(checkpoint));
 stage='explicit protected catalog connection';
 guard(Boolean(process.env.JAAZEX_ACCEPTANCE_ADMIN_URL));
 const catalog=new URL(process.env.JAAZEX_ACCEPTANCE_ADMIN_URL);
 guard(['postgres:','postgresql:'].includes(catalog.protocol)&&catalog.hostname==='127.0.0.1'&&(catalog.port||'5432')==='5432'&&catalog.pathname==='/postgres'&&catalog.username==='postgres'&&catalog.password&&!catalog.hash&&[...catalog.searchParams.keys()].every(k=>k==='schema')&&(catalog.searchParams.get('schema')||'public')==='public');
 admin=new PrismaClient({datasources:{db:{url:catalog.toString()}},log:[]});
 const cluster=await admin.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');const [c]=await tx.$queryRawUnsafe("SELECT current_database() database,current_user role,host(inet_server_addr()) address,inet_server_port() port,current_setting('server_version_num')::int version,p.system_identifier::text system_identifier,r.rolcreatedb,r.rolsuper FROM pg_control_system() p JOIN pg_roles r ON r.rolname=current_user");return c;});
 guard(cluster.database==='postgres'&&cluster.role==='postgres'&&cluster.address==='127.0.0.1'&&cluster.port===5432&&cluster.version>=160000&&cluster.version<170000&&cluster.system_identifier===APPROVAL.systemIdentifier&&(cluster.rolsuper||cluster.rolcreatedb));
 stage='reviewed migration checksums';
 const restorePath=path.resolve(root,'../Security Backups/Supplier-Payments-20261014_000428-155b45/restore-rehearsal-'+APPROVAL.database+'.json');
 const bytes=fs.readFileSync(restorePath);guard(hash(bytes)===APPROVAL.reportHash);
 const expected=JSON.parse(bytes).restored.migrations;
 const migrationDir=path.join(root,'backend/prisma/migrations');
 const files=fs.readdirSync(migrationDir).filter(n=>fs.existsSync(path.join(migrationDir,n,'migration.sql'))).sort().map(name=>({name,checksum:hash(fs.readFileSync(path.join(migrationDir,name,'migration.sql')))}));
 validateMigrationState(expected,files,expected);
 createdName='jaazex_erp_test_'+Date.now()+'_'+crypto.randomBytes(4).toString('hex');
 guard(/^jaazex_erp_test_[0-9]+_[a-f0-9]{8}$/.test(createdName));
 const collision=await admin.$queryRawUnsafe('SELECT oid FROM pg_database WHERE datname=$1',createdName);guard(!collision.length);
 stage='create exactly one new disposable database';
 await admin.$executeRawUnsafe('CREATE DATABASE "'+createdName+'" TEMPLATE template0');
 const [created]=await admin.$queryRawUnsafe('SELECT oid::text oid FROM pg_database WHERE datname=$1',createdName);guard(created);
 fs.writeFileSync(checkpoint,JSON.stringify({database:createdName,oid:created.oid,cluster:cluster.system_identifier,createdAt:new Date().toISOString(),retained:true},null,2)+'\n',{flag:'wx'});
 const target=new URL(catalog);target.pathname='/'+createdName;
 require('tsx/cjs/api').register();require('../src/config/test-database.ts').assertIsolatedTestDatabase(target.toString(),catalog.toString());
 test=new PrismaClient({datasources:{db:{url:target.toString()}},log:[]});
 const [identity]=await test.$queryRawUnsafe("SELECT current_database() database,d.oid::text oid,p.system_identifier::text system_identifier FROM pg_database d CROSS JOIN pg_control_system() p WHERE d.datname=current_database()");
 guard(identity.database===createdName&&identity.oid===created.oid&&identity.system_identifier===APPROVAL.systemIdentifier);
 const empty=await test.$queryRawUnsafe("SELECT tablename FROM pg_tables WHERE schemaname='public'");guard(!empty.length);
 stage='guarded migration deployment only to new test database';
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'jaazex-acceptance-'));
 fs.writeFileSync(path.join(scratch,'schema.prisma'),fs.readFileSync(path.join(root,'backend/prisma/schema.prisma')));
 fs.mkdirSync(path.join(scratch,'migrations'));fs.writeFileSync(path.join(scratch,'migrations/migration_lock.toml'),'provider = "postgresql"\n');
 for(const file of files){const sql=fs.readFileSync(path.join(migrationDir,file.name,'migration.sql'));guard(hash(sql)===file.checksum);fs.mkdirSync(path.join(scratch,'migrations',file.name));fs.writeFileSync(path.join(scratch,'migrations',file.name,'migration.sql'),sql);}
 const migrated=spawnSync(process.execPath,[require.resolve('prisma/build/index.js'),'migrate','deploy','--schema',path.join(scratch,'schema.prisma')],{cwd:scratch,env:childEnvironment(target.toString()),encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
 guard(!migrated.error&&migrated.status===0);
 // Fresh pool after DDL avoids PostgreSQL cached result-shape errors.
 await test.$disconnect();test=new PrismaClient({datasources:{db:{url:target.toString()}},log:[]});
 const installed=await test.$queryRawUnsafe('SELECT migration_name,checksum,finished_at IS NOT NULL completed,rolled_back_at IS NOT NULL rolled_back FROM "_prisma_migrations" ORDER BY migration_name');
 validateMigrationState(installed,files,expected,13);
 await test.$disconnect();await admin.$disconnect();
 stage='fixture login and A–I acceptance, date and rounding regressions';
 const env=childEnvironment(target.toString());env.TEST_DATABASE_URL=target.toString();env.DATABASE_URL=catalog.toString();
 for(const key of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','ACTIVATION_CODE_SALT'])env[key]=crypto.randomBytes(32).toString('base64url');
 env.JAAZEX_ACCEPTANCE_REPORT_PATH=path.join(directory,'supplier-finance-acceptance-evidence.local.json');
 console.log('ACCEPTANCE_DATABASE_READY:'+JSON.stringify({database:createdName,clusterVerified:true,neutralCatalogVerified:true,completedMigrations:13,allChecksumsMatch:true,protectedDatabasesConnected:false}));
 const result=spawnSync(process.execPath,[require.resolve('vitest/vitest.mjs'),'run','tests/supplier-finance-acceptance.test.ts'],{cwd:path.join(root,'backend'),env,encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});
 const output=((result.stdout||'')+'\n'+(result.stderr||'')).replace(/\x1b\[[0-9;]*m/g,'');
 const summary=output.split(/\r?\n/).filter(l=>/^\s*(Test Files|Tests |Duration|FAIL )/.test(l)).map(l=>l.trim());
 const report={database:createdName,retained:true,completedMigrations:13,allChecksumsMatch:true,exitCode:result.status,success:!result.error&&result.status===0,summary};
 fs.writeFileSync(path.join(directory,'supplier-finance-acceptance-run.local.json'),JSON.stringify(report,null,2)+'\n');
 if(!report.success){
   // Only assertion/error headings; never log login bodies, connection URLs or tokens.
   report.safeFailure=output.split(/\r?\n/).filter(l=>/^\s*(AssertionError:|Error:|PrismaClient|TypeError:|Expected:|Received:|FAIL )/.test(l)&&!/(postgres(?:ql)?:\/\/|Bearer |accessToken|refreshToken|password)/i.test(l)).slice(0,12);
   fs.writeFileSync(path.join(directory,'supplier-finance-acceptance-run.local.json'),JSON.stringify(report,null,2)+'\n');
 }
 console.log('ACCEPTANCE_RESULT:'+JSON.stringify(report));if(!report.success)process.exitCode=1;
}
main().catch(e=>{console.error('ACCEPTANCE_STOPPED:'+JSON.stringify({stage,database:createdName||null,code:e.code||e.safeCode||'GUARD_OR_EXECUTION_FAILURE'}));process.exitCode=1}).finally(async()=>{await Promise.allSettled([admin,test].filter(Boolean).map(db=>db.$disconnect()))});
