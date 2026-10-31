'use strict';
// EXACT GitHub Actions localhost PostgreSQL ONLY. Never run against protected,
// preview, retained or production databases. This script never runs migration DDL.
const {test, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE,'true');
assert.equal(process.env.NODE_ENV,'test');
assert.equal(process.env.DATABASE_URL,process.env.TEST_DATABASE_URL);
const url=new URL(process.env.TEST_DATABASE_URL);
assert.equal(url.protocol,'postgresql:');
assert.equal(url.hostname,'127.0.0.1');
assert.equal(url.port,'55432');
assert.equal(url.pathname,'/jaazex_erp_test_ci_acceptance');
assert.equal(url.username,'jaazex_test');
assert.equal(url.searchParams.get('schema'),'public');
require('../dist/config/test-database').assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);
const {prisma}=require('../dist/config/database');
after(async()=>{await prisma.$disconnect();});

const packet=path.resolve('docs/stage2-tenant-history-readonly-preflight-review.md');
const executable=['C01','C02','C03','C04','Q01','Q02','A01',
  'J01','J02','J03','P01','M01','M02'];
const futureOnly='F01';
const all=[...executable,futureOnly];

function extractReviewQueries(markdown){
  const sql=new Map();
  let current=null;
  let collected=null;
  for(const line of markdown.split(/\r?\n/)){
    const heading=/^(?:\*\*|###\s+)([A-Z][0-9]{2})\s+/.exec(line);
    if(heading)current=heading[1];
    if(line.trim()==='~~~sql'){
      assert.equal(collected,null,'Nested SQL fence');
      assert(all.includes(current),'Unknown SQL block '+current);
      assert(!sql.has(current),'Duplicate SQL block '+current);
      collected=[];
    } else if(line.trim()==='~~~' && collected!==null){
      const source=collected.join('\n').trim();
      assert(/^(SELECT|WITH)\b/i.test(source),'Query must be a SELECT or SELECT CTE: '+current);
      assert.equal((source.match(/;/g)||[]).length,1,
        'Query must have one SQL statement only: '+current);
      assert(source.endsWith(';'),'Query must have one terminal semicolon: '+current);
      assert(!/\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|COPY|CALL|DO|GRANT|REVOKE|INTO)\b/i.test(source),
        'Query contains a forbidden write/DDL keyword: '+current);
      assert(!/\b(?:pg_sleep|dblink|pg_notify|set_config|pg_advisory)\b/i.test(source),
        'Query contains an unsafe function: '+current);
      sql.set(current,source);
      collected=null;
    } else if(collected!==null){
      collected.push(line);
    }
  }
  assert.equal(collected,null,'Unclosed SQL fence');
  assert.deepEqual([...sql.keys()],all,
    'Read-only SQL packet IDs/order changed; require re-review before running CI');
  return sql;
}

test('source packet includes 13 read-only 18-migration queries and blocked future F01',()=>{
  const source=fs.readFileSync(packet,'utf8');
  const sql=extractReviewQueries(source);
  assert.equal(sql.size,14);
  for(const id of executable)assert(sql.has(id));
  assert.match(sql.get(futureOnly),/FROM public\.quotation_lines l/);
  assert.match(sql.get(futureOnly),/FROM public\.journal_lines l/);
  assert.match(source,/UNEXPECTED_LOCAL_MIGRATION/);
  assert.match(source,/not a runnable migration|not an authorization/i);
});

test('EXPLAIN ANALYZE reviewer packet on fictional 18-migration CI database only',async()=>{
  const sql=extractReviewQueries(fs.readFileSync(packet,'utf8'));
  const migrationDirs=fs.readdirSync(path.resolve('backend/prisma/migrations'),{
    withFileTypes:true,
  }).filter(d=>d.isDirectory()).map(d=>d.name).sort();
  assert.equal(migrationDirs.length,18,
    'Checked-in migration inventory changed; re-review applicability before CI scans');

  await prisma.$transaction(async tx=>{
    // Execute only SELECTs inside a server-enforced read-only snapshot.
    // Time budgets are for small CI fixtures, never production recommendations.
    await tx.$executeRawUnsafe('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4000ms'");
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    const mode=await tx.$queryRawUnsafe(
      "SELECT current_setting('transaction_read_only') AS mode");
    assert.equal(mode[0].mode,'on','Server must enforce read-only transaction');

    const applied=await tx.$queryRawUnsafe(
      'SELECT "migration_name", "finished_at", "rolled_back_at" '+
      'FROM public."_prisma_migrations"');
    assert.deepEqual(applied.map(m=>m.migration_name).sort(),migrationDirs,
      'Test database must have EXACT 18 checked-in migrations installed');
    assert(applied.every(m=>m.finished_at!==null && m.rolled_back_at===null),
      'No incomplete or rolled-back CI migrations allowed');

    const children=await tx.$queryRawUnsafe(
      "SELECT table_name,column_name FROM information_schema.columns "+
      "WHERE table_schema='public' AND table_name IN "+
      "('quotation_lines','journal_lines') AND column_name='companyId'");
    assert.deepEqual(children,[],
      'Future child-company columns must be absent at source 18-migration stage');
    const core=await tx.$queryRawUnsafe(
      "SELECT table_name FROM information_schema.tables "+
      "WHERE table_schema='public' AND table_name IN "+
      "('quotations','quotation_lines','accounts','journal_entries',"+
      "'journal_lines','accounting_periods','company_account_mappings',"+
      "'expense_category_account_mappings')");
    assert.equal(core.length,8,'Missing expected source-state tables');

    const observed=[];
    for(const id of executable){
      const query=sql.get(id);
      // ANALYZE executes a SELECT only; DB rejects mutations in this
      // read-only transaction. BUFFERS expose synthetic plan risk.
      const planRows=await tx.$queryRawUnsafe(
        'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+query);
      assert.equal(planRows.length,1,'Single plan root expected for '+id);
      let json=planRows[0]['QUERY PLAN'];
      if(typeof json==='string')json=JSON.parse(json);
      assert(Array.isArray(json)&&json.length===1,'Malformed JSON plan '+id);
      const outer=json[0];
      assert(outer.Plan && Number.isFinite(outer['Execution Time']),
        'Planner did not return execution metrics '+id);
      assert(outer['Execution Time']>=0 && outer['Execution Time']<4000,
        'CI-only statement exceeded timeout budget '+id);
      const rows=await tx.$queryRawUnsafe(query);
      assert(Array.isArray(rows),'SELECT must return rows '+id);
      assert(rows.length<=500,'Query returned an unexpectedly large CI record set '+id);
      if(id==='C02')assert.equal(rows.length,18);
      if(id==='C03')assert(rows.length>20);
      if(id==='C04')assert(rows.length>0);
      if(['Q01','Q02','A01','J01','J02','J03','P01','M02'].includes(id)){
        assert.equal(rows.length,1,'Aggregate query shape changed: '+id);
      }
      observed.push({
        id,
        node:outer.Plan['Node Type'],
        ms:Number(outer['Execution Time'].toFixed(3)),
        estimatedRows:outer.Plan['Plan Rows'],
        returnedRows:rows.length,
        bufferHits:outer.Plan['Shared Hit Blocks']||0,
        bufferReads:outer.Plan['Shared Read Blocks']||0,
      });
    }
    assert.deepEqual(observed.map(x=>x.id),executable);
    // Never emit row contents, migration hashes, tenant IDs or schema details.
    for(const metric of observed){
      console.log('CI_SYNTHETIC_PREFLIGHT_PLAN '+JSON.stringify(metric));
    }
    console.log('CI_SYNTHETIC_FUTURE_ONLY F01=SKIPPED_ABSENT_COLUMNS');
    console.log('CI_SYNTHETIC_PREFLIGHT_SUMMARY 13 read-only SELECT plans + results PASS; no protected access; not production latency evidence.');
  },{timeout:90000,maxWait:5000});
});
