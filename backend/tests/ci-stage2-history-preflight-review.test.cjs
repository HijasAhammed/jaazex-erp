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
const executable=['C01','C02','C03','C04','Q01','Q02','A01','A02',
  'J01','J02','J03','S01','S02','S03','S04','P01','M01','M02'];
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

test('source packet includes 18 read-only 18-migration queries and blocked future F01',()=>{
  const source=fs.readFileSync(packet,'utf8');
  const sql=extractReviewQueries(source);
  assert.equal(sql.size,19);
  for(const id of executable)assert(sql.has(id));
  assert.match(sql.get(futureOnly),/FROM public\.quotation_lines l/);
  assert.match(sql.get(futureOnly),/FROM public\.journal_lines l/);
  assert.match(source,/UNEXPECTED_LOCAL_MIGRATION/);
  assert.match(source,/not a runnable migration|not an authorization/i);
  const recovery=fs.readFileSync('docs/stage2-tenant-recovery-decision-review.md','utf8');
  assert.match(recovery,/Final decision: NO-GO/);
  assert.match(recovery,/NOT TESTED/);
  assert.match(recovery,/Never roll back application alone/);
  assert.match(recovery,/Emergency restore after new business writes/);
  assert.match(recovery,/Independent backup and isolated-restore evidence acceptance criteria/);
  assert.match(recovery,/No actual evidence is supplied or inspected here/);
  assert.match(recovery,/Post-snapshot writes/);
  assert.match(recovery,/Offline recovery evidence packet structural validator/);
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
      if(['Q01','Q02','A01','A02','J01','J02','J03','S01','S02','S03','S04','P01','M02'].includes(id)){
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
    console.log('CI_SYNTHETIC_PREFLIGHT_SUMMARY 18 read-only SELECT plans + results PASS; no protected access; not production latency evidence.');
  },{timeout:90000,maxWait:5000});
});

test('CI-only seeded cross-tenant and orphan anomalies trigger preflight counters then roll back',async()=>{
  // Deliberate corruptions are confined to ONE Prisma transaction in the
  // exact disposable Actions database, before any temporary composite FKs.
  // This is a fault-injection test, NOT a protected-data preflight.
  const {randomUUID}=require('node:crypto');
  const sql=extractReviewQueries(fs.readFileSync(packet,'utf8'));
  const ids=['Q01','Q02','A01','J01','J02','J03','P01','M01','M02'];
  const fields={
    Q01:['missing_customer','foreign_customer','missing_creator',
      'foreign_creator','missing_converted_order','foreign_converted_order'],
    Q02:['orphan_quotation','orphan_product','cross_company_product'],
    A01:['missing_parent','foreign_parent','self_parent'],
    J01:['missing_creator','foreign_creator','missing_poster','foreign_poster'],
    J02:['orphan_journal','orphan_account','cross_company_account'],
    J03:['bad_header_balance','missing_lines','header_vs_lines_mismatch'],
    P01:['missing_closer','foreign_closer'],
    M02:['missing_category','foreign_category','missing_account','foreign_account'],
  };
  const mappingFields=[
    'accountsReceivableId','salesRevenueId','outputTaxLiabilityId',
    'defaultBankAccountId','accountsPayableId','inputTaxCreditId',
    'inventoryClearingAccountId',
  ];
  async function snapshot(tx){
    const records={};
    for(const id of ids){
      records[id]=await tx.$queryRawUnsafe(sql.get(id));
    }
    return records;
  }
  function read(s,id,column,field){
    const row=field
      ?s[id].find(x=>x.field_name===field)
      :s[id][0];
    return Number(row?.[column]||0);
  }
  function checkUnchanged(before,after,label){
    for(const [id,cols] of Object.entries(fields)){
      for(const col of cols){
        assert.equal(read(after,id,col),read(before,id,col),
          label+' must not create a false alarm '+id+'.'+col);
      }
    }
    for(const field of mappingFields){
      for(const col of ['missing_account','foreign_account']){
        assert.equal(read(after,'M01',col,field),read(before,'M01',col,field),
          label+' must not create a mapping false alarm '+field+'.'+col);
      }
    }
  }
  function expectDelta(before,after,id,column,delta=1,field){
    assert.equal(read(after,id,column,field),read(before,id,column,field)+delta,
      'Diagnostic counter must exactly reflect synthetic anomaly '+id+'.'+column+
      (field?' ['+field+']':''));
  }

  const baseline=await snapshot(prisma);
  const unique=randomUUID().replaceAll('-','').slice(0,20);
  let fixtureCompanyId;
  const rollbackMarker='CI_STAGE2_FAULT_INJECTION_ROLLBACK';
  await assert.rejects(()=>prisma.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4000ms'");
    const applied=await tx.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM public."_prisma_migrations" '+
      'WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL');
    assert.equal(applied[0].n,18,'Only the checked-in 18-migration source state is supported');
    const future=await tx.$queryRawUnsafe(
      "SELECT count(*)::integer AS n FROM information_schema.columns "+
      "WHERE table_schema='public' AND table_name IN "+
      "('quotation_lines','journal_lines') AND column_name='companyId'");
    assert.equal(future[0].n,0,'Future child company fields must not exist');
    const role=await tx.role.create({data:{
      name:'CI_PREFLIGHT_FAULT_'+unique,isSystem:false,
    }});
    async function tenant(label){
      const company=await tx.company.create({data:{
        companyCode:'CI-PREF-'+label+'-'+unique,name:'Fictional preflight '+label,
        country:'INDIA',currency:'INR',status:'ACTIVE',
      }});
      const user=await tx.user.create({data:{
        companyId:company.id,roleId:role.id,
        email:'ci-preflight-'+label+'-'+unique+'@ci.invalid',
        fullName:'Fictional preflight operator',passwordHash:'CI_NON_LOGIN_FIXTURE',
      }});
      const customer=await tx.customer.create({data:{
        companyId:company.id,customerCode:'PF-'+label+'-'+unique,
        name:'Fictional preflight customer',
      }});
      const category=await tx.productCategory.create({data:{
        companyId:company.id,code:'PF'+label,name:'Fictional category',
      }});
      const unit=await tx.unitOfMeasure.create({data:{
        companyId:company.id,code:'P'+label,name:'Fictional pieces',symbol:'pc',
      }});
      const product=await tx.product.create({data:{
        companyId:company.id,categoryId:category.id,unitId:unit.id,
        sku:'PF-'+label+'-'+unique,name:'Fictional product',isStockTracked:false,
      }});
      const account=await tx.account.create({data:{
        companyId:company.id,code:'PF'+label,name:'Fictional test account',
        type:'ASSET',isGroup:false,
      }});
      const expenseCategory=await tx.expenseCategory.create({data:{
        companyId:company.id,code:'PF'+label,name:'Fictional expense category',
      }});
      return {company,user,customer,product,account,expenseCategory};
    }
    const a=await tenant('A'),b=await tenant('B');
    fixtureCompanyId=a.company.id;
    const quote=await tx.quotation.create({data:{
      companyId:a.company.id,quotationNumber:'PF-Q-'+unique,
      customerId:a.customer.id,createdByUserId:a.user.id,status:'DRAFT',
    }});
    const line=await tx.quotationLine.create({data:{
      quotationId:quote.id,productId:a.product.id,
      quantity:'1',unitPrice:'1',lineTotal:'1',
    }});
    const journal=await tx.journalEntry.create({data:{
      companyId:a.company.id,entryNumber:'PF-J-'+unique,
      entryDate:new Date('2026-10-20T00:00:00.000Z'),
      createdById:a.user.id,status:'DRAFT',currency:'INR',
      description:'Fictional diagnostic journal',
    }});
    const journalLine=await tx.journalLine.create({data:{
      journalEntryId:journal.id,accountId:a.account.id,debit:'1',credit:'0',
    }});
    const period=await tx.accountingPeriod.create({data:{
      companyId:a.company.id,name:'Fictional period',
      startDate:new Date('2026-10-01T00:00:00.000Z'),
      endDate:new Date('2026-10-31T00:00:00.000Z'),
      status:'OPEN',
    }});
    const mapping=await tx.companyAccountMapping.create({data:{
      companyId:a.company.id,accountsReceivableId:a.account.id,
      salesRevenueId:a.account.id,outputTaxLiabilityId:a.account.id,
      defaultBankAccountId:a.account.id,
    }});
    const expenseMap=await tx.expenseCategoryAccountMapping.create({data:{
      companyId:a.company.id,categoryId:a.expenseCategory.id,
      expenseAccountId:a.account.id,
    }});

    // Legitimate same-company records and NULL optional references should
    // never raise false positives, even if aggregate row counts grow.
    const valid=await snapshot(tx);
    checkUnchanged(baseline,valid,'Valid tenant fixture');

    // Canonical 18-migration FKs verify referenced ID exists, not that
    // it belongs to the same company. These mutations must be admitted
    // by the old schema and identified by the source preflight queries.
    await tx.quotation.update({where:{id:quote.id},data:{
      customerId:b.customer.id,createdByUserId:b.user.id,
    }});
    await tx.quotationLine.update({where:{id:line.id},data:{
      productId:b.product.id,
    }});
    await tx.account.update({where:{id:a.account.id},data:{
      parentId:b.account.id,
    }});
    await tx.journalEntry.update({where:{id:journal.id},data:{
      createdById:b.user.id,postedById:b.user.id,
    }});
    await tx.journalLine.update({where:{id:journalLine.id},data:{
      accountId:b.account.id,
    }});
    await tx.accountingPeriod.update({where:{id:period.id},data:{
      closedById:b.user.id,
    }});
    await tx.companyAccountMapping.update({where:{id:mapping.id},data:{
      accountsReceivableId:b.account.id,inputTaxCreditId:b.account.id,
    }});
    await tx.expenseCategoryAccountMapping.update({where:{id:expenseMap.id},data:{
      categoryId:b.expenseCategory.id,expenseAccountId:b.account.id,
    }});
    const foreign=await snapshot(tx);
    for(const [id,columns] of Object.entries({
      Q01:['foreign_customer','foreign_creator'],
      Q02:['cross_company_product'],A01:['foreign_parent'],
      J01:['foreign_creator','foreign_poster'],J02:['cross_company_account'],
      P01:['foreign_closer'],M02:['foreign_category','foreign_account'],
    })){
      for(const column of columns)expectDelta(valid,foreign,id,column);
    }
    expectDelta(valid,foreign,'M01','foreign_account',1,'accountsReceivableId');
    expectDelta(valid,foreign,'M01','foreign_account',1,'inputTaxCreditId');
    // Still DRAFT: no false-positive posted-ledger alarms.
    for(const column of fields.J03){
      assert.equal(read(foreign,'J03',column),read(valid,'J03',column));
    }

    // Orphaned references cannot normally exist due to historical FKs.
    // Drop precisely named FKs *inside this same disposable transaction*
    // solely to introduce malformed CI data. The deliberate rollback
    // below restores every FK and discards every fictional row.
    const drops=[
      ['quotations','quotations_customerId_fkey'],
      ['quotation_lines','quotation_lines_quotationId_fkey'],
      ['quotation_lines','quotation_lines_productId_fkey'],
      ['accounts','accounts_parentId_fkey'],
      ['journal_entries','journal_entries_createdById_fkey'],
      ['journal_lines','journal_lines_journalEntryId_fkey'],
      ['journal_lines','journal_lines_accountId_fkey'],
      ['accounting_periods','accounting_periods_closedById_fkey'],
      ['company_account_mappings','company_account_mappings_ar_fkey'],
      ['expense_category_account_mappings',
        'expense_category_account_mappings_categoryId_fkey'],
      ['expense_category_account_mappings',
        'expense_category_account_mappings_expenseAccountId_fkey'],
    ];
    for(const [table,fk] of drops){
      const present=await tx.$queryRawUnsafe(
        "SELECT count(*)::integer AS n FROM pg_constraint "+
        "WHERE conrelid=$1::regclass AND conname=$2 AND contype='f'",
        'public.'+table,fk);
      assert.equal(present[0].n,1,'Expected canonical FK is missing: '+fk);
      // Trusted literal identifiers in test source, never user input.
      await tx.$executeRawUnsafe(
        'ALTER TABLE public."'+table+'" DROP CONSTRAINT "'+fk+'"');
    }
    const missing=randomUUID();
    await tx.quotation.update({where:{id:quote.id},data:{customerId:missing}});
    await tx.$executeRawUnsafe(
      'UPDATE "quotation_lines" SET "quotationId"=$1,"productId"=$1 WHERE id=$2',
      missing,line.id);
    await tx.account.update({where:{id:a.account.id},data:{parentId:missing}});
    await tx.journalEntry.update({where:{id:journal.id},data:{createdById:missing}});
    await tx.$executeRawUnsafe(
      'UPDATE "journal_lines" SET "journalEntryId"=$1,"accountId"=$1 WHERE id=$2',
      missing,journalLine.id);
    await tx.accountingPeriod.update({where:{id:period.id},data:{closedById:missing}});
    await tx.companyAccountMapping.update({where:{id:mapping.id},data:{
      accountsReceivableId:missing,
    }});
    await tx.expenseCategoryAccountMapping.update({where:{id:expenseMap.id},data:{
      categoryId:missing,expenseAccountId:missing,
    }});
    const orphan=await snapshot(tx);
    for(const [id,columns] of Object.entries({
      Q01:['missing_customer'],Q02:['orphan_quotation','orphan_product'],
      A01:['missing_parent'],J01:['missing_creator'],
      J02:['orphan_journal','orphan_account'],P01:['missing_closer'],
      M02:['missing_category','missing_account'],
    })){
      for(const column of columns)expectDelta(valid,orphan,id,column);
    }
    expectDelta(valid,orphan,'M01','missing_account',1,'accountsReceivableId');
    // Optional NULL values never imply missing references.
    assert.equal(read(orphan,'Q01','missing_converted_order'),
      read(valid,'Q01','missing_converted_order'));
    assert.equal(read(orphan,'M01','missing_account','accountsPayableId'),
      read(valid,'M01','missing_account','accountsPayableId'));
    assert.equal(read(orphan,'J03','missing_lines'),
      read(valid,'J03','missing_lines'));
    throw new Error(rollbackMarker);
  },{timeout:40000,maxWait:5000}),new RegExp(rollbackMarker));

  // Strong postcondition: no adversarial test state or dropped FKs can
  // leak into the following temporary composite-FK CI acceptance steps.
  const after=await snapshot(prisma);
  assert.deepEqual(after,baseline,
    'Committed tables must have the exact same aggregate results after rollback');
  assert.equal(await prisma.company.count({where:{id:fixtureCompanyId}}),0,
    'Fictional diagnostic company must not survive rollback');
  const fks=await prisma.$queryRawUnsafe(
    "SELECT count(*)::integer AS n FROM pg_constraint WHERE conname IN ("+
    "'quotations_customerId_fkey','quotation_lines_quotationId_fkey',"+
    "'quotation_lines_productId_fkey','accounts_parentId_fkey',"+
    "'journal_entries_createdById_fkey','journal_lines_journalEntryId_fkey',"+
    "'journal_lines_accountId_fkey','accounting_periods_closedById_fkey',"+
    "'company_account_mappings_ar_fkey',"+
    "'expense_category_account_mappings_categoryId_fkey',"+
    "'expense_category_account_mappings_expenseAccountId_fkey') AND contype='f'");
  assert.equal(fks[0].n,11,'All eleven original FKs must be restored after rollback');
  console.log('CI_SYNTHETIC_PREFLIGHT_FAULTS valid=no_false_positives foreign=detected orphan=detected rollback=restored F01=not_executed');
});


test('CI-only converted order, account cycle and source reconciliation anomalies roll back',async()=>{
  const {randomUUID}=require('node:crypto');
  const sql=extractReviewQueries(fs.readFileSync(packet,'utf8'));
  const queryIds=['Q01','A01','A02','J03','S01','S02'];
  async function snap(client){
    const s={};
    for(const id of queryIds)s[id]=(await client.$queryRawUnsafe(sql.get(id)))[0];
    return s;
  }
  const count=(s,id,key)=>Number(s[id][key]);
  function delta(before,after,id,key,n=1){
    assert.equal(count(after,id,key),count(before,id,key)+n,
      id+'.'+key+' must change by exactly '+n);
  }
  const baseline=await snap(prisma);
  const tag=randomUUID().replaceAll('-','');
  let companyId;
  const aborted='CI_STAGE2_CONVERTED_CYCLE_SOURCE_ABORT';
  await assert.rejects(()=>prisma.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4000ms'");
    const history=await tx.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM public."_prisma_migrations" '+
      'WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL');
    assert.equal(history[0].n,18);
    const role=await tx.role.create({data:{
      name:'CI_MORE_PREFLIGHT_'+tag,isSystem:false,
    }});
    async function tenant(label){
      const company=await tx.company.create({data:{
        companyCode:'CI-PRE-EXT-'+label+'-'+tag,
        name:'Fictional linked source '+label,
        country:'INDIA',currency:'INR',
      }});
      const user=await tx.user.create({data:{
        companyId:company.id,roleId:role.id,
        email:'ci-ext-'+label+'-'+tag+'@ci.invalid',
        fullName:'Fictional ledger author',passwordHash:'CI_NON_LOGIN_FIXTURE',
      }});
      const customer=await tx.customer.create({data:{
        companyId:company.id,customerCode:'EX-'+label+'-'+tag,
        name:'Fictional ledger customer',
      }});
      const order=await tx.salesOrder.create({data:{
        companyId:company.id,orderNumber:'EX-SO-'+label+'-'+tag,
        customerId:customer.id,createdByUserId:user.id,
      }});
      const invoice=await tx.salesInvoice.create({data:{
        companyId:company.id,invoiceNumber:'EX-I-'+label+'-'+tag,
        customerId:customer.id,createdByUserId:user.id,
        dueDate:new Date('2026-10-30T00:00:00.000Z'),
        status:'FINALIZED',totalAmount:'15.00',balanceAmount:'15.00',
      }});
      return {company,user,customer,order,invoice};
    }
    const a=await tenant('A'),b=await tenant('B');
    companyId=a.company.id;
    const quote=await tx.quotation.create({data:{
      companyId:a.company.id,quotationNumber:'EX-Q-'+tag,
      customerId:a.customer.id,createdByUserId:a.user.id,
      convertedSalesOrderId:a.order.id,status:'CONVERTED',
    }});
    const one=await tx.account.create({data:{
      companyId:a.company.id,code:'EX1',name:'Fictional account one',type:'ASSET',
    }});
    const two=await tx.account.create({data:{
      companyId:a.company.id,code:'EX2',name:'Fictional account two',type:'ASSET',
      parentId:one.id,
    }});
    const journal=await tx.journalEntry.create({data:{
      companyId:a.company.id,entryNumber:'EX-J-'+tag,
      entryDate:new Date('2026-10-20T00:00:00.000Z'),
      createdById:a.user.id,status:'POSTED',currency:'INR',
      description:'Fictional posted invoice source',
      totalDebit:'15.00',totalCredit:'15.00',
      sourceType:'SALES_INVOICE',sourceId:a.invoice.id,
    }});
    const debit=await tx.journalLine.create({data:{
      journalEntryId:journal.id,accountId:one.id,debit:'15.00',credit:'0.00',
    }});
    await tx.journalLine.create({data:{
      journalEntryId:journal.id,accountId:two.id,debit:'0.00',credit:'15.00',
    }});
    const payment=await tx.customerPayment.create({data:{
      companyId:a.company.id,paymentNumber:'EX-P-'+tag,
      customerId:a.customer.id,salesInvoiceId:a.invoice.id,
      createdByUserId:a.user.id,amount:'5.00',currency:'INR',
    }});
    const paymentJournal=await tx.journalEntry.create({data:{
      companyId:a.company.id,entryNumber:'EX-PJ-'+tag,
      entryDate:new Date('2026-10-20T00:00:00.000Z'),
      createdById:a.user.id,status:'POSTED',currency:'INR',
      description:'Fictional customer payment journal',
      totalDebit:'5.00',totalCredit:'5.00',
      sourceType:'CUSTOMER_PAYMENT',sourceId:payment.id,
    }});
    await tx.journalLine.create({data:{
      journalEntryId:paymentJournal.id,accountId:one.id,
      debit:'5.00',credit:'0.00',
    }});
    await tx.journalLine.create({data:{
      journalEntryId:paymentJournal.id,accountId:two.id,
      debit:'0.00',credit:'5.00',
    }});
    const valid=await snap(tx);
    for(const [id,keys] of Object.entries({
      Q01:['foreign_converted_order','missing_converted_order'],
      A02:['accounts_reaching_cycle','depth_limit_hits'],
      S01:['incomplete_source_pair','missing_source','foreign_source',
        'posted_source_amount_mismatch','posted_source_line_mismatch'],
      S02:['posted_unfinalized_sales_invoice',
        'posted_unfinalized_supplier_invoice',
        'posted_nonpositive_customer_payment',
        'posted_nonpositive_supplier_payment',
        'unknown_posted_source_type','unposted_source_journal',
        'posted_source_currency_mismatch'],
      J03:['bad_header_balance','missing_lines','header_vs_lines_mismatch'],
    })){
      for(const key of keys)delta(baseline,valid,id,key,0);
    }

    // Single-column converted-order FK does not stop a foreign tenant.
    await tx.quotation.update({where:{id:quote.id},data:{
      convertedSalesOrderId:b.order.id,
    }});
    const foreignOrder=await snap(tx);
    delta(valid,foreignOrder,'Q01','foreign_converted_order');
    delta(valid,foreignOrder,'Q01','missing_converted_order',0);
    await tx.quotation.update({where:{id:quote.id},data:{
      convertedSalesOrderId:a.order.id,
    }});

    // A valid 2-level chain becomes a 2-node cycle, which A01's
    // immediate self-parent check does NOT detect.
    await tx.account.update({where:{id:one.id},data:{parentId:two.id}});
    const cyclic=await snap(tx);
    delta(valid,cyclic,'A02','accounts_reaching_cycle',2);
    delta(valid,cyclic,'A02','depth_limit_hits',0);
    delta(valid,cyclic,'A01','self_parent',0);
    await tx.account.update({where:{id:one.id},data:{parentId:null}});
    const restored=await snap(tx);
    delta(valid,restored,'A02','accounts_reaching_cycle',0);


    // Three-level cycle: no direct self-parent, exactly three accounts
    // whose parent chain reaches a cycle, then restore the valid chain.
    const third=await tx.account.create({data:{
      companyId:a.company.id,code:'EX3',
      name:'Fictional account three',type:'ASSET',parentId:two.id,
    }});
    await tx.account.update({where:{id:one.id},data:{parentId:third.id}});
    const triCycle=await snap(tx);
    delta(valid,triCycle,'A02','accounts_reaching_cycle',3);
    delta(valid,triCycle,'A01','self_parent',0);
    await tx.account.update({where:{id:one.id},data:{parentId:null}});

    // Long but perfectly ACYCLIC path: a 34-node chain has exactly
    // two starting paths that reach the 32-link exploration boundary
    // with another parent pending. This is UNKNOWN, not a clean pass.
    let previous=null;
    for(let i=0;i<34;i++){
      const link=await tx.account.create({data:{
        companyId:a.company.id,code:'DEP'+String(i).padStart(2,'0'),
        name:'Fictional depth '+i,type:'ASSET',parentId:previous,
      }});
      previous=link.id;
    }
    const deep=await snap(tx);
    delta(valid,deep,'A02','accounts_reaching_cycle',0);
    delta(valid,deep,'A02','depth_limit_hits',2);
    console.log('CI_SYNTHETIC_DEEP_ACCOUNTS three_cycle=detected bounded_acyclic_depth=indeterminate');

    // A valid posted source points at the same-company invoice.
    // The original schema permits a foreign or missing source ID,
    // since the sourceType/sourceId polymorphic pair has no FK.
    await tx.journalEntry.update({where:{id:journal.id},data:{
      sourceId:b.invoice.id,
    }});
    const foreign=await snap(tx);
    delta(valid,foreign,'S01','foreign_source');
    delta(valid,foreign,'S01','missing_source',0);

    await tx.journalEntry.update({where:{id:journal.id},data:{
      sourceId:randomUUID(),
    }});
    const missing=await snap(tx);
    delta(valid,missing,'S01','missing_source');
    delta(valid,missing,'S01','foreign_source',0);

    await tx.journalEntry.update({where:{id:journal.id},data:{
      sourceId:null,
    }});
    const half=await snap(tx);
    delta(valid,half,'S01','incomplete_source_pair');
    await tx.journalEntry.update({where:{id:journal.id},data:{
      sourceId:a.invoice.id,
    }});

    // The source's amount must match the source journal header.
    await tx.salesInvoice.update({where:{id:a.invoice.id},data:{
      totalAmount:'17.00',
    }});
    const badSource=await snap(tx);
    delta(valid,badSource,'S01','posted_source_amount_mismatch');
    delta(valid,badSource,'S01','posted_source_line_mismatch',0);
    await tx.salesInvoice.update({where:{id:a.invoice.id},data:{
      totalAmount:'15.00',
    }});

    // The posted journal header must reconcile with the physical lines.
    await tx.journalLine.update({where:{id:debit.id},data:{
      debit:'16.00',
    }});
    const badLines=await snap(tx);
    delta(valid,badLines,'S01','posted_source_line_mismatch');
    delta(valid,badLines,'J03','header_vs_lines_mismatch');
    await tx.journalLine.update({where:{id:debit.id},data:{
      debit:'15.00',
    }});


    // Production service checks finalization before posting, but the
    // historical tables can be modified. Diagnostic S02 must catch
    // lifecycle regressions without changing finance posting policies.
    await tx.salesInvoice.update({where:{id:a.invoice.id},data:{
      status:'DRAFT',
    }});
    const draftSource=await snap(tx);
    delta(valid,draftSource,'S02','posted_unfinalized_sales_invoice');
    await tx.salesInvoice.update({where:{id:a.invoice.id},data:{
      status:'FINALIZED',
    }});

    await tx.customerPayment.update({where:{id:payment.id},data:{
      amount:'-5.00',
    }});
    const invalidPayment=await snap(tx);
    delta(valid,invalidPayment,'S02','posted_nonpositive_customer_payment');
    await tx.customerPayment.update({where:{id:payment.id},data:{
      amount:'5.00',
    }});

    await tx.salesInvoice.update({where:{id:a.invoice.id},data:{
      currency:'AED',
    }});
    const currencyDrift=await snap(tx);
    delta(valid,currencyDrift,'S02','posted_source_currency_mismatch');
    await tx.salesInvoice.update({where:{id:a.invoice.id},data:{
      currency:'INR',
    }});

    await tx.journalEntry.update({where:{id:journal.id},data:{
      sourceType:'CI_UNKNOWN_SOURCE',
    }});
    const unknownSource=await snap(tx);
    delta(valid,unknownSource,'S02','unknown_posted_source_type');
    await tx.journalEntry.update({where:{id:journal.id},data:{
      sourceType:'SALES_INVOICE',
    }});

    await tx.journalEntry.update({where:{id:journal.id},data:{
      status:'DRAFT',totalDebit:'0.00',totalCredit:'0.00',
    }});
    const unposted=await snap(tx);
    delta(valid,unposted,'S02','unposted_source_journal');
    await tx.journalEntry.update({where:{id:journal.id},data:{
      status:'POSTED',totalDebit:'15.00',totalCredit:'15.00',
    }});
    console.log('CI_SYNTHETIC_SOURCE_LIFECYCLE invalid_invoice=detected invalid_payment=detected unknown_type=detected currency=detected unposted=detected');

    // Only the review-only fault injection may drop the actual FK.
    // Rollback of this same transaction restores that DDL.
    const fk='quotations_convertedSalesOrderId_fkey';
    const fkCount=await tx.$queryRawUnsafe(
      "SELECT count(*)::integer AS n FROM pg_constraint "+
      "WHERE conrelid='public.quotations'::regclass AND conname=$1",
      fk);
    assert.equal(fkCount[0].n,1);
    await tx.$executeRawUnsafe(
      'ALTER TABLE public.quotations DROP CONSTRAINT "'+fk+'"');
    await tx.quotation.update({where:{id:quote.id},data:{
      convertedSalesOrderId:randomUUID(),
    }});
    const orphan=await snap(tx);
    delta(valid,orphan,'Q01','missing_converted_order');
    delta(valid,orphan,'Q01','foreign_converted_order',0);
    throw new Error(aborted);
  },{timeout:40000,maxWait:5000}),new RegExp(aborted));

  assert.deepEqual(await snap(prisma),baseline,
    'All posted reconciliation, cycle and conversion counters must revert');
  assert.equal(await prisma.company.count({where:{id:companyId}}),0);
  const fk=await prisma.$queryRawUnsafe(
    "SELECT count(*)::integer AS n FROM pg_constraint "+
    "WHERE conrelid='public.quotations'::regclass "+
    "AND conname='quotations_convertedSalesOrderId_fkey'");
  assert.equal(fk[0].n,1,'Converted order FK must survive atomic rollback');
  console.log('CI_SYNTHETIC_SOURCE_CYCLE converted=detected cycles=detected source=detected ledger=detected rollback=restored');
});


test('CI-only supplier invoice/payment lifecycle and ledger drift diagnostics roll back',async()=>{
  // No finance policy override or source posting call: this tests the
  // reviewed historical SELECTs, using synthetic rows only in one
  // deliberately aborted transaction at the exact localhost CI URL.
  const {randomUUID}=require('node:crypto');
  const sql=extractReviewQueries(fs.readFileSync(packet,'utf8'));
  const ids=['S01','S02','J03'];
  async function snapshot(client){
    const s={};
    for(const id of ids)s[id]=(await client.$queryRawUnsafe(sql.get(id)))[0];
    return s;
  }
  function delta(a,b,id,field,n=1){
    assert.equal(Number(b[id][field]),Number(a[id][field])+n,
      'Synthetic supplier preflight '+id+'.'+field+' delta '+n);
  }
  const baseline=await snapshot(prisma);
  const tag=randomUUID().replaceAll('-','');
  let tenantId;
  const marker='CI_SUPPLIER_HISTORY_DIAGNOSTICS_ABORT';
  await assert.rejects(()=>prisma.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4000ms'");
    const count=await tx.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM public."_prisma_migrations" '+
      'WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL');
    assert.equal(count[0].n,18,'Expected exactly 18 applied CI migrations');

    const role=await tx.role.create({data:{
      name:'CI_SUPPLIER_REVIEW_'+tag,isSystem:false,
    }});
    async function tenant(label){
      const company=await tx.company.create({data:{
        companyCode:'CI-SUP-HISTORY-'+label+'-'+tag,
        name:'Fictional supplier preflight '+label,
        country:'INDIA',currency:'INR',
      }});
      const user=await tx.user.create({data:{
        companyId:company.id,roleId:role.id,
        email:'ci-supplier-history-'+label+'-'+tag+'@ci.invalid',
        fullName:'Fictional vendor reviewer',passwordHash:'CI_NON_LOGIN_FIXTURE',
      }});
      const supplier=await tx.supplier.create({data:{
        companyId:company.id,supplierCode:'CI-V-'+label+'-'+tag,
        name:'Fictional supplier '+label,country:'INDIA',currency:'INR',
      }});
      const bill=await tx.supplierInvoice.create({data:{
        companyId:company.id,supplierId:supplier.id,createdByUserId:user.id,
        supplierInvoiceNumber:'CI-VENDOR-'+label+'-'+tag,
        internalRefNumber:'CI-BILL-'+label+'-'+tag,
        supplierInvoiceReferenceNormalized:('CI-VENDOR-'+label+'-'+tag).toUpperCase(),
        invoiceDate:new Date('2026-10-20T00:00:00.000Z'),
        dueDate:new Date('2026-10-30T00:00:00.000Z'),
        status:'FINALIZED',currency:'INR',totalAmount:'20.00',
        balanceAmount:'20.00',totalTax:'0.00',
      }});
      const payment=await tx.supplierPayment.create({data:{
        companyId:company.id,supplierId:supplier.id,
        supplierInvoiceId:bill.id,createdByUserId:user.id,
        paymentNumber:'CI-SUP-PAY-'+label+'-'+tag,
        paymentDate:new Date('2026-10-21T00:00:00.000Z'),
        amount:'6.00',currency:'INR',
      }});
      return {company,user,supplier,bill,payment};
    }
    const a=await tenant('A'),b=await tenant('B');
    tenantId=a.company.id;
    const debitAccount=await tx.account.create({data:{
      companyId:a.company.id,code:'CI_SA',name:'Fictional supplier debit',
      type:'ASSET',
    }});
    const creditAccount=await tx.account.create({data:{
      companyId:a.company.id,code:'CI_SL',name:'Fictional supplier credit',
      type:'LIABILITY',
    }});
    async function journal(suffix,sourceType,sourceId,amount){
      const j=await tx.journalEntry.create({data:{
        companyId:a.company.id,entryNumber:'CI-SH-J-'+suffix+'-'+tag,
        entryDate:new Date('2026-10-21T00:00:00.000Z'),
        createdById:a.user.id,status:'POSTED',
        currency:'INR',description:'Fictional supplier journal',
        totalDebit:amount,totalCredit:amount,sourceType,sourceId,
      }});
      const debit=await tx.journalLine.create({data:{
        journalEntryId:j.id,accountId:debitAccount.id,
        debit:amount,credit:'0.00',
      }});
      await tx.journalLine.create({data:{
        journalEntryId:j.id,accountId:creditAccount.id,
        debit:'0.00',credit:amount,
      }});
      return {entry:j,debit};
    }
    const billJournal=await journal('B','SUPPLIER_INVOICE',a.bill.id,'20.00');
    const paymentJournal=await journal('P','SUPPLIER_PAYMENT',a.payment.id,'6.00');
    const valid=await snapshot(tx);
    for(const [id,fields] of Object.entries({
      S01:['incomplete_source_pair','missing_source','foreign_source',
        'posted_source_amount_mismatch','posted_source_line_mismatch'],
      S02:['posted_unfinalized_sales_invoice',
        'posted_unfinalized_supplier_invoice',
        'posted_nonpositive_customer_payment',
        'posted_nonpositive_supplier_payment','unknown_posted_source_type',
        'unposted_source_journal','posted_source_currency_mismatch'],
      J03:['bad_header_balance','missing_lines','header_vs_lines_mismatch'],
    })){
      for(const field of fields)delta(baseline,valid,id,field,0);
    }
    // Supplier bill policy and history: a DRAFT source linked to a
    // POSTED journal must be classified for independent review.
    await tx.supplierInvoice.update({where:{id:a.bill.id},data:{
      status:'DRAFT',
    }});
    delta(valid,await snapshot(tx),'S02','posted_unfinalized_supplier_invoice');
    await tx.supplierInvoice.update({where:{id:a.bill.id},data:{
      status:'FINALIZED',
    }});

    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      amount:'0.00',
    }});
    const zeroPayment=await snapshot(tx);
    delta(valid,zeroPayment,'S02','posted_nonpositive_supplier_payment');
    delta(valid,zeroPayment,'S01','posted_source_amount_mismatch');
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      amount:'6.00',
    }});

    for(const [model,record] of [
      ['supplierInvoice',a.bill],['supplierPayment',a.payment],
    ]){
      await tx[model].update({where:{id:record.id},data:{currency:'AED'}});
      delta(valid,await snapshot(tx),'S02','posted_source_currency_mismatch');
      await tx[model].update({where:{id:record.id},data:{currency:'INR'}});
    }

    // Neither polymorphic source link has a canonical database FK:
    // wrong-tenant and missing records must be found by S01.
    for(const [j,foreignId,correctId] of [
      [billJournal.entry,b.bill.id,a.bill.id],
      [paymentJournal.entry,b.payment.id,a.payment.id],
    ]){
      await tx.journalEntry.update({where:{id:j.id},data:{
        sourceId:foreignId,
      }});
      const foreign=await snapshot(tx);
      delta(valid,foreign,'S01','foreign_source');
      delta(valid,foreign,'S01','missing_source',0);
      await tx.journalEntry.update({where:{id:j.id},data:{
        sourceId:randomUUID(),
      }});
      const missing=await snapshot(tx);
      delta(valid,missing,'S01','missing_source');
      delta(valid,missing,'S01','foreign_source',0);
      await tx.journalEntry.update({where:{id:j.id},data:{
        sourceId:correctId,
      }});
    }
    await tx.supplierInvoice.update({where:{id:a.bill.id},data:{
      totalAmount:'21.00',
    }});
    delta(valid,await snapshot(tx),'S01','posted_source_amount_mismatch');
    await tx.supplierInvoice.update({where:{id:a.bill.id},data:{
      totalAmount:'20.00',
    }});
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      amount:'7.00',
    }});
    delta(valid,await snapshot(tx),'S01','posted_source_amount_mismatch');
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      amount:'6.00',
    }});
    await tx.journalLine.update({where:{id:paymentJournal.debit.id},data:{
      debit:'7.00',
    }});
    const drift=await snapshot(tx);
    delta(valid,drift,'S01','posted_source_line_mismatch');
    delta(valid,drift,'J03','header_vs_lines_mismatch');
    await tx.journalLine.update({where:{id:paymentJournal.debit.id},data:{
      debit:'6.00',
    }});

    await tx.journalEntry.update({where:{id:billJournal.entry.id},data:{
      status:'DRAFT',totalDebit:'0.00',totalCredit:'0.00',
    }});
    delta(valid,await snapshot(tx),'S02','unposted_source_journal');
    await tx.journalEntry.update({where:{id:billJournal.entry.id},data:{
      status:'POSTED',totalDebit:'20.00',totalCredit:'20.00',
    }});
    assert.deepEqual(await snapshot(tx),valid,
      'Every supplier mutation must be independently reversible inside transaction');
    throw new Error(marker);
  },{timeout:40000,maxWait:5000}),new RegExp(marker));
  assert.deepEqual(await snapshot(prisma),baseline,
    'Supplier diagnostic rollback must restore the full aggregate baseline');
  assert.equal(await prisma.company.count({where:{id:tenantId}}),0);
  console.log('CI_SYNTHETIC_SUPPLIER_LIFECYCLE valid=no_false_positives invoice=detected payment=detected source=detected ledger=detected rollback=restored');
});


test('CI-only supplier settlement linkage and balance anomalies roll back',async()=>{
  // Historical review S03 and synthetic rows only; no posting service is
  // invoked, no real payment is allocated, no protected DB is accessed.
  const {randomUUID}=require('node:crypto');
  const sql=extractReviewQueries(fs.readFileSync(packet,'utf8'));
  async function snap(client){return (await client.$queryRawUnsafe(sql.get('S03')))[0];}
  const counters=[
    'missing_invoice','missing_supplier','foreign_invoice','foreign_supplier',
    'invoice_supplier_mismatch','payment_invoice_currency_mismatch',
    'oversettled_invoices','recorded_balance_mismatch',
    'recorded_vs_payments_mismatch',
  ];
  function delta(a,b,key,n=1){
    assert.equal(Number(b[key]),Number(a[key])+n,'Supplier S03 '+key);
  }
  const baseline=await snap(prisma);
  const tag=randomUUID().replaceAll('-','');
  let cid;
  const marker='CI_SUPPLIER_SETTLEMENT_ROLLBACK';
  await assert.rejects(()=>prisma.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4000ms'");
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    const applied=await tx.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM public."_prisma_migrations" '+
      'WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL');
    assert.equal(applied[0].n,18);
    const role=await tx.role.create({data:{
      name:'CI_SETTLEMENT_'+tag,isSystem:false,
    }});
    async function tenant(label){
      const company=await tx.company.create({data:{
        companyCode:'CI-SETTLEMENT-'+label+'-'+tag,
        name:'Synthetic settlement '+label,country:'INDIA',currency:'INR',
      }});
      const user=await tx.user.create({data:{
        companyId:company.id,roleId:role.id,
        email:'ci-settlement-'+label+'-'+tag+'@ci.invalid',
        fullName:'Synthetic vendor reviewer',passwordHash:'CI_NON_LOGIN_FIXTURE',
      }});
      const supplier=await tx.supplier.create({data:{
        companyId:company.id,supplierCode:'CI-SET-'+label+'-'+tag,
        name:'Fictional vendor',country:'INDIA',currency:'INR',
      }});
      const bill=await tx.supplierInvoice.create({data:{
        companyId:company.id,supplierId:supplier.id,createdByUserId:user.id,
        supplierInvoiceNumber:'CI-BILL-'+label+'-'+tag,
        supplierInvoiceReferenceNormalized:('CI-BILL-'+label+'-'+tag).toUpperCase(),
        internalRefNumber:'CI-BREF-'+label+'-'+tag,
        invoiceDate:new Date('2026-10-20T00:00:00.000Z'),
        dueDate:new Date('2026-10-30T00:00:00.000Z'),
        status:'PARTIALLY_PAID',currency:'INR',totalAmount:'20.00',
        paidAmount:'6.00',balanceAmount:'14.00',totalTax:'0.00',
      }});
      const payment=await tx.supplierPayment.create({data:{
        companyId:company.id,supplierId:supplier.id,
        supplierInvoiceId:bill.id,createdByUserId:user.id,
        paymentNumber:'CI-SET-PAY-'+label+'-'+tag,
        amount:'6.00',currency:'INR',
      }});
      return {company,user,supplier,bill,payment};
    }
    const a=await tenant('A'),b=await tenant('B');
    cid=a.company.id;
    const valid=await snap(tx);
    for(const key of counters)delta(baseline,valid,key,0);
    // FK membership alone permits changing to a foreign invoice.
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      supplierInvoiceId:b.bill.id,
    }});
    const foreign=await snap(tx);
    delta(valid,foreign,'foreign_invoice');
    delta(valid,foreign,'invoice_supplier_mismatch');
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      supplierInvoiceId:a.bill.id,
    }});
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      supplierId:b.supplier.id,
    }});
    const supplier=await snap(tx);
    delta(valid,supplier,'foreign_supplier');
    delta(valid,supplier,'invoice_supplier_mismatch');
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      supplierId:a.supplier.id,
    }});
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      currency:'AED',
    }});
    delta(valid,await snap(tx),'payment_invoice_currency_mismatch');
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      currency:'INR',
    }});
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      amount:'21.00',
    }});
    delta(valid,await snap(tx),'oversettled_invoices');
    await tx.supplierPayment.update({where:{id:a.payment.id},data:{
      amount:'6.00',
    }});
    await tx.supplierInvoice.update({where:{id:a.bill.id},data:{
      paidAmount:'7.00',
    }});
    const balance=await snap(tx);
    delta(valid,balance,'recorded_balance_mismatch');
    delta(valid,balance,'recorded_vs_payments_mismatch');
    await tx.supplierInvoice.update({where:{id:a.bill.id},data:{
      paidAmount:'6.00',
    }});
    assert.deepEqual(await snap(tx),valid,
      'Supplier settlement faults must restore exact valid counters');
    throw new Error(marker);
  },{timeout:40000,maxWait:5000}),new RegExp(marker));
  assert.deepEqual(await snap(prisma),baseline,
    'Rollback must restore exact settlement aggregate baseline');
  assert.equal(await prisma.company.count({where:{id:cid}}),0);
  console.log('CI_SYNTHETIC_SUPPLIER_SETTLEMENT valid=no_false_positives foreign=detected currency=detected oversettled=detected balances=detected rollback=restored');
});


test('CI-only split supplier payments and unsupported reversal markers remain visible',async()=>{
  // A true reversal/refund workflow does NOT exist in the canonical
  // SupplierPayment model; these are aggregate diagnostic signals only.
  // All examples reside in one uncommitted synthetic transaction.
  const {randomUUID}=require('node:crypto');
  const sql=extractReviewQueries(fs.readFileSync(packet,'utf8'));
  const baseline=(await prisma.$queryRawUnsafe(sql.get('S04')))[0];
  const baselineS03=(await prisma.$queryRawUnsafe(sql.get('S03')))[0];
  const tag=randomUUID().replaceAll('-','');
  let companyId;
  function delta(a,b,key,count){
    assert.equal(Number(b[key]),Number(a[key])+count,'S04 '+key);
  }
  const abort='CI_SUPPLIER_REVERSAL_SIGNALS_ROLLBACK';
  await assert.rejects(()=>prisma.$transaction(async tx=>{
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '500ms'");
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '4000ms'");
    const applied=await tx.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM public."_prisma_migrations" '+
      'WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL');
    assert.equal(applied[0].n,18);
    const role=await tx.role.create({data:{
      name:'CI_REVERSAL_'+tag,isSystem:false,
    }});
    const company=await tx.company.create({data:{
      companyCode:'CI-REVERSAL-'+tag,name:'Fictional split supplier settlement',
      country:'INDIA',currency:'INR',
    }});
    companyId=company.id;
    const actor=await tx.user.create({data:{
      companyId,roleId:role.id,
      email:'ci-reversal-'+tag+'@ci.invalid',
      fullName:'Fictional operator',passwordHash:'CI_NON_LOGIN_FIXTURE',
    }});
    const supplier=await tx.supplier.create({data:{
      companyId,supplierCode:'RV-'+tag,name:'Fictional supplier',
      country:'INDIA',currency:'INR',
    }});
    const invoice=await tx.supplierInvoice.create({data:{
      companyId,supplierId:supplier.id,createdByUserId:actor.id,
      supplierInvoiceNumber:'RV-BILL-'+tag,
      supplierInvoiceReferenceNormalized:('RV-BILL-'+tag).toUpperCase(),
      internalRefNumber:'RV-REF-'+tag,
      invoiceDate:new Date('2026-10-20T00:00:00.000Z'),
      dueDate:new Date('2026-10-30T00:00:00.000Z'),
      currency:'INR',status:'PARTIALLY_PAID',
      totalAmount:'20.00',paidAmount:'6.00',
      balanceAmount:'14.00',totalTax:'0.00',
    }});
    async function payment(label,amount){
      return tx.supplierPayment.create({data:{
        companyId,supplierId:supplier.id,
        supplierInvoiceId:invoice.id,createdByUserId:actor.id,
        paymentNumber:'RV-PAY-'+label+'-'+tag,amount,currency:'INR',
      }});
    }
    const a=await payment('A','4.00');
    const b=await payment('B','2.00');
    const valid=(await tx.$queryRawUnsafe(sql.get('S04')))[0];
    const s03=(await tx.$queryRawUnsafe(sql.get('S03')))[0];
    delta(baseline,valid,'split_allocation_invoices',1);
    for(const key of ['negative_reversal_like_payments','zero_payment_records',
      'payments_on_draft_or_cancelled','paid_status_amount_mismatch',
      'partial_status_amount_mismatch'])delta(baseline,valid,key,0);
    for(const key of ['oversettled_invoices','recorded_balance_mismatch',
      'recorded_vs_payments_mismatch']){
      assert.equal(Number(s03[key]),Number(baselineS03[key]),
        'Valid split payment must not create S03 anomaly '+key);
    }
    // Fake signed reversal-like row: net 0 and original S03 arithmetic
    // still consistent. S04 must prevent a false clean conclusion.
    await tx.supplierPayment.update({where:{id:a.id},data:{amount:'-2.00'}});
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      status:'FINALIZED',paidAmount:'0.00',balanceAmount:'20.00',
    }});
    const reversed=(await tx.$queryRawUnsafe(sql.get('S04')))[0];
    const net=(await tx.$queryRawUnsafe(sql.get('S03')))[0];
    delta(valid,reversed,'negative_reversal_like_payments',1);
    for(const key of ['recorded_balance_mismatch','recorded_vs_payments_mismatch',
      'oversettled_invoices'])assert.equal(Number(net[key]),Number(s03[key]),
        'S03 totals can still balance while reversal-like rows exist');
    await tx.supplierPayment.update({where:{id:a.id},data:{amount:'4.00'}});
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      status:'PARTIALLY_PAID',paidAmount:'6.00',balanceAmount:'14.00',
    }});
    await tx.supplierPayment.update({where:{id:b.id},data:{amount:'0.00'}});
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      paidAmount:'4.00',balanceAmount:'16.00',
    }});
    delta(valid,(await tx.$queryRawUnsafe(sql.get('S04')))[0],
      'zero_payment_records',1);
    await tx.supplierPayment.update({where:{id:b.id},data:{amount:'2.00'}});
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      paidAmount:'6.00',balanceAmount:'14.00',
    }});

    for(const status of ['DRAFT','CANCELLED']){
      await tx.supplierInvoice.update({where:{id:invoice.id},data:{status}});
      delta(valid,(await tx.$queryRawUnsafe(sql.get('S04')))[0],
        'payments_on_draft_or_cancelled',1);
    }
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      status:'PAID',
    }});
    delta(valid,(await tx.$queryRawUnsafe(sql.get('S04')))[0],
      'paid_status_amount_mismatch',1);
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      status:'PARTIALLY_PAID',paidAmount:'0.00',balanceAmount:'20.00',
    }});
    delta(valid,(await tx.$queryRawUnsafe(sql.get('S04')))[0],
      'partial_status_amount_mismatch',1);
    await tx.supplierInvoice.update({where:{id:invoice.id},data:{
      status:'PARTIALLY_PAID',paidAmount:'6.00',balanceAmount:'14.00',
    }});
    assert.deepEqual((await tx.$queryRawUnsafe(sql.get('S04')))[0],valid);
    throw new Error(abort);
  },{timeout:40000,maxWait:5000}),new RegExp(abort));
  assert.deepEqual((await prisma.$queryRawUnsafe(sql.get('S04')))[0],baseline,
    'All reversal-signalling synthetic records rolled back');
  assert.equal(await prisma.company.count({where:{id:companyId}}),0);
  console.log('CI_SYNTHETIC_ALLOCATION_REVERSAL split=valid negative=flagged zero=flagged draft=flagged paid=flagged rollback=restored');
});
