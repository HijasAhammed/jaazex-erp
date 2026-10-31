'use strict';
// Read-only shadow Prisma schema candidate; no database migration, generate,
// protected Stage 2 access, credentials, or rendered deployment.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE, 'true');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
const u = new URL(process.env.TEST_DATABASE_URL);
assert.equal(u.protocol, 'postgresql:');
assert.equal(u.hostname, '127.0.0.1');
assert.equal(u.port, '55432');
assert.equal(u.pathname, '/jaazex_erp_test_ci_acceptance');
assert.equal(u.username, 'jaazex_test');
assert.equal(u.searchParams.get('schema'), 'public');
require('../dist/config/test-database').assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);

function mustReplace(text, find, replace, label) {
  const occurrences = text.split(find).length - 1;
  assert.equal(occurrences, 1, label + ' changed in canonical Prisma source');
  return text.replace(find, replace);
}

function updateModel(schema, name, change) {
  const matchRe = new RegExp('(^model ' + name + ' \\{\\n)([\\s\\S]*?)(^\\})', 'm');
  const match = matchRe.exec(schema);
  assert(match, 'Model is missing: ' + name);
  return schema.slice(0, match.index) +
    match[1] + change(match[2]) + match[3] +
    schema.slice(match.index + match[0].length);
}

function addParentKey(body, name) {
  assert(!body.includes('@@unique([id, companyId])'),
    name + ' already has the proposed composite key; review required');
  return mustReplace(body, '  @@map("', '  @@unique([id, companyId])\n  @@map("',
    name + ' map anchor');
}

function changeOneRelation(body, oldFields, newFields, label) {
  return mustReplace(body, oldFields, newFields, label);
}

test('canonical Prisma + service writer inventory makes current rollout blockers visible', () => {
  const schema = fs.readFileSync('backend/prisma/schema.prisma', 'utf8');
  const quotation = fs.readFileSync('backend/src/services/quotation.service.ts', 'utf8');
  const accounting = fs.readFileSync('backend/src/services/accounting.service.ts', 'utf8');
  for (const name of ['QuotationLine', 'JournalLine']) {
    const m = new RegExp('model ' + name + ' \\{([\\s\\S]*?)\\n\\}').exec(schema);
    assert(m, name + ' model missing');
    assert(!/^\\s+companyId\\s+String/m.test(m[1]),
      name + ' now has companyId: re-review shadow transformation');
  }
  const quoteCreates = [...quotation.matchAll(/create:\s*input\.lines\.map\(\(line, i\)\s*=>\s*\(\{/g)];
  const journalCreates = [...accounting.matchAll(/create:\s*(?:validatedLines|lines)\.map\(\(l\)\s*=>\s*\(\{/g)];
  assert.equal(quoteCreates.length, 2, 'Quotation create/update writer inventory changed');
  assert.equal(journalCreates.length, 6, 'GL manual and source-posting writer inventory changed');
  for (const [label, source, creates] of [
    ['quotation', quotation, quoteCreates], ['journal', accounting, journalCreates],
  ]) {
    for (const found of creates) {
      const block = source.slice(found.index).split('})),')[0];
      assert(!/\bcompanyId\s*[: ,]/.test(block),
        label + ' writer changed; re-review and type-check before real schema rollout');
    }
  }
});

function buildCandidateSchema() {
  let candidate = fs.readFileSync('backend/prisma/schema.prisma', 'utf8');
  for (const name of ['Quotation', 'Product', 'JournalEntry', 'Account']) {
    candidate = updateModel(candidate, name, body => addParentKey(body, name));
  }
  candidate = updateModel(candidate, 'QuotationLine', body => {
    body = mustReplace(body, '  quotationId    String\n',
      '  quotationId    String\n  companyId      String\n', 'quotation line companyId');
    body = changeOneRelation(body,
      '@relation(fields: [quotationId], references: [id], onDelete: Cascade)',
      '@relation(fields: [quotationId, companyId], references: [id, companyId], onDelete: Cascade, onUpdate: Restrict)',
      'quotation line to quotation');
    body = changeOneRelation(body,
      '@relation(fields: [productId], references: [id])',
      '@relation(fields: [productId, companyId], references: [id, companyId], onDelete: Restrict, onUpdate: Restrict)',
      'quotation line to product');
    return body;
  });
  candidate = updateModel(candidate, 'JournalLine', body => {
    body = mustReplace(body, '  journalEntryId String\n',
      '  journalEntryId String\n  companyId      String\n', 'journal line companyId');
    body = changeOneRelation(body,
      '@relation(fields: [journalEntryId], references: [id], onDelete: Cascade)',
      '@relation(fields: [journalEntryId, companyId], references: [id, companyId], onDelete: Cascade, onUpdate: Restrict)',
      'journal line to entry');
    body = changeOneRelation(body,
      '@relation(fields: [accountId], references: [id], onDelete: Restrict)',
      '@relation(fields: [accountId, companyId], references: [id, companyId], onDelete: Restrict, onUpdate: Restrict)',
      'journal line to account');
    return body;
  });
  candidate = updateModel(candidate, 'CompanyAccountMapping', body => {
    const seven = [
      'accountsReceivableId', 'salesRevenueId', 'outputTaxLiabilityId',
      'defaultBankAccountId', 'accountsPayableId', 'inputTaxCreditId',
      'inventoryClearingAccountId',
    ];
    for (const key of seven) {
      body = changeOneRelation(body,
        'fields: [' + key + '], references: [id]',
        'fields: [' + key + ', companyId], references: [id, companyId]',
        'company account mapping ' + key);
    }
    return body;
  });
  candidate = updateModel(candidate, 'ExpenseCategoryAccountMapping', body => {
    body = changeOneRelation(body,
      'fields: [categoryId], references: [id]',
      'fields: [categoryId, companyId], references: [id, companyId]',
      'expense mapping category');
    body = changeOneRelation(body,
      'fields: [expenseAccountId], references: [id]',
      'fields: [expenseAccountId, companyId], references: [id, companyId]',
      'expense mapping account');
    return body;
  });
  return candidate;
}

test('a temporary full-project composite-line/mapping Prisma schema validates offline', () => {
  const candidate = buildCandidateSchema();
  // The nullable convertedSalesOrderId relationship is deliberately
  // UNCHANGED: Prisma alone cannot prove PostgreSQL 16's column-specific
  // ON DELETE SET NULL ("convertedSalesOrderId") semantics. Manual SQL
  // and ORM introspection require separate design review.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jaazex-ci-prisma-shadow-'));
  try {
    const shadowPath = path.join(dir, 'schema.prisma');
    fs.writeFileSync(shadowPath, candidate);
    const command = path.resolve('node_modules/.bin/prisma');
    const result = execFileSync(command, ['validate', '--schema', shadowPath], {
      env: process.env, encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert.match(result, /schema.*valid|valid.*schema/i);
    console.log('Shadow Prisma candidate syntax: VALID. No migration or client generation.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('generated shadow Client type-checks candidate writes without changing app Client', () => {
  // Build a disposable full-project client, not the normal @prisma/client.
  // Source write paths and the canonical schema are never edited.
  const canonicalPath = path.resolve('backend/prisma/schema.prisma');
  const quotePath = path.resolve('backend/src/services/quotation.service.ts');
  const journalPath = path.resolve('backend/src/services/accounting.service.ts');
  const original = [canonicalPath, quotePath, journalPath].map(f => fs.readFileSync(f, 'utf8'));
  const dir = fs.mkdtempSync(path.join(path.resolve('backend'), '.ci-shadow-prisma-types-'));
  try {
    const schemaPath = path.join(dir, 'schema.prisma');
    const outputPath = path.join(dir, 'generated-client');
    const generator = '  provider = "prisma-client-js"';
    let candidate = buildCandidateSchema();
    assert.equal(candidate.split(generator).length, 2);
    candidate = candidate.replace(generator,
      generator + '\n  output = ' + JSON.stringify(outputPath.replaceAll('\\', '/')));
    fs.writeFileSync(schemaPath, candidate);
    const prismaCli = path.resolve('node_modules/.bin/prisma');
    execFileSync(prismaCli, ['generate', '--schema', schemaPath], {
      env: process.env, encoding: 'utf8', timeout: 120000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    assert(fs.existsSync(path.join(outputPath, 'index.d.ts')),
      'Shadow Prisma generate must produce its own typed Client');

    // These examples mimic the two quotation and six journal call sites,
    // but use ONLY generated candidate types. They do not execute writes.
    const typeFixture = [
      "import type { Prisma } from './generated-client';",
      "const companyId = 'CI-TYPE-COMPANY';",
      "const quotationLine = (productId: string): Prisma.QuotationLineUncheckedCreateWithoutQuotationInput => ({",
      "  productId, quantity: '1.0000', unitPrice: '10.00', lineTotal: '10.00',",
      "});",
      "const journalLine = (accountId: string): Prisma.JournalLineUncheckedCreateWithoutJournalEntryInput => ({",
      "  accountId, debit: '10.00', credit: '0.00',",
      "});",
      "// Nested child types inherit companyId from the parent composite relation.",
      "type Assert<T extends true> = T;",
      "type QuoteNestedOmitsTenant = Assert<'companyId' extends keyof Prisma.QuotationLineUncheckedCreateWithoutQuotationInput ? false : true>;",
      "type JournalNestedOmitsTenant = Assert<'companyId' extends keyof Prisma.JournalLineUncheckedCreateWithoutJournalEntryInput ? false : true>;",
      "// Top-level direct child writes must still provide their own companyId.",
      "type QuoteDirectRequiresTenant = Assert<{} extends Pick<Prisma.QuotationLineUncheckedCreateInput, 'companyId'> ? false : true>;",
      "type JournalDirectRequiresTenant = Assert<{} extends Pick<Prisma.JournalLineUncheckedCreateInput, 'companyId'> ? false : true>;",
      "const directQuotationLine: Prisma.QuotationLineUncheckedCreateInput = {",
      "  companyId, quotationId: 'Q', productId: 'P', quantity: '1.0000', unitPrice: '10.00', lineTotal: '10.00',",
      "};",
      "const directJournalLine: Prisma.JournalLineUncheckedCreateInput = {",
      "  companyId, journalEntryId: 'J', accountId: 'A', debit: '10.00', credit: '0.00',",
      "};",
      "// QuotationService.createQuotation: nested parent supplies tenant",
      "const quotationCreate: Prisma.QuotationUncheckedCreateInput = {",
      "  companyId, quotationNumber: 'CI-Q', customerId: 'C', createdByUserId: 'U',",
      "  lines: { create: [quotationLine('P')] },",
      "};",
      "// QuotationService.updateQuotation: replacement line creation",
      "const quotationUpdate: Prisma.QuotationUncheckedUpdateInput = {",
      "  lines: { create: [quotationLine('P')] },",
      "};",
      "// AccountingService.createJournalEntry: manual journal lines",
      "const manualJournal: Prisma.JournalEntryUncheckedCreateInput = {",
      "  companyId, entryNumber: 'CI-J', entryDate: new Date(), createdById: 'U',",
      "  description: 'CI manual journal', lines: { create: [journalLine('A')] },",
      "};",
      "// AccountingService.updateJournalEntry: replacement journal lines",
      "const manualUpdate: Prisma.JournalEntryUncheckedUpdateInput = {",
      "  lines: { create: [journalLine('A')] },",
      "};",
      "// Four source-to-ledger posting paths use the same generated nested type",
      "const postSalesInvoice: Prisma.JournalEntryUncheckedCreateInput = manualJournal;",
      "const postCustomerPayment: Prisma.JournalEntryUncheckedCreateInput = manualJournal;",
      "const postSupplierBill: Prisma.JournalEntryUncheckedCreateInput = manualJournal;",
      "const postSupplierPayment: Prisma.JournalEntryUncheckedCreateInput = manualJournal;",
      "void [directQuotationLine, directJournalLine, quotationCreate, quotationUpdate, manualJournal, manualUpdate,",
      "  postSalesInvoice, postCustomerPayment, postSupplierBill, postSupplierPayment];",
      "",
    ].join('\n');
    const tsFile = path.join(dir, 'typed-line-writers.ts');
    fs.writeFileSync(tsFile, typeFixture);
    const ts = require('typescript');
    const program = ts.createProgram([tsFile], {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      moduleResolution: ts.ModuleResolutionKind.Node10,
      esModuleInterop: true,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ['node'],
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    const errors = ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: () => process.cwd(),
      getCanonicalFileName: f => f,
      getNewLine: () => '\n',
    });
    assert.equal(diagnostics.length, 0,
      'Shadow generated-client nested line writer types failed:\n' + errors);
    console.log('Shadow generated Prisma Client: parent-owned nested companyId, direct-required tenant, eight writer shapes TYPE-CHECK.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    for (let i=0; i<original.length; i++) {
      assert.equal(fs.readFileSync([canonicalPath, quotePath, journalPath][i], 'utf8'),
        original[i], 'Temporary type probe must not alter canonical code');
    }
  }
});

test('runtime shadow Prisma Client persists nested child tenant from parent on disposable PostgreSQL', async () => {
  // Must run AFTER previous CI-only quotation and accounting backfills/FKs.
  // No DDL and no hosted/protected access in this step.
  const { randomUUID } = require('node:crypto');
  const { prisma } = require('../dist/config/database');
  const keys = await prisma.$queryRawUnsafe(
    "SELECT conname, convalidated FROM pg_constraint WHERE conname IN (" +
    "'ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey'," +
    "'ci_jline_journal_tenant_fkey','ci_jline_account_tenant_fkey')");
  assert.equal(keys.length, 4, 'Four preceding CI-only line composite FKs required');
  assert(keys.every(x => x.convalidated === true), 'CI-only FKs must be validated');
  const identityColumns = await prisma.$queryRawUnsafe(
    "SELECT c.relname, a.attnotnull FROM pg_attribute a " +
    "JOIN pg_class c ON c.oid=a.attrelid " +
    "WHERE c.relname IN ('quotation_lines','journal_lines') AND a.attname='companyId'");
  assert.equal(identityColumns.length, 2);
  assert(identityColumns.every(x => x.attnotnull), 'Both child company IDs must be NOT NULL');

  const canonicalPath = path.resolve('backend/prisma/schema.prisma');
  const originalSchema = fs.readFileSync(canonicalPath, 'utf8');
  const dir = fs.mkdtempSync(path.join(path.resolve('backend'), '.ci-shadow-prisma-runtime-'));
  let shadow;
  try {
    const schemaPath = path.join(dir, 'schema.prisma');
    const outputPath = path.join(dir, 'generated-client');
    const generator = '  provider = "prisma-client-js"';
    let candidate = buildCandidateSchema();
    assert.equal(candidate.split(generator).length, 2);
    candidate = candidate.replace(generator, generator + '\n  output = ' +
      JSON.stringify(outputPath.replaceAll('\\', '/')));
    fs.writeFileSync(schemaPath, candidate);
    execFileSync(path.resolve('node_modules/.bin/prisma'),
      ['generate', '--schema', schemaPath], {
        env: process.env, encoding: 'utf8', timeout: 120000,
        stdio: ['ignore','pipe','pipe'],
      });
    const { PrismaClient } = require(outputPath);
    shadow = new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL } } });
    await shadow.$connect();
    const tag = randomUUID().replaceAll('-', '').toUpperCase();
    const role = await prisma.role.create({ data: {
      name: 'CI_SHADOW_RUNTIME_' + tag, isSystem: false,
    } });
    async function fixture(which) {
      const company = await prisma.company.create({ data: {
        companyCode: 'CI-SHADOW-' + which + '-' + tag,
        name: 'Fictional nested Prisma tenant ' + which,
        country: 'INDIA', currency: 'INR', status: 'ACTIVE',
      } });
      const user = await prisma.user.create({ data: {
        companyId: company.id, roleId: role.id,
        email: 'ci-shadow-' + which + '-' + tag.toLowerCase() + '@ci.invalid',
        fullName: 'Fictional nested writer ' + which,
        passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
      } });
      const customer = await prisma.customer.create({ data: {
        companyId: company.id, customerCode: 'CI-SH-C-' + which + '-' + tag,
        name: 'Fictional nested customer ' + which, currency: 'INR', country: 'INDIA',
      } });
      const category = await prisma.productCategory.create({ data: {
        companyId: company.id, code: 'CI-SH-P', name: 'Fictional product category',
      } });
      const unit = await prisma.unitOfMeasure.create({ data: {
        companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs',
      } });
      const product = await prisma.product.create({ data: {
        companyId: company.id, categoryId: category.id, unitId: unit.id,
        sku: 'CI-SH-P-' + which + '-' + tag,
        name: 'Fictional nested product ' + which,
        currency: 'INR', productType: 'GOODS', isStockTracked: false,
      } });
      const debit = await prisma.account.create({ data: {
        companyId: company.id, code: 'SH' + which + 'D' + tag.slice(0, 14),
        name: 'Fictional debit account ' + which, type: 'ASSET', isGroup: false,
      } });
      const credit = await prisma.account.create({ data: {
        companyId: company.id, code: 'SH' + which + 'C' + tag.slice(0, 14),
        name: 'Fictional credit account ' + which, type: 'INCOME', isGroup: false,
      } });
      return { company, user, customer, product, debit, credit };
    }
    const a = await fixture('A'), b = await fixture('B');

    // Quotation creation: no child companyId; Prisma must persist its parent.
    const q = await shadow.quotation.create({ data: {
      companyId: a.company.id, quotationNumber: 'CI-SH-Q-' + tag,
      customerId: a.customer.id, createdByUserId: a.user.id,
      status: 'DRAFT', currency: 'INR', subtotal: '10.00', totalAmount: '10.00',
      lines: { create: [{
        productId: a.product.id, quantity: '1.0000',
        unitPrice: '10.00', lineTotal: '10.00',
      }] },
    }, include: { lines: true } });
    assert.equal(q.lines.length, 1);
    assert.equal(q.lines[0].companyId, a.company.id, 'Quotation nested create tenant');
    const firstQLineId = q.lines[0].id;

    // Quotation replacement mirrors the current parent-owned nested update.
    const qUpdated = await shadow.quotation.update({
      where: { id: q.id }, data: {
        subtotal: '20.00', totalAmount: '20.00',
        lines: { deleteMany: {}, create: [{
          productId: a.product.id, quantity: '2.0000',
          unitPrice: '10.00', lineTotal: '20.00',
        }] },
      }, include: { lines: true },
    });
    assert.equal(qUpdated.lines.length, 1);
    assert.notEqual(qUpdated.lines[0].id, firstQLineId);
    assert.equal(qUpdated.lines[0].companyId, a.company.id);
    assert.equal(qUpdated.lines[0].lineTotal.toFixed(2), '20.00');

    const preQuote = await prisma.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM "quotation_lines" WHERE "quotationId"=$1', q.id);
    await assert.rejects(
      () => shadow.quotation.update({ where: { id: q.id }, data: {
        lines: { create: [{
          productId: b.product.id, quantity: '1.0000',
          unitPrice: '1.00', lineTotal: '1.00',
        }] },
      } }),
      err => /P2003|23503|foreign key constraint/i.test(String(err?.code) + ' ' +
        String(err?.meta?.code) + ' ' + String(err?.meta?.message || err?.message)),
      'Cross-tenant nested product must fail');
    assert.equal((await prisma.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM "quotation_lines" WHERE "quotationId"=$1', q.id))[0].n,
    preQuote[0].n, 'Rejected quotation line must not persist');

    // Journal creation and draft replacement: amounts stay balanced.
    const journal = await shadow.journalEntry.create({ data: {
      companyId: a.company.id, entryNumber: 'CI-SH-J-' + tag,
      entryDate: new Date('2026-10-20T00:00:00.000Z'),
      status: 'DRAFT', currency: 'INR',
      description: 'Fictional nested journal for CI',
      totalDebit: '10.00', totalCredit: '10.00', createdById: a.user.id,
      lines: { create: [
        { accountId: a.debit.id, debit: '10.00', credit: '0.00' },
        { accountId: a.credit.id, debit: '0.00', credit: '10.00' },
      ] },
    }, include: { lines: true } });
    assert.equal(journal.lines.length, 2);
    assert(journal.lines.every(x => x.companyId === a.company.id));
    const originalLineIds = new Set(journal.lines.map(x => x.id));
    const changed = await shadow.journalEntry.update({ where: { id: journal.id },
      data: { totalDebit: '15.00', totalCredit: '15.00',
        lines: { deleteMany: {}, create: [
          { accountId: a.debit.id, debit: '15.00', credit: '0.00' },
          { accountId: a.credit.id, debit: '0.00', credit: '15.00' },
        ] },
      }, include: { lines: true },
    });
    assert.equal(changed.lines.length, 2);
    assert(changed.lines.every(x => x.companyId === a.company.id &&
      !originalLineIds.has(x.id)));
    assert.equal(changed.totalDebit.toFixed(2), '15.00');
    assert.equal(changed.totalCredit.toFixed(2), '15.00');

    await assert.rejects(
      () => shadow.journalEntry.update({ where: { id: journal.id }, data: {
        lines: { create: [{
          accountId: b.debit.id, debit: '1.00', credit: '0.00',
        }] },
      } }),
      err => /P2003|23503|foreign key constraint/i.test(String(err?.code) + ' ' +
        String(err?.meta?.code) + ' ' + String(err?.meta?.message || err?.message)),
      'Cross-tenant nested journal account must fail');

    const storedQ = await prisma.$queryRawUnsafe(
      'SELECT "companyId","productId","lineTotal"::text AS total FROM "quotation_lines" ' +
      'WHERE "quotationId"=$1', q.id);
    assert.equal(storedQ.length, 1);
    assert.equal(storedQ[0].companyId, a.company.id);
    assert.equal(storedQ[0].productId, a.product.id);
    assert.equal(storedQ[0].total, '20.00');
    const storedJ = await prisma.$queryRawUnsafe(
      'SELECT "companyId","accountId",debit::text AS debit,credit::text AS credit ' +
      'FROM "journal_lines" WHERE "journalEntryId"=$1', journal.id);
    assert.equal(storedJ.length, 2);
    assert(storedJ.every(x => x.companyId === a.company.id));
    assert.equal(storedJ.reduce((s,x) => s + Number(x.debit), 0), 15);
    assert.equal(storedJ.reduce((s,x) => s + Number(x.credit), 0), 15);
    assert.equal(await prisma.journalEntry.count({ where: { companyId: b.company.id } }), 0);
    assert.equal(await prisma.quotation.count({ where: { companyId: b.company.id } }), 0);
    assert.equal(await prisma.auditLog.count({
      where: { companyId: { in: [a.company.id, b.company.id] } },
    }), 0);
    console.log('Shadow Prisma parent-owned nested quotation and journal writes: PostgreSQL verified.');
  } finally {
    if (shadow) await shadow.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
    assert.equal(fs.readFileSync(canonicalPath, 'utf8'), originalSchema,
      'Canonical Prisma schema must remain unchanged');
    await prisma.$disconnect();
  }
});

test('real quotation and accounting services use candidate Prisma client safely in disposable CI', async () => {
  // Fail closed: only after prior CI-only schema and FK acceptance. This test
  // never runs migrations or modifies the canonical service/source files.
  const { randomUUID } = require('node:crypto');
  const database = require('../dist/config/database');
  const ordinary = database.prisma;
  const existing = await ordinary.$queryRawUnsafe(
    "SELECT conname,convalidated FROM pg_constraint WHERE conname IN (" +
    "'ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey'," +
    "'ci_jline_journal_tenant_fkey','ci_jline_account_tenant_fkey')");
  assert.equal(existing.length, 4);
  assert(existing.every(x => x.convalidated));
  const cols = await ordinary.$queryRawUnsafe(
    "SELECT c.relname,a.attnotnull FROM pg_attribute a " +
    "JOIN pg_class c ON c.oid=a.attrelid " +
    "WHERE c.relname IN ('quotation_lines','journal_lines') AND a.attname='companyId'");
  assert.equal(cols.length, 2);
  assert(cols.every(x => x.attnotnull));

  const canonicalFiles = [
    path.resolve('backend/prisma/schema.prisma'),
    path.resolve('backend/src/services/quotation.service.ts'),
    path.resolve('backend/src/services/accounting.service.ts'),
  ];
  const savedFiles = canonicalFiles.map(file => fs.readFileSync(file, 'utf8'));
  const dir = fs.mkdtempSync(path.join(path.resolve('backend'), '.ci-shadow-real-services-'));
  let candidate;
  try {
    const schemaPath = path.join(dir, 'schema.prisma');
    const outputPath = path.join(dir, 'generated-client');
    const gen = '  provider = "prisma-client-js"';
    const schema = buildCandidateSchema();
    assert.equal(schema.split(gen).length, 2);
    fs.writeFileSync(schemaPath, schema.replace(gen, gen + '\n  output = ' +
      JSON.stringify(outputPath.replaceAll('\\','/'))));
    execFileSync(path.resolve('node_modules/.bin/prisma'), ['generate','--schema',schemaPath], {
      env: process.env, encoding: 'utf8', timeout: 120000,
      stdio: ['ignore','pipe','pipe'],
    });
    const { PrismaClient } = require(outputPath);
    candidate = new PrismaClient({
      datasources: { db: { url: process.env.TEST_DATABASE_URL } },
      transactionOptions: { timeout: 10000 },
    });
    await candidate.$connect();

    const tag = randomUUID().replaceAll('-','').toUpperCase();
    const role = await ordinary.role.create({ data: {
      name: 'CI_REAL_SVC_ROLE_' + tag, isSystem: false,
    } });
    async function fixture(which) {
      const company = await ordinary.company.create({ data: {
        companyCode: 'CI-SVC-' + which + '-' + tag,
        name: 'Synthetic service-compatible tenant '+which,
        country: 'INDIA', currency: 'INR', status: 'ACTIVE',
      } });
      const user = await ordinary.user.create({ data: {
        companyId: company.id, roleId: role.id,
        email: 'ci-svc-'+which+'-'+tag.toLowerCase()+'@ci.invalid',
        fullName: 'Synthetic service user '+which,
        passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
      } });
      const customer = await ordinary.customer.create({ data: {
        companyId: company.id, customerCode: 'CI-SVC-C-'+which+'-'+tag,
        name: 'Fictional service customer '+which, country: 'INDIA', currency: 'INR',
        isActive: true,
      } });
      const category = await ordinary.productCategory.create({ data: {
        companyId: company.id, code: 'CISV', name: 'Synthetic catalog',
      } });
      const unit = await ordinary.unitOfMeasure.create({ data: {
        companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs',
      } });
      const product = await ordinary.product.create({ data: {
        companyId: company.id, categoryId: category.id, unitId: unit.id,
        sku: 'CI-SVC-P-'+which+'-'+tag, name: 'Synthetic service product '+which,
        currency: 'INR', productType: 'GOODS', isStockTracked: false, isActive: true,
      } });
      const debit = await ordinary.account.create({ data: {
        companyId: company.id, code: 'SV'+which+'D'+tag.slice(0,15),
        name: 'Synthetic debit '+which, type: 'ASSET', isGroup: false, isActive: true,
      } });
      const credit = await ordinary.account.create({ data: {
        companyId: company.id, code: 'SV'+which+'C'+tag.slice(0,15),
        name: 'Synthetic credit '+which, type: 'INCOME', isGroup: false, isActive: true,
      } });
      return { company, user, customer, product, debit, credit };
    }
    const a = await fixture('A'), b = await fixture('B');

    // The compiled service modules import this exact mutable database export.
    // Override ONLY in this isolated Node CI process, then restore in finally.
    assert.equal(database.prisma, ordinary);
    database.prisma = candidate;
    const { QuotationService } = require('../dist/services/quotation.service');
    const { AccountingService } = require('../dist/services/accounting.service');
    assert.equal(database.prisma, candidate);

    const qInput = {
      customerId: a.customer.id, currency: 'INR',
      lines: [{ productId: a.product.id, quantity: 1, unitPrice: 10, discountAmount: 0 }],
    };
    const q = await QuotationService.createQuotation(a.company.id, a.user.id, qInput);
    assert.equal(q.companyId, a.company.id);
    assert.equal(q.lines.length, 1);
    const qId = q.id;
    const qLine = (await ordinary.$queryRawUnsafe(
      'SELECT "companyId","lineTotal"::text AS total FROM "quotation_lines" WHERE "quotationId"=$1',qId));
    assert.equal(qLine.length, 1);
    assert.equal(qLine[0].companyId,a.company.id);
    assert.equal(qLine[0].total,'10.00');

    const q2 = await QuotationService.updateQuotation(a.company.id,a.user.id,qId,{
      lines: [{ productId: a.product.id, quantity: 2, unitPrice: 10, discountAmount: 0 }],
    });
    assert.equal(q2.lines.length,1);
    assert.equal(q2.lines[0].companyId,a.company.id);
    assert.equal(q2.totalAmount.toFixed(2),'20.00');
    const quoteAuditBefore = await ordinary.auditLog.count({
      where: { companyId:a.company.id, event: { in: ['QUOTATION_CREATED','QUOTATION_UPDATED'] } },
    });

    // Real AuditService.log, forced invalid FK inside the SAME transaction:
    // quote create and update must roll back, not commit without their audit.
    const { AuditService } = require('../dist/services/audit.service');
    const unpatchedLog=AuditService.log;
    const quoteCount=await ordinary.quotation.count({where:{companyId:a.company.id}});
    const sequenceBefore=await ordinary.tenantSequence.findUnique({
      where:{companyId_entityType:{companyId:a.company.id,entityType:'QUOTATION'}},
    });
    AuditService.log=async function(args,tx) {
      if(args.event==='QUOTATION_CREATED'||args.event==='QUOTATION_UPDATED') {
        assert(tx && tx.auditLog,'Quotation audit must share transaction');
        return unpatchedLog.call(this,{...args,userId:randomUUID()},tx);
      }
      return unpatchedLog.call(this,args,tx);
    };
    try {
      await assert.rejects(
        () => QuotationService.createQuotation(a.company.id,a.user.id,qInput),
        /P2003|foreign key constraint|Foreign key/i,
        'Failed audit FK must roll back created quotation and sequence');
      assert.equal(await ordinary.quotation.count({where:{companyId:a.company.id}}),quoteCount);
      const seqNow=await ordinary.tenantSequence.findUnique({
        where:{companyId_entityType:{companyId:a.company.id,entityType:'QUOTATION'}},
      });
      assert.equal(seqNow.lastSequence,sequenceBefore.lastSequence);
      await assert.rejects(
        () => QuotationService.updateQuotation(a.company.id,a.user.id,qId,{
          lines:[{productId:a.product.id,quantity:3,unitPrice:10,discountAmount:0}],
        }),/P2003|foreign key constraint|Foreign key/i);
      const unchanged=await candidate.quotation.findUniqueOrThrow({
        where:{id:qId},include:{lines:true},
      });
      assert.equal(unchanged.totalAmount.toFixed(2),'20.00');
      assert.equal(unchanged.lines.length,1);
      assert.equal(unchanged.lines[0].lineTotal.toFixed(2),'20.00');
      assert.equal(await ordinary.auditLog.count({
        where:{companyId:a.company.id,event:{in:['QUOTATION_CREATED','QUOTATION_UPDATED']}},
      }),quoteAuditBefore);
    } finally {
      AuditService.log=unpatchedLog;
    }


    // Foreign product is blocked by the actual service lookup, with no write.
    await assert.rejects(
      () => QuotationService.updateQuotation(a.company.id,a.user.id,qId,{
        lines:[{ productId:b.product.id,quantity:1,unitPrice:10,discountAmount:0 }],
      }), /PRODUCT_NOT_FOUND|Product/i);
    assert.equal((await candidate.quotation.findUniqueOrThrow({
      where:{id:qId},include:{lines:true},
    })).lines[0].lineTotal.toFixed(2),'20.00');

    // Force a database precision failure inside updateQuotation AFTER its
    // separate line deleteMany to test transaction rollback, not just input rejection.
    await assert.rejects(
      () => QuotationService.updateQuotation(a.company.id,a.user.id,qId,{
        lines:[{productId:a.product.id,quantity:1,unitPrice:1000000000000000,discountAmount:0}],
      }), /./s, 'Out-of-range decimal should abort quotation replacement');
    const stableQuote=await candidate.quotation.findUniqueOrThrow({
      where:{id:qId},include:{lines:true},
    });
    assert.equal(stableQuote.lines.length,1);
    assert.equal(stableQuote.lines[0].companyId,a.company.id);
    assert.equal(stableQuote.totalAmount.toFixed(2),'20.00');
    assert.equal(stableQuote.lines[0].lineTotal.toFixed(2),'20.00');
    assert.equal(await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:{in:['QUOTATION_CREATED','QUOTATION_UPDATED']}},
    }),quoteAuditBefore);

    const requestId='ci-service-idempotence-'+tag.toLowerCase();
    const journalInput={
      entryDate:'2026-10-20',description:'Synthetic manual journal for service CI',
      status:'DRAFT',requestId,
      lines:[
        {accountId:a.debit.id,debit:10,credit:0,description:'Synthetic debit'},
        {accountId:a.credit.id,debit:0,credit:10,description:'Synthetic credit'},
      ],
    };
    const j=await AccountingService.createJournalEntry(a.company.id,a.user.id,journalInput);
    assert.equal(j.companyId,a.company.id);
    assert.equal(j.lines.length,2);
    const journalId=j.id;
    const jRaw=await ordinary.$queryRawUnsafe(
      'SELECT "companyId",debit::text AS debit,credit::text AS credit FROM "journal_lines" WHERE "journalEntryId"=$1',journalId);
    assert.equal(jRaw.length,2);
    assert(jRaw.every(row=>row.companyId===a.company.id));
    const countBeforeReplay=await ordinary.journalEntry.count({where:{companyId:a.company.id}});
    const auditBeforeReplay=await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'JOURNAL_ENTRY_CREATED'},
    });
    const replay=await AccountingService.createJournalEntry(a.company.id,a.user.id,journalInput);
    assert.equal(replay.id,journalId);
    assert.equal(replay.replayed,true);
    assert.equal(await ordinary.journalEntry.count({where:{companyId:a.company.id}}),countBeforeReplay);
    assert.equal(await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'JOURNAL_ENTRY_CREATED'},
    }),auditBeforeReplay);
    await assert.rejects(() => AccountingService.createJournalEntry(
      a.company.id,a.user.id,{...journalInput,description:'Changed replay payload'},
    ),/JOURNAL_REQUEST_CONFLICT|payload/i);

    const nextLines=[
      {accountId:a.debit.id,debit:15,credit:0,description:'Replaced debit'},
      {accountId:a.credit.id,debit:0,credit:15,description:'Replaced credit'},
    ];
    const modified=await AccountingService.updateJournalEntry(
      a.company.id,a.user.id,journalId,{lines:nextLines});
    assert.equal(modified.lines.length,2);
    assert.equal(modified.totalDebit.toFixed(2),'15.00');
    assert.equal(modified.totalCredit.toFixed(2),'15.00');
    const journalAuditBefore=await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'JOURNAL_ENTRY_UPDATED'},
    });

    await assert.rejects(
      () => AccountingService.updateJournalEntry(a.company.id,a.user.id,journalId,{
        lines:[
          {accountId:a.debit.id,debit:18,credit:0,description:'X'.repeat(501)},
          {accountId:a.credit.id,debit:0,credit:18,description:'Overlimit line'},
        ],
      }), /./s, 'Oversized line description must abort delete-and-reinsert transaction');
    const stableJournal=await candidate.journalEntry.findUniqueOrThrow({
      where:{id:journalId},include:{lines:true},
    });
    assert.equal(stableJournal.status,'DRAFT');
    assert.equal(stableJournal.totalDebit.toFixed(2),'15.00');
    assert.equal(stableJournal.totalCredit.toFixed(2),'15.00');
    assert.equal(stableJournal.lines.length,2);
    assert(stableJournal.lines.every(line=>line.companyId===a.company.id));
    assert.equal(stableJournal.lines.reduce((s,line)=>s+Number(line.debit),0),15);
    assert.equal(stableJournal.lines.reduce((s,line)=>s+Number(line.credit),0),15);
    assert.equal(await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'JOURNAL_ENTRY_UPDATED'},
    }),journalAuditBefore);


    // Transaction-bound conversion audit: failure must undo the order, lines,
    // link and sequence generated before it, not just the audit write.
    const { AuditService: AuditForConversion } = require('../dist/services/audit.service');
    const originalConversionAudit = AuditForConversion.log;
    const initialOrderCount = await ordinary.salesOrder.count({
      where:{companyId:a.company.id},
    });
    const initialAuditCount = await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'QUOTATION_CONVERTED_TO_ORDER'},
    });
    const initialOrderSequence = await ordinary.tenantSequence.findUnique({
      where:{companyId_entityType:{companyId:a.company.id,entityType:'SALES_ORDER'}},
    });
    AuditForConversion.log = async function(args,tx) {
      if (args.event === 'QUOTATION_CONVERTED_TO_ORDER') {
        assert(tx && tx.auditLog,'Conversion must audit inside its transaction');
        return originalConversionAudit.call(this,{...args,userId:randomUUID()},tx);
      }
      return originalConversionAudit.call(this,args,tx);
    };
    try {
      await assert.rejects(
        () => QuotationService.convertToSalesOrder(a.company.id,a.user.id,qId),
        /P2003|foreign key constraint|Foreign key/i,
        'Failed conversion audit must roll back the sale');
    } finally {
      AuditForConversion.log = originalConversionAudit;
    }
    const quoteAfterFailedConversion = await candidate.quotation.findUniqueOrThrow({
      where:{id:qId},include:{lines:true},
    });
    assert.notEqual(quoteAfterFailedConversion.status,'CONVERTED');
    assert.equal(quoteAfterFailedConversion.convertedSalesOrderId,null);
    assert.equal(quoteAfterFailedConversion.lines.length,1);
    assert.equal(quoteAfterFailedConversion.lines[0].lineTotal.toFixed(2),'20.00');
    assert.equal(await ordinary.salesOrder.count({where:{companyId:a.company.id}}),
      initialOrderCount);
    assert.equal(await ordinary.salesOrderLine.count({
      where:{salesOrder:{companyId:a.company.id}},
    }),0);
    assert.equal(await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'QUOTATION_CONVERTED_TO_ORDER'},
    }),initialAuditCount);
    const rollbackSequence = await ordinary.tenantSequence.findUnique({
      where:{companyId_entityType:{companyId:a.company.id,entityType:'SALES_ORDER'}},
    });
    assert.equal(rollbackSequence?.lastSequence??null,
      initialOrderSequence?.lastSequence??null);
    await assert.rejects(
      () => QuotationService.convertToSalesOrder(b.company.id,b.user.id,qId),
      err=>err?.code==='QUOTATION_NOT_FOUND');
    const converted=await QuotationService.convertToSalesOrder(a.company.id,a.user.id,qId);
    assert.equal(converted.replayed,false);
    assert.equal(converted.salesOrder.companyId,a.company.id);
    assert.equal(converted.salesOrder.lines.length,1);
    assert.equal(converted.salesOrder.lines[0].productId,a.product.id);
    assert.equal(converted.salesOrder.totalAmount.toFixed(2),'20.00');
    const linked = await candidate.quotation.findUniqueOrThrow({where:{id:qId}});
    assert.equal(linked.status,'CONVERTED');
    assert.equal(linked.convertedSalesOrderId,converted.salesOrder.id);
    assert.equal(await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'QUOTATION_CONVERTED_TO_ORDER'},
    }),initialAuditCount+1);
    const generatedSequence=await ordinary.tenantSequence.findUniqueOrThrow({
      where:{companyId_entityType:{companyId:a.company.id,entityType:'SALES_ORDER'}},
    });
    const conversionReplay=await QuotationService.convertToSalesOrder(a.company.id,a.user.id,qId);
    assert.equal(conversionReplay.replayed,true);
    assert.equal(conversionReplay.salesOrder.id,converted.salesOrder.id);
    assert.equal(await ordinary.salesOrder.count({where:{companyId:a.company.id}}),
      initialOrderCount+1);
    assert.equal(await ordinary.salesOrderLine.count({
      where:{salesOrder:{companyId:a.company.id}},
    }),1);
    assert.equal(await ordinary.auditLog.count({
      where:{companyId:a.company.id,event:'QUOTATION_CONVERTED_TO_ORDER'},
    }),initialAuditCount+1);
    assert.equal((await ordinary.tenantSequence.findUniqueOrThrow({
      where:{companyId_entityType:{companyId:a.company.id,entityType:'SALES_ORDER'}},
    })).lastSequence,generatedSequence.lastSequence,'Conversion replay must not advance sequence');

    assert.equal(await ordinary.quotation.count({where:{companyId:b.company.id}}),0);
    assert.equal(await ordinary.journalEntry.count({where:{companyId:b.company.id}}),0);
    assert.equal(await ordinary.auditLog.count({where:{companyId:b.company.id}}),0);
    console.log('REAL quotation and GL service methods: tenant lines, rollback, replay verified.');
  } finally {
    database.prisma=ordinary;
    if(candidate)await candidate.$disconnect();
    fs.rmSync(dir,{recursive:true,force:true});
    for(let i=0;i<canonicalFiles.length;i++)assert.equal(
      fs.readFileSync(canonicalFiles[i],'utf8'),savedFiles[i],
      'Canonical application code must remain unchanged');
    await ordinary.$disconnect();
  }
});

test('actual source-to-ledger methods persist candidate nested tenant lines with policies intact', async () => {
  // Re-run the EXISTING full four-source CI integration suite using a
  // separately generated candidate Client injected in a subprocess only.
  const { prisma } = require('../dist/config/database');
  const q = await prisma.$queryRawUnsafe(
    "SELECT conname,convalidated FROM pg_constraint WHERE conname IN (" +
    "'ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey'," +
    "'ci_jline_journal_tenant_fkey','ci_jline_account_tenant_fkey')");
  assert.equal(q.length, 4);
  assert(q.every(x => x.convalidated));
  const originalSchema = fs.readFileSync('backend/prisma/schema.prisma','utf8');
  const canonicalQuote = fs.readFileSync('backend/src/services/quotation.service.ts','utf8');
  const dir = fs.mkdtempSync(path.join(path.resolve('backend'), '.ci-shadow-source-posting-'));
  try {
    const candidate = buildCandidateSchema();
    const outputPath = path.join(dir,'generated-client');
    const gen = '  provider = "prisma-client-js"';
    assert.equal(candidate.split(gen).length,2);
    const schemaPath = path.join(dir,'schema.prisma');
    fs.writeFileSync(schemaPath,candidate.replace(gen,
      gen+'\n  output = '+JSON.stringify(outputPath.replaceAll('\\','/'))));
    execFileSync(path.resolve('node_modules/.bin/prisma'),['generate','--schema',schemaPath],{
      env:process.env,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],
    });
    const preload = path.join(dir,'preload.cjs');
    // No checked-in code is patched. This process-local injection is evaluated
    // before the real pre-existing posting test or AccountingService loads.
    fs.writeFileSync(preload, [
      "'use strict';",
      "const assert=require('node:assert/strict');",
      "const path=require('node:path');",
      "assert.equal(process.env.GITHUB_ACTIONS,'true');",
      "assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE,'true');",
      "assert.equal(process.env.DATABASE_URL,process.env.TEST_DATABASE_URL);",
      "const u=new URL(process.env.TEST_DATABASE_URL);",
      "assert.equal(u.hostname,'127.0.0.1');assert.equal(u.port,'55432');",
      "assert.equal(u.pathname,'/jaazex_erp_test_ci_acceptance');",
      "const {PrismaClient}=require('./generated-client');",
      "const database=require(path.resolve('backend/dist/config/database'));",
      "database.prisma=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});",
    ].join('\n')+'\n');
    const sourceTypes=['SALES_INVOICE','CUSTOMER_PAYMENT','SUPPLIER_INVOICE','SUPPLIER_PAYMENT'];
    const before=await prisma.journalEntry.findMany({
      where:{sourceType:{in:sourceTypes}},select:{id:true},
    });
    const seen=new Set(before.map(j=>j.id));
    // Node's outer test runner exports NODE_TEST_CONTEXT for test workers.
    // A nested node --test MUST start clean, or it can silently do no work.
    const childEnv={...process.env};
    delete childEnv.NODE_TEST_CONTEXT;
    let out;
    try {
      out=execFileSync(process.execPath,[
        '--require',preload,'--test','--test-concurrency=1',
        'backend/tests/postgres-ledger-source-posting.test.cjs',
      ],{cwd:process.cwd(),env:childEnv,encoding:'utf8',timeout:180000,
        stdio:['ignore','pipe','pipe']});
    } catch (e) {
      // Surface only the failing test diagnostics: never dump CI env, URLs,
      // arbitrary output, tokens or full database logs.
      const output=String(e.stdout||'')+'\n'+String(e.stderr||'');
      const bad=output.split('\n').filter(line =>
        /not ok|error:|failureType|PrismaClient|AssertionError|P20[0-9]{2}|ERR_|Expected values|Actual|does not exist|# fail|Cannot read/i.test(line)
      ).slice(-24);
      throw new Error('Isolated source suite failed (selected diagnostics): '+bad.join(' | ').slice(0,3500));
    }
    assert.match(out,/# tests? 1\b|# pass 1\b/,
      'The isolated source-posting child must execute its actual test');
    assert.match(out,/# fail 0\b/,
      'The existing source-posting test must finish with zero failures');
    const after=await prisma.journalEntry.findMany({
      where:{sourceType:{in:sourceTypes}},
      select:{id:true,companyId:true,sourceType:true,status:true,totalDebit:true,totalCredit:true},
    });
    const added=after.filter(j=>!seen.has(j.id));
    assert.equal(added.length,4,'Exactly four source posting journals created');
    assert.deepEqual(added.map(j=>j.sourceType).sort(),sourceTypes.slice().sort());
    assert(added.every(j=>j.status==='POSTED' &&
      j.totalDebit.eq(j.totalCredit) && j.totalDebit.gt(0)));
    const [one,two,three,four]=added.map(j=>j.id);
    const rows=await prisma.$queryRawUnsafe(
      'SELECT j.id AS "journalId", j."companyId" AS "parentCompanyId", '+
      'l."companyId" AS "childCompanyId", l.debit::text AS debit, l.credit::text AS credit '+
      'FROM "journal_entries" j JOIN "journal_lines" l ON l."journalEntryId"=j.id '+
      'WHERE j.id IN ($1,$2,$3,$4)',one,two,three,four);
    assert.equal(rows.length,9,'Expected 3 sales + 2 customer + 2 supplier bill + 2 supplier payment lines');
    assert(rows.every(row=>row.childCompanyId===row.parentCompanyId));
    for(const journal of added){
      const ls=rows.filter(x=>x.journalId===journal.id);
      const debit=ls.reduce((sum,x)=>sum+Number(x.debit),0);
      const credit=ls.reduce((sum,x)=>sum+Number(x.credit),0);
      assert.equal(debit,credit,'Source journal must balance');
      assert.equal(debit,Number(journal.totalDebit));
    }
    console.log('Four actual source-posting methods, policy refusals, replay and 9 candidate tenant-owned lines PASS.');
  } finally {
    fs.rmSync(dir,{recursive:true,force:true});
    assert.equal(fs.readFileSync('backend/prisma/schema.prisma','utf8'),originalSchema);
    assert.equal(fs.readFileSync('backend/src/services/quotation.service.ts','utf8'),canonicalQuote);
    await prisma.$disconnect();
  }
});

test('legacy Prisma Client nested writes fail after CI-only NOT NULL cutover', async () => {
  // Reproduce mixed-version failure in the ephemeral CI DB only.
  const { randomUUID }=require('node:crypto');
  const { prisma }=require('../dist/config/database');
  try {
    const fks=await prisma.$queryRawUnsafe(
      "SELECT conname,convalidated FROM pg_constraint WHERE conname IN ("+
      "'ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey',"+
      "'ci_jline_journal_tenant_fkey','ci_jline_account_tenant_fkey')");
    assert.equal(fks.length,4);
    assert(fks.every(x=>x.convalidated));
    const cols=await prisma.$queryRawUnsafe(
      "SELECT c.relname,a.attnotnull FROM pg_attribute a "+
      "JOIN pg_class c ON c.oid=a.attrelid "+
      "WHERE c.relname IN ('quotation_lines','journal_lines') AND a.attname='companyId'");
    assert.equal(cols.length,2);
    assert(cols.every(x=>x.attnotnull));
    const tag=randomUUID().replaceAll('-','').toUpperCase();
    const role=await prisma.role.create({data:{
      name:'CI_OLD_MODEL_'+tag,isSystem:false,
    }});
    const company=await prisma.company.create({data:{
      companyCode:'CI-OLD-MODEL-'+tag,name:'Fictional old schema test',
      country:'INDIA',currency:'INR',status:'ACTIVE',
    }});
    const user=await prisma.user.create({data:{
      companyId:company.id,roleId:role.id,
      email:'ci-old-'+tag.toLowerCase()+'@ci.invalid',
      fullName:'Fictional old client user',passwordHash:'CI_NON_LOGIN_FIXTURE',status:'ACTIVE',
    }});
    const customer=await prisma.customer.create({data:{
      companyId:company.id,customerCode:'CI-OLD-C-'+tag,
      name:'Fictional old client customer',country:'INDIA',currency:'INR',
    }});
    const category=await prisma.productCategory.create({data:{
      companyId:company.id,code:'CIOLD',name:'Old client products',
    }});
    const unit=await prisma.unitOfMeasure.create({data:{
      companyId:company.id,code:'PCS',name:'Pieces',symbol:'pcs',
    }});
    const product=await prisma.product.create({data:{
      companyId:company.id,categoryId:category.id,unitId:unit.id,
      sku:'CI-OLD-P-'+tag,name:'Fictional product',currency:'INR',
      productType:'GOODS',isStockTracked:false,
    }});
    const account=await prisma.account.create({data:{
      companyId:company.id,code:'OLD'+tag.slice(0,12),
      name:'Old client account',type:'ASSET',isGroup:false,isActive:true,
    }});
    const constraintError=e=>/P2011|23502|Null constraint|null value|not-null/i
      .test(String(e?.code)+' '+String(e?.message)+' '+String(e?.meta?.message));
    await assert.rejects(()=>prisma.quotation.create({data:{
      companyId:company.id,quotationNumber:'CI-OLD-Q-'+tag,
      customerId:customer.id,createdByUserId:user.id,status:'DRAFT',
      currency:'INR',subtotal:'1.00',totalAmount:'1.00',
      lines:{create:[{productId:product.id,quantity:'1.0000',
        unitPrice:'1.00',lineTotal:'1.00'}]},
    }}),constraintError,'Old nested quotation create must fail NOT NULL');
    await assert.rejects(()=>prisma.journalEntry.create({data:{
      companyId:company.id,entryNumber:'CI-OLD-J-'+tag,
      entryDate:new Date('2026-10-20T00:00:00.000Z'),
      status:'DRAFT',currency:'INR',description:'Fictional old client journal',
      totalDebit:'1.00',totalCredit:'0.00',createdById:user.id,
      lines:{create:[{accountId:account.id,debit:'1.00',credit:'0.00'}]},
    }}),constraintError,'Old nested journal create must fail NOT NULL');
    assert.equal(await prisma.quotation.count({where:{companyId:company.id}}),0);
    assert.equal(await prisma.journalEntry.count({where:{companyId:company.id}}),0);
    assert.equal(await prisma.auditLog.count({where:{companyId:company.id}}),0);
    console.log('Old Prisma Client confirmed incompatible with child companyId NOT NULL cutover.');
  } finally {await prisma.$disconnect();}
});

test('introspect PostgreSQL column-specific nullable conversion FK into temp Prisma schema', async () => {
  // Introspection is READ-ONLY and outputs only to an ephemeral schema,
  // never to the checked-in canonical Prisma models.
  const { prisma } = require('../dist/config/database');
  const dir=fs.mkdtempSync(path.join(path.resolve('backend'),'.ci-nullable-fk-introspect-'));
  const canonical=fs.readFileSync('backend/prisma/schema.prisma','utf8');
  try {
    const fks=await prisma.$queryRawUnsafe(
      'SELECT conname, pg_get_constraintdef(oid) AS definition, confdeltype AS action '+
      'FROM pg_constraint WHERE conname=$1','ci_quote_converted_order_company_fkey');
    assert.equal(fks.length,1,'Parent FK must already have been rehearsed');
    assert.equal(fks[0].action,'n');
    assert.match(fks[0].definition,/ON DELETE SET NULL \("convertedSalesOrderId"\)/);
    const schemaPath=path.join(dir,'schema.prisma');
    fs.writeFileSync(schemaPath,
      'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n'+
      'generator client {\n  provider = "prisma-client-js"\n}\n');
    const introspected=execFileSync(path.resolve('node_modules/.bin/prisma'),
      ['db','pull','--schema',schemaPath,'--print'],{
        env:process.env,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],
      });
    assert.match(introspected,/model (?:Quotation|quotations)\s*\{/);
    assert.match(introspected,/convertedSalesOrderId/);
    // Prisma's relation notation has an onDelete action but no PostgreSQL
    // SET NULL target-column-list syntax. Do not use db push/migrate to
    // recreate this constraint without a separately verified SQL plan.
    const lines=introspected.split('\n');
    const candidate=lines.filter(l=>l.includes('convertedSalesOrderId') &&
      l.includes('@relation'));
    assert(candidate.length>=1,'Introspection must report converted-order relation');
    const relation=candidate.join('\n');
    assert.match(relation,/companyId/,'FK must have both composite scalar columns');
    assert.match(relation,/onDelete:\s*SetNull/,'Introspection must expose SET NULL action');
    console.log('Prisma introspected composite converted-order FK: '+relation.slice(0,350));
    console.log('DO NOT generate migration from this relation: Prisma lacks column-only SET NULL target notation.');
  } finally {
    fs.rmSync(dir,{recursive:true,force:true});
    assert.equal(fs.readFileSync('backend/prisma/schema.prisma','utf8'),canonical);
    await prisma.$disconnect();
  }
});


test('nullable mixed-version phase needs parent-based backfill and old-writer drain', async () => {
  // This exercises a PROPOSED compatibility phase only in exact guarded CI
  // localhost PostgreSQL, then re-enforces NOT NULL in that disposable DB.
  const {randomUUID}=require('node:crypto');
  const {prisma: old}=require('../dist/config/database');
  const originalSchema=fs.readFileSync('backend/prisma/schema.prisma','utf8');
  const dir=fs.mkdtempSync(path.join(path.resolve('backend'),'.ci-nullable-transition-'));
  let modern;
  try {
    const fks=await old.$queryRawUnsafe(
      "SELECT conname,convalidated FROM pg_constraint WHERE conname IN ("+
      "'ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey',"+
      "'ci_jline_journal_tenant_fkey','ci_jline_account_tenant_fkey')");
    assert.equal(fks.length,4);
    assert(fks.every(f=>f.convalidated));
    const gen='  provider = "prisma-client-js"';
    const candidate=buildCandidateSchema();
    assert.equal(candidate.split(gen).length,2);
    const schemaPath=path.join(dir,'schema.prisma');
    const outputPath=path.join(dir,'client');
    fs.writeFileSync(schemaPath,candidate.replace(gen,
      gen+'\n  output = '+JSON.stringify(outputPath.replaceAll('\\','/'))));
    execFileSync(path.resolve('node_modules/.bin/prisma'),
      ['generate','--schema',schemaPath],{
        env:process.env,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],
      });
    const {PrismaClient}=require(outputPath);
    modern=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
    await modern.$connect();

    const nulls=async()=>old.$queryRawUnsafe(
      'SELECT (SELECT count(*)::integer FROM "quotation_lines" WHERE "companyId" IS NULL) AS q,'+
      '(SELECT count(*)::integer FROM "journal_lines" WHERE "companyId" IS NULL) AS j');
    assert.deepEqual(nulls instanceof Function? await nulls():[],[{q:0,j:0}]);
    await old.$executeRawUnsafe('ALTER TABLE "quotation_lines" ALTER COLUMN "companyId" DROP NOT NULL');
    await old.$executeRawUnsafe('ALTER TABLE "journal_lines" ALTER COLUMN "companyId" DROP NOT NULL');

    const tag=randomUUID().replaceAll('-','').toUpperCase();
    const role=await old.role.create({data:{name:'CI_NULLABLE_ROLE_'+tag,isSystem:false}});
    const company=await old.company.create({data:{
      companyCode:'CI-NULL-A-'+tag,name:'Synthetic nullable tenant A',
      country:'INDIA',currency:'INR',status:'ACTIVE',
    }});
    const other=await old.company.create({data:{
      companyCode:'CI-NULL-B-'+tag,name:'Synthetic nullable tenant B',
      country:'INDIA',currency:'INR',status:'ACTIVE',
    }});
    const user=await old.user.create({data:{
      companyId:company.id,roleId:role.id,
      email:'ci-null-a-'+tag.toLowerCase()+'@ci.invalid',
      fullName:'Fictional nullable operator',passwordHash:'CI_NON_LOGIN_FIXTURE',status:'ACTIVE',
    }});
    const customer=await old.customer.create({data:{
      companyId:company.id,customerCode:'CI-NULL-C-'+tag,
      name:'Fictional nullable customer',country:'INDIA',currency:'INR',
    }});
    const catA=await old.productCategory.create({data:{
      companyId:company.id,code:'NUL-A',name:'Tenant A category',
    }});
    const catB=await old.productCategory.create({data:{
      companyId:other.id,code:'NUL-B',name:'Tenant B category',
    }});
    const uA=await old.unitOfMeasure.create({data:{
      companyId:company.id,code:'PCS',name:'Pieces',symbol:'pcs',
    }});
    const uB=await old.unitOfMeasure.create({data:{
      companyId:other.id,code:'PCS',name:'Pieces',symbol:'pcs',
    }});
    const prodA=await old.product.create({data:{
      companyId:company.id,categoryId:catA.id,unitId:uA.id,
      sku:'CI-NULL-P-A-'+tag,name:'Fictional A product',currency:'INR',
      productType:'GOODS',isStockTracked:false,
    }});
    const prodB=await old.product.create({data:{
      companyId:other.id,categoryId:catB.id,unitId:uB.id,
      sku:'CI-NULL-P-B-'+tag,name:'Fictional B product',currency:'INR',
      productType:'GOODS',isStockTracked:false,
    }});
    const debit=await old.account.create({data:{
      companyId:company.id,code:'NULLD'+tag.slice(0,12),
      name:'Nullable debit account',type:'ASSET',isGroup:false,
    }});
    const credit=await old.account.create({data:{
      companyId:company.id,code:'NULLC'+tag.slice(0,12),
      name:'Nullable credit account',type:'INCOME',isGroup:false,
    }});
    async function legacyQuote(product, suffix) {
      return old.quotation.create({data:{
        companyId:company.id,quotationNumber:'CI-NULL-OLD-'+suffix+'-'+tag,
        customerId:customer.id,createdByUserId:user.id,status:'DRAFT',
        currency:'INR',subtotal:'1.00',totalAmount:'1.00',
        lines:{create:[{productId:product.id,quantity:'1.0000',
          unitPrice:'1.00',lineTotal:'1.00'}]},
      }});
    }
    const oldQ=await legacyQuote(prodA,'VALID');
    const oldJ=await old.journalEntry.create({data:{
      companyId:company.id,entryNumber:'CI-NULL-OLD-J-'+tag,
      entryDate:new Date('2026-10-20T00:00:00.000Z'),
      createdById:user.id,status:'DRAFT',currency:'INR',
      description:'Synthetic old writer in nullable phase',
      totalDebit:'1.00',totalCredit:'1.00',
      lines:{create:[
        {accountId:debit.id,debit:'1.00',credit:'0.00'},
        {accountId:credit.id,debit:'0.00',credit:'1.00'},
      ]},
    }});
    assert.deepEqual(await nulls(),[{q:1,j:2}],
      'Old Client must insert NULL child tenant values while columns are nullable');

    const newQ=await modern.quotation.create({data:{
      companyId:company.id,quotationNumber:'CI-NULL-NEW-Q-'+tag,
      customerId:customer.id,createdByUserId:user.id,status:'DRAFT',
      currency:'INR',subtotal:'2.00',totalAmount:'2.00',
      lines:{create:[{productId:prodA.id,quantity:'2.0000',
        unitPrice:'1.00',lineTotal:'2.00'}]},
    },include:{lines:true}});
    assert.equal(newQ.lines[0].companyId,company.id);
    const newJ=await modern.journalEntry.create({data:{
      companyId:company.id,entryNumber:'CI-NULL-NEW-J-'+tag,
      entryDate:new Date('2026-10-20T00:00:00.000Z'),
      createdById:user.id,status:'DRAFT',currency:'INR',
      description:'Synthetic new writer in nullable phase',
      totalDebit:'2.00',totalCredit:'2.00',
      lines:{create:[
        {accountId:debit.id,debit:'2.00',credit:'0.00'},
        {accountId:credit.id,debit:'0.00',credit:'2.00'},
      ]},
    },include:{lines:true}});
    assert(newJ.lines.every(x=>x.companyId===company.id));
    assert.deepEqual(await nulls(),[{q:1,j:2}]);

    // With MATCH SIMPLE, old writes having NULL companyId may bypass
    // the composite product FK; this is why nullable rollout alone
    // is NOT tenant-isolation complete and a validation gate is required.
    const wrong=await legacyQuote(prodB,'FOREIGN');
    assert.deepEqual(await nulls(),[{q:2,j:2}]);
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "quotation_lines" l SET "companyId"=q."companyId" '+
      'FROM "quotations" q WHERE l."quotationId"=q.id AND l."companyId" IS NULL'),
      err=>/23503|P2010|foreign key/i.test(
        String(err?.meta?.code)+' '+String(err?.code)+' '+String(err?.message)),
      'Parent-based backfill must reject old foreign-product line');
    await old.quotation.delete({where:{id:wrong.id}});
    assert.deepEqual(await nulls(),[{q:1,j:2}]);

    const filledQ=await old.$executeRawUnsafe(
      'UPDATE "quotation_lines" l SET "companyId"=q."companyId" '+
      'FROM "quotations" q WHERE l."quotationId"=q.id AND l."companyId" IS NULL');
    const filledJ=await old.$executeRawUnsafe(
      'UPDATE "journal_lines" l SET "companyId"=j."companyId" '+
      'FROM "journal_entries" j WHERE l."journalEntryId"=j.id AND l."companyId" IS NULL');
    assert.equal(filledQ,1);
    assert.equal(filledJ,2);
    assert.deepEqual(await nulls(),[{q:0,j:0}]);
    const oldQlines=await modern.quotation.findUniqueOrThrow({
      where:{id:oldQ.id},include:{lines:true}});
    const oldJlines=await modern.journalEntry.findUniqueOrThrow({
      where:{id:oldJ.id},include:{lines:true}});
    assert.equal(oldQlines.lines[0].companyId,company.id);
    assert(oldJlines.lines.every(l=>l.companyId===company.id));
    await old.$executeRawUnsafe('ALTER TABLE "quotation_lines" ALTER COLUMN "companyId" SET NOT NULL');
    await old.$executeRawUnsafe('ALTER TABLE "journal_lines" ALTER COLUMN "companyId" SET NOT NULL');
    const notNull=await old.$queryRawUnsafe(
      "SELECT c.relname,a.attnotnull FROM pg_attribute a "+
      "JOIN pg_class c ON c.oid=a.attrelid "+
      "WHERE c.relname IN ('quotation_lines','journal_lines') AND a.attname='companyId'");
    assert.equal(notNull.length,2);
    assert(notNull.every(x=>x.attnotnull));

    const nullError=err=>/P2011|23502|null constraint|null value|not-null/i.test(
      String(err?.code)+' '+String(err?.message)+' '+String(err?.meta?.message));
    await assert.rejects(()=>legacyQuote(prodA,'AFTER'),nullError);
    assert.equal(await old.quotation.count({where:{companyId:company.id}}),2);
    console.log('Nullable phase: old writes create NULL; new writes own tenant; foreign old write blocks backfill; repaired rows allow NOT NULL.');
  } finally {
    if(modern)await modern.$disconnect();
    fs.rmSync(dir,{recursive:true,force:true});
    assert.equal(fs.readFileSync('backend/prisma/schema.prisma','utf8'),originalSchema);
    await old.$disconnect();
  }
});

test('CI trigger guard fills legacy child ownership and blocks foreign references', async () => {
  // Exact CI PostgreSQL guards are asserted at module load, before any DDL.
  const {randomUUID}=require('node:crypto');
  const {prisma:old}=require('../dist/config/database');
  const originalSchema=fs.readFileSync('backend/prisma/schema.prisma','utf8');
  const temp=fs.mkdtempSync(path.join(path.resolve('backend'),'.ci-legacy-trigger-'));
  let modern;
  try {
    const fks=await old.$queryRawUnsafe(
      "SELECT conname,convalidated FROM pg_constraint WHERE conname IN ("+
      "'ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey',"+
      "'ci_jline_journal_tenant_fkey','ci_jline_account_tenant_fkey')");
    assert.equal(fks.length,4,'All tested composite child FKs must exist');
    assert(fks.every(x=>x.convalidated));
    const columns=await old.$queryRawUnsafe(
      "SELECT c.relname,a.attnotnull FROM pg_attribute a JOIN pg_class c "+
      "ON c.oid=a.attrelid WHERE c.relname IN ('quotation_lines','journal_lines') "+
      "AND a.attname='companyId'");
    assert.equal(columns.length,2);
    assert(columns.every(x=>x.attnotnull),'Start after earlier hard-cutover rehearsal');
    const prior=await old.$queryRawUnsafe(
      "SELECT count(*)::integer AS n FROM pg_trigger WHERE tgname IN "+
      "('ci_legacy_quotation_line_owner','ci_legacy_journal_line_owner')");
    assert.equal(prior[0].n,0);

    // Atomic DDL ensures there is no gap between guard installation and
    // allowing NULL tenant columns. Parent rows are locked FOR KEY SHARE;
    // the existing validated composite FKs enforce product/account owners.
    const guardFunction="CREATE FUNCTION public.ci_legacy_child_tenant_guard()\nRETURNS trigger LANGUAGE plpgsql SECURITY INVOKER\nSET search_path = pg_catalog, public\nAS $ci_guard$\nDECLARE parent_company text;\nBEGIN\n  IF TG_TABLE_NAME = 'quotation_lines' THEN\n    SELECT q.\"companyId\" INTO parent_company\n      FROM public.quotations q WHERE q.id = NEW.\"quotationId\" FOR KEY SHARE;\n    IF TG_OP = 'UPDATE' AND\n       (NEW.\"quotationId\" IS DISTINCT FROM OLD.\"quotationId\" OR\n        NEW.\"companyId\" IS DISTINCT FROM OLD.\"companyId\") THEN\n      RAISE EXCEPTION 'quotation line owner cannot change' USING ERRCODE='23514';\n    END IF;\n  ELSIF TG_TABLE_NAME = 'journal_lines' THEN\n    SELECT j.\"companyId\" INTO parent_company\n      FROM public.journal_entries j WHERE j.id = NEW.\"journalEntryId\" FOR KEY SHARE;\n    IF TG_OP = 'UPDATE' AND\n       (NEW.\"journalEntryId\" IS DISTINCT FROM OLD.\"journalEntryId\" OR\n        NEW.\"companyId\" IS DISTINCT FROM OLD.\"companyId\") THEN\n      RAISE EXCEPTION 'journal line owner cannot change' USING ERRCODE='23514';\n    END IF;\n  ELSE\n    RAISE EXCEPTION 'unsupported tenant guard table' USING ERRCODE='23514';\n  END IF;\n  IF parent_company IS NULL THEN\n    RAISE EXCEPTION 'owning parent missing' USING ERRCODE='23503';\n  END IF;\n  IF NEW.\"companyId\" IS NULL THEN\n    NEW.\"companyId\" := parent_company;\n  ELSIF NEW.\"companyId\" <> parent_company THEN\n    RAISE EXCEPTION 'child tenant mismatch' USING ERRCODE='23514';\n  END IF;\n  RETURN NEW;\nEND;\n$ci_guard$;";
    await old.$transaction(async tx => {
      await tx.$executeRawUnsafe(guardFunction);
      await tx.$executeRawUnsafe(
        'CREATE TRIGGER ci_legacy_quotation_line_owner '+
        'BEFORE INSERT OR UPDATE ON "quotation_lines" FOR EACH ROW '+
        'EXECUTE FUNCTION public.ci_legacy_child_tenant_guard()');
      await tx.$executeRawUnsafe(
        'CREATE TRIGGER ci_legacy_journal_line_owner '+
        'BEFORE INSERT OR UPDATE ON "journal_lines" FOR EACH ROW '+
        'EXECUTE FUNCTION public.ci_legacy_child_tenant_guard()');
      await tx.$executeRawUnsafe(
        'ALTER TABLE "quotation_lines" ALTER COLUMN "companyId" DROP NOT NULL');
      await tx.$executeRawUnsafe(
        'ALTER TABLE "journal_lines" ALTER COLUMN "companyId" DROP NOT NULL');
    },{timeout:15000});

    // Build the alternate Client from temporary shadow schema, never
    // modifying @prisma/client or the canonical Prisma source.
    const gen='  provider = "prisma-client-js"';
    const candidate=buildCandidateSchema();
    assert.equal(candidate.split(gen).length,2);
    const clientPath=path.join(temp,'generated-client');
    const schemaPath=path.join(temp,'schema.prisma');
    fs.writeFileSync(schemaPath,candidate.replace(gen,
      gen+'\n  output = '+JSON.stringify(clientPath.replaceAll('\\','/'))));
    execFileSync(path.resolve('node_modules/.bin/prisma'),['generate','--schema',schemaPath],{
      env:process.env,encoding:'utf8',timeout:120000,stdio:['ignore','pipe','pipe'],
    });
    const {PrismaClient}=require(clientPath);
    modern=new PrismaClient({datasources:{db:{url:process.env.TEST_DATABASE_URL}}});
    await modern.$connect();

    const tag=randomUUID().replaceAll('-','').toUpperCase();
    const role=await old.role.create({data:{
      name:'CI_LEGACY_GUARD_'+tag,isSystem:false,
    }});
    async function tenant(which){
      const company=await old.company.create({data:{
        companyCode:'CI-GUARD-'+which+'-'+tag,name:'Fictional guard '+which,
        country:'INDIA',currency:'INR',status:'ACTIVE',
      }});
      const user=await old.user.create({data:{
        companyId:company.id,roleId:role.id,
        email:'ci-guard-'+which+'-'+tag.toLowerCase()+'@ci.invalid',
        fullName:'Fictional guard user '+which,
        passwordHash:'CI_NON_LOGIN_FIXTURE',status:'ACTIVE',
      }});
      const customer=await old.customer.create({data:{
        companyId:company.id,customerCode:'CI-GUARD-C-'+which+'-'+tag,
        name:'Fictional guard customer '+which,country:'INDIA',currency:'INR',
      }});
      const category=await old.productCategory.create({data:{
        companyId:company.id,code:'GRD'+which,name:'Fictional guard catalog',
      }});
      const unit=await old.unitOfMeasure.create({data:{
        companyId:company.id,code:'PCS',name:'Pieces',symbol:'pcs',
      }});
      const product=await old.product.create({data:{
        companyId:company.id,categoryId:category.id,unitId:unit.id,
        sku:'CI-GUARD-P-'+which+'-'+tag,name:'Fictional guard product',
        currency:'INR',productType:'GOODS',isStockTracked:false,
      }});
      const account=await old.account.create({data:{
        companyId:company.id,code:'GD'+which+tag.slice(0,13),
        name:'Fictional guard account',type:'ASSET',isGroup:false,
      }});
      return {company,user,customer,product,account};
    }
    const a=await tenant('A'),b=await tenant('B');
    const errForeign=e=>/P2003|P2010|23503|23514|foreign key|child tenant|owner cannot change/i
      .test(String(e?.code)+' '+String(e?.meta?.code)+' '+String(e?.message));
    async function quote(orm,tenant,prod,suffix){
      return orm.quotation.create({data:{
        companyId:tenant.company.id,quotationNumber:'CI-GUARD-Q-'+suffix+'-'+tag,
        customerId:tenant.customer.id,createdByUserId:tenant.user.id,
        status:'DRAFT',currency:'INR',subtotal:'1.00',totalAmount:'1.00',
        lines:{create:[{productId:prod.id,quantity:'1.0000',
          unitPrice:'1.00',lineTotal:'1.00'}]},
      },include:{lines:true}});
    }
    async function journal(orm,tenant,acct,suffix){
      return orm.journalEntry.create({data:{
        companyId:tenant.company.id,entryNumber:'CI-GUARD-J-'+suffix+'-'+tag,
        entryDate:new Date('2026-10-20T00:00:00.000Z'),
        createdById:tenant.user.id,status:'DRAFT',currency:'INR',
        description:'Fictional guarded manual journal',
        totalDebit:'1.00',totalCredit:'0.00',
        lines:{create:[{accountId:acct.id,debit:'1.00',credit:'0.00'}]},
      },include:{lines:true}});
    }

    const oldQ=await quote(old,a,a.product,'LEGACY');
    const oldJ=await journal(old,a,a.account,'LEGACY');
    const newQ=await quote(modern,a,a.product,'MODERN');
    const newJ=await journal(modern,a,a.account,'MODERN');
    assert.equal(newQ.lines[0].companyId,a.company.id);
    assert.equal(newJ.lines[0].companyId,a.company.id);
    const physicalQuotes=await old.$queryRawUnsafe(
      'SELECT "companyId" AS tenant FROM "quotation_lines" WHERE "quotationId" IN ($1,$2)',
      oldQ.id,newQ.id);
    const physicalJournals=await old.$queryRawUnsafe(
      'SELECT "companyId" AS tenant FROM "journal_lines" WHERE "journalEntryId" IN ($1,$2)',
      oldJ.id,newJ.id);
    assert.equal(physicalQuotes.length,2);
    assert.equal(physicalJournals.length,2);
    assert([...physicalQuotes,...physicalJournals].every(x=>x.tenant===a.company.id));
    const countNull=async()=>old.$queryRawUnsafe(
      'SELECT (SELECT count(*)::integer FROM "quotation_lines" WHERE "companyId" IS NULL) AS q,'+
      '(SELECT count(*)::integer FROM "journal_lines" WHERE "companyId" IS NULL) AS j');
    assert.deepEqual(await countNull(),[{q:0,j:0}]);
    const beforeQuote=await old.quotation.count({where:{companyId:a.company.id}});
    const beforeJournal=await old.journalEntry.count({where:{companyId:a.company.id}});

    // Nullable and guarded legacy writes must now fail cross-tenant
    // product/account references BEFORE inserting the child.
    await assert.rejects(()=>quote(old,a,b.product,'CROSS'),errForeign);
    await assert.rejects(()=>journal(old,a,b.account,'CROSS'),errForeign);
    assert.equal(await old.quotation.count({where:{companyId:a.company.id}}),beforeQuote);
    assert.equal(await old.journalEntry.count({where:{companyId:a.company.id}}),beforeJournal);

    // Direct SQL tenant tampering, blanking the owner, reparenting a line,
    // and changing a journal account to another company must fail closed.
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "quotation_lines" SET "companyId"=$1 WHERE id=$2',
      b.company.id,oldQ.lines[0].id),errForeign);
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "journal_lines" SET "companyId"=NULL WHERE id=$1',
      oldJ.lines[0].id),errForeign);
    const another=await old.quotation.create({data:{
      companyId:a.company.id,quotationNumber:'CI-GUARD-Q-PARENT-'+tag,
      customerId:a.customer.id,createdByUserId:a.user.id,status:'DRAFT',
    }});
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "quotation_lines" SET "quotationId"=$1 WHERE id=$2',
      another.id,oldQ.lines[0].id),errForeign);
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "journal_lines" SET "accountId"=$1 WHERE id=$2',
      b.account.id,oldJ.lines[0].id),errForeign);
    const stable=await modern.quotation.findUniqueOrThrow({
      where:{id:oldQ.id},include:{lines:true},
    });
    assert.equal(stable.lines.length,1);
    assert.equal(stable.lines[0].companyId,a.company.id);
    assert.equal(stable.lines[0].productId,a.product.id);
    assert.deepEqual(await countNull(),[{q:0,j:0}]);
    assert.equal(await old.auditLog.count({
      where:{companyId:{in:[a.company.id,b.company.id]}},
    }),0);


    // Multi-connection mixed-client writes under the NULLABLE phase.
    // Four valid headers should atomically create tenant-owned lines;
    // two hostile legacy headers must roll back in the same wave.
    const attempts=[
      () => quote(old,a,a.product,'PAR-OLD-Q'),
      () => quote(modern,a,a.product,'PAR-NEW-Q'),
      () => journal(old,a,a.account,'PAR-OLD-J'),
      () => journal(modern,a,a.account,'PAR-NEW-J'),
      () => quote(old,a,b.product,'PAR-BAD-Q'),
      () => journal(old,a,b.account,'PAR-BAD-J'),
    ];
    const concurrent=await Promise.allSettled(attempts.map(run=>run()));
    for (let i=0;i<4;i++) assert.equal(concurrent[i].status,'fulfilled',
      'Both Clients must write valid tenant-owned children concurrently');
    for (let i=4;i<6;i++) {
      assert.equal(concurrent[i].status,'rejected');
      assert(errForeign(concurrent[i].reason),
        'Concurrent cross-tenant old writer must be rejected by database');
    }
    const parallelQuotes=[concurrent[0].value,concurrent[1].value];
    const parallelJournals=[concurrent[2].value,concurrent[3].value];
    const parallelLines=await old.$queryRawUnsafe(
      'SELECT "companyId" AS tenant FROM "quotation_lines" '+
      'WHERE "quotationId" IN ($1,$2)',parallelQuotes[0].id,parallelQuotes[1].id);
    const parallelGL=await old.$queryRawUnsafe(
      'SELECT "companyId" AS tenant FROM "journal_lines" '+
      'WHERE "journalEntryId" IN ($1,$2)',parallelJournals[0].id,parallelJournals[1].id);
    assert.equal(parallelLines.length,2);
    assert.equal(parallelGL.length,2);
    assert([...parallelLines,...parallelGL].every(x=>x.tenant===a.company.id));
    assert.deepEqual(await countNull(),[{q:0,j:0}]);
    // The earlier reparenting test deliberately created a third
    // same-tenant quotation named "another" (without lines). Account
    // for it in header counts, without changing the original baseline.
    assert.equal(await old.quotation.count({where:{companyId:a.company.id}}),
      beforeQuote+3);
    assert.equal(await old.journalEntry.count({where:{companyId:a.company.id}}),
      beforeJournal+2);
    await old.quotation.deleteMany({
      where:{id:{in:parallelQuotes.map(x=>x.id)}},
    });
    await old.journalEntry.deleteMany({
      where:{id:{in:parallelJournals.map(x=>x.id)}},
    });
    assert.equal(await old.quotation.count({where:{companyId:a.company.id}}),
      beforeQuote+1);
    assert.equal(await old.journalEntry.count({where:{companyId:a.company.id}}),
      beforeJournal);

    // Existing children must prevent hostile parent tenant/key changes,
    // regardless of the before-insert child trigger.
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "quotations" SET "companyId"=$1 WHERE id=$2',
      b.company.id,oldQ.id),errForeign);
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "journal_entries" SET "companyId"=$1 WHERE id=$2',
      b.company.id,oldJ.id),errForeign);
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "quotations" SET id=$1 WHERE id=$2',
      randomUUID(),oldQ.id),errForeign);
    await assert.rejects(()=>old.$executeRawUnsafe(
      'UPDATE "journal_entries" SET id=$1 WHERE id=$2',
      randomUUID(),oldJ.id),errForeign);
    assert.equal((await old.quotation.findUniqueOrThrow({
      where:{id:oldQ.id},
    })).companyId,a.company.id);
    assert.equal((await old.journalEntry.findUniqueOrThrow({
      where:{id:oldJ.id},
    })).companyId,a.company.id);

    // Lock conflict proof: an independent transaction holding FOR UPDATE
    // on the parent blocks the trigger's FOR KEY SHARE until the lock is
    // released. Bound contender waits via PostgreSQL LOCAL lock_timeout.
    // No timers, sleeps, or reliance on scheduler ordering are required.
    const lockError=e=>/55P03|lock timeout|canceling statement due to lock timeout/i.test(
      String(e?.code)+' '+String(e?.meta?.code)+' '+
      String(e?.meta?.message)+' '+String(e?.message));
    async function expectBlockedByParent(parentTable,parentId,insertSql,params) {
      await old.$transaction(async holder=>{
        const locked=await holder.$queryRawUnsafe(
          'SELECT id FROM "'+parentTable+'" WHERE id=$1 FOR UPDATE',parentId);
        assert.equal(locked.length,1,'Parent row must be exclusively locked');
        let contenderError;
        try {
          await modern.$transaction(async contender=>{
            await contender.$executeRawUnsafe("SET LOCAL lock_timeout = '350ms'");
            await contender.$executeRawUnsafe(insertSql,...params);
          },{timeout:3500,maxWait:2000});
        } catch (e) {
          contenderError=e;
        }
        assert(contenderError,
          'Concurrent child insert unexpectedly completed while the parent FOR UPDATE lock was held');
        assert(lockError(contenderError),
          'Expected PostgreSQL lock timeout, got code='+
          String(contenderError.code)+' pgCode='+
          String(contenderError.meta?.code)+
          ' type='+String(contenderError.constructor?.name));
      },{timeout:6000,maxWait:2000});
    }
    const blockedQuoteLineId=randomUUID();
    await expectBlockedByParent('quotations',oldQ.id,
      'INSERT INTO "quotation_lines" '+
      '("id","quotationId","productId","quantity","unitPrice","lineTotal","companyId") '+
      'VALUES ($1,$2,$3,$4::numeric,$5::numeric,$6::numeric,$7)',
      [blockedQuoteLineId,oldQ.id,a.product.id,'1.0000','1.00','1.00',a.company.id]);
    assert.equal(await old.quotationLine.count({
      where:{id:blockedQuoteLineId},
    }),0,'Timed-out quotation child must leave no partial row');
    await old.$executeRawUnsafe(
      'INSERT INTO "quotation_lines" '+
      '("id","quotationId","productId","quantity","unitPrice","lineTotal") '+
      'VALUES ($1,$2,$3,$4::numeric,$5::numeric,$6::numeric)',
      blockedQuoteLineId,oldQ.id,a.product.id,'1.0000','1.00','1.00');
    assert.equal((await old.$queryRawUnsafe(
      'SELECT "companyId" FROM "quotation_lines" WHERE id=$1',
      blockedQuoteLineId))[0].companyId,a.company.id);
    await old.quotationLine.delete({where:{id:blockedQuoteLineId}});

    const blockedJournalLineId=randomUUID();
    await expectBlockedByParent('journal_entries',oldJ.id,
      'INSERT INTO "journal_lines" '+
      '("id","journalEntryId","accountId","debit","credit","companyId") '+
      'VALUES ($1,$2,$3,$4::numeric,$5::numeric,$6)',
      [blockedJournalLineId,oldJ.id,a.account.id,'1.00','0.00',a.company.id]);
    assert.equal(await old.journalLine.count({
      where:{id:blockedJournalLineId},
    }),0,'Timed-out GL child must leave no partial row');
    await old.$executeRawUnsafe(
      'INSERT INTO "journal_lines" '+
      '("id","journalEntryId","accountId","debit","credit") '+
      'VALUES ($1,$2,$3,$4::numeric,$5::numeric)',
      blockedJournalLineId,oldJ.id,a.account.id,'1.00','0.00');
    assert.equal((await old.$queryRawUnsafe(
      'SELECT "companyId" FROM "journal_lines" WHERE id=$1',
      blockedJournalLineId))[0].companyId,a.company.id);
    await old.journalLine.delete({where:{id:blockedJournalLineId}});
    assert.deepEqual(await countNull(),[{q:0,j:0}]);
    console.log('Legacy guard parallel old/new writers, hostile parent updates and bounded parent-lock timeout: PASS.');


    // DDL rollout lock rehearsal: CREATE TRIGGER acquires a table lock
    // incompatible with concurrent ROW EXCLUSIVE DML. A test-only probe
    // uses the already-installed guard function, never a new migration.
    const probeName='ci_probe_legacy_guard_install';
    const probeCreate='CREATE TRIGGER '+probeName+
      ' BEFORE INSERT OR UPDATE ON "quotation_lines" FOR EACH ROW '+
      'EXECUTE FUNCTION public.ci_legacy_child_tenant_guard()';
    const probeDrop='DROP TRIGGER '+probeName+' ON "quotation_lines"';
    const triggerCount=async name=>{
      const rows=await old.$queryRawUnsafe(
        'SELECT count(*)::integer AS n FROM pg_trigger '+
        'WHERE tgname=$1 AND NOT tgisinternal',name);
      return rows[0].n;
    };
    async function expectDdlTimesOutBehindWriter(sql,label){
      await old.$transaction(async holder=>{
        const changed=await holder.$executeRawUnsafe(
          'UPDATE "quotation_lines" SET "description"="description" '+
          'WHERE "id"=$1',oldQ.lines[0].id);
        assert.equal(changed,1,'Test fixture must hold a real ROW EXCLUSIVE write lock');
        let error;
        try {
          await modern.$transaction(async contender=>{
            await contender.$executeRawUnsafe("SET LOCAL lock_timeout = '350ms'");
            await contender.$executeRawUnsafe(sql);
          },{timeout:3500,maxWait:2000});
        } catch(e){error=e;}
        assert(error,label+' unexpectedly committed during concurrent DML');
        assert(lockError(error),label+' must fail with PostgreSQL 55P03, got '+
          String(error?.code)+'/'+String(error?.meta?.code));
      },{timeout:6000,maxWait:2000});
    }
    assert.equal(await triggerCount(probeName),0);
    await expectDdlTimesOutBehindWriter(probeCreate,'CREATE TRIGGER');
    assert.equal(await triggerCount(probeName),0,
      'Timed-out trigger install must not partially persist');
    await assert.rejects(()=>old.$transaction(async ddl=>{
      await ddl.$executeRawUnsafe(probeCreate);
      throw new Error('CI_INTENTIONAL_CREATE_DDL_ROLLBACK');
    },{timeout:6000}),/CI_INTENTIONAL_CREATE_DDL_ROLLBACK/);
    assert.equal(await triggerCount(probeName),0,
      'Failed rollout transaction must roll back trigger creation');
    await old.$executeRawUnsafe(probeCreate);
    assert.equal(await triggerCount(probeName),1,
      'Retry installs a trigger once writer lock is released');
    await old.$executeRawUnsafe(probeDrop);
    assert.equal(await triggerCount(probeName),0,
      'Probe cleanup must remove only the extra test trigger');
    assert.equal(await triggerCount('ci_legacy_quotation_line_owner'),1,
      'Original tenant guard must remain installed during probe');
    console.log('CI-only CREATE TRIGGER lock failure, transactional rollback and retry: PASS.');

    // Hard cutover with trigger installed still allows legacy writes.
    await old.$executeRawUnsafe(
      'ALTER TABLE "quotation_lines" ALTER COLUMN "companyId" SET NOT NULL');
    await old.$executeRawUnsafe(
      'ALTER TABLE "journal_lines" ALTER COLUMN "companyId" SET NOT NULL');
    const hardQuote=await quote(old,a,a.product,'HARD');
    const hardJournal=await journal(old,a,a.account,'HARD');
    const hardRows=await old.$queryRawUnsafe(
      'SELECT "companyId" FROM "quotation_lines" WHERE "quotationId"=$1',
      hardQuote.id);
    assert.deepEqual(hardRows,[{companyId:a.company.id}]);
    assert.equal((await old.$queryRawUnsafe(
      'SELECT "companyId" FROM "journal_lines" WHERE "journalEntryId"=$1',
      hardJournal.id))[0].companyId,a.company.id);
    await assert.rejects(()=>quote(old,a,b.product,'HARD-FOREIGN'),errForeign);


    // Removal requires an incompatible table-level lock too. A failed
    // DROP must not silently disable the guard under concurrent writes.
    const actualQuoteDrop='DROP TRIGGER ci_legacy_quotation_line_owner '+
      'ON "quotation_lines"';
    await expectDdlTimesOutBehindWriter(actualQuoteDrop,'DROP TRIGGER');
    assert.equal(await triggerCount('ci_legacy_quotation_line_owner'),1,
      'Timed-out DROP must leave the active tenant guard installed');
    assert.equal(await triggerCount('ci_legacy_journal_line_owner'),1);
    await assert.rejects(()=>old.$transaction(async ddl=>{
      await ddl.$executeRawUnsafe(actualQuoteDrop);
      throw new Error('CI_INTENTIONAL_DROP_DDL_ROLLBACK');
    },{timeout:6000}),/CI_INTENTIONAL_DROP_DDL_ROLLBACK/);
    assert.equal(await triggerCount('ci_legacy_quotation_line_owner'),1,
      'Aborted DROP transaction must restore original guard');
    const afterFailedDrop=await quote(old,a,a.product,'AFTER-FAILED-DROP');
    assert.equal((await old.$queryRawUnsafe(
      'SELECT "companyId" FROM "quotation_lines" WHERE "quotationId"=$1',
      afterFailedDrop.id))[0].companyId,a.company.id);
    await old.quotation.delete({where:{id:afterFailedDrop.id}});
    assert.deepEqual(await countNull(),[{q:0,j:0}]);
    console.log('CI-only DROP TRIGGER lock failure, transactional rollback and guard retention: PASS.');

    // Revert the CI-only guard to demonstrate legacy breakage returns
    // without it; never allow a blind app rollback after NOT NULL cutover.
    await old.$transaction(async tx => {
      await tx.$executeRawUnsafe(
        'DROP TRIGGER ci_legacy_quotation_line_owner ON "quotation_lines"');
      await tx.$executeRawUnsafe(
        'DROP TRIGGER ci_legacy_journal_line_owner ON "journal_lines"');
      await tx.$executeRawUnsafe(
        'DROP FUNCTION public.ci_legacy_child_tenant_guard()');
    },{timeout:15000});
    assert.equal(await triggerCount('ci_legacy_quotation_line_owner'),0);
    assert.equal(await triggerCount('ci_legacy_journal_line_owner'),0);
    const removedFunction=await old.$queryRawUnsafe(
      "SELECT count(*)::integer AS n FROM pg_proc WHERE proname=$1",
      'ci_legacy_child_tenant_guard');
    assert.equal(removedFunction[0].n,0,'CI-only guard function must be removed');
    await assert.rejects(()=>quote(old,a,a.product,'NO-GUARD'),
      e=>/P2011|23502|Null constraint|null value|not-null/i.test(
        String(e?.code)+' '+String(e?.message)+' '+String(e?.meta?.message)));
    assert.equal(await old.quotation.count({where:{companyId:a.company.id}}),
      beforeQuote+2);
    console.log('CI-only trigger: old and new writes owned, foreign refs refused, old hard-cutover compatibility trial PASS.');
  } finally {
    if(modern)await modern.$disconnect();
    fs.rmSync(temp,{recursive:true,force:true});
    assert.equal(fs.readFileSync('backend/prisma/schema.prisma','utf8'),
      originalSchema,'Canonical Prisma schema must not change');
    await old.$disconnect();
  }
});
