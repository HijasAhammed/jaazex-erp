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

test('a temporary full-project composite-line/mapping Prisma schema validates offline', () => {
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
