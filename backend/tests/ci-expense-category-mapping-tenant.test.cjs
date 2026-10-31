'use strict';
// Disposable GitHub Actions PostgreSQL only. Temporary DDL / fictional records.
// NO protected browser, hosted DB, finance policy, Prisma or migration changes.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE, 'true');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
const db = new URL(process.env.TEST_DATABASE_URL);
assert.equal(db.protocol, 'postgresql:');
assert.equal(db.hostname, '127.0.0.1');
assert.equal(db.port, '55432');
assert.equal(db.pathname, '/jaazex_erp_test_ci_acceptance');
assert.equal(db.username, 'jaazex_test');
assert.equal(db.searchParams.get('schema'), 'public');
require('../dist/config/test-database').assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);

const { prisma } = require('../dist/config/database');
after(async () => prisma.$disconnect());
const isFkError = e => e?.code === 'P2003' || e?.meta?.code === '23503' ||
  /foreign key constraint|23503/i.test(String(e?.meta?.message || e?.message));

const mismatchSQL = {
  category: 'SELECT count(*)::integer AS n FROM "expense_category_account_mappings" m ' +
    'JOIN "expense_categories" c ON c.id=m."categoryId" ' +
    'WHERE c."companyId"<>m."companyId"',
  account: 'SELECT count(*)::integer AS n FROM "expense_category_account_mappings" m ' +
    'JOIN "accounts" a ON a.id=m."expenseAccountId" ' +
    'WHERE a."companyId"<>m."companyId"',
};

async function mismatchCount(kind) {
  return (await prisma.$queryRawUnsafe(mismatchSQL[kind]))[0].n;
}

test('CI-only expense category/account mapping composite FKs reject foreign tenants', async () => {
  // Read-only preflight of existing CI records, before any test DDL.
  assert.equal(await mismatchCount('category'), 0);
  assert.equal(await mismatchCount('account'), 0);

  const keys = await prisma.$queryRawUnsafe(
    "SELECT tablename,indexname FROM pg_indexes WHERE schemaname='public' AND " +
    "((tablename='expense_categories' AND indexname='expense_categories_id_companyId_key') " +
    "OR (tablename='accounts' AND indexname='ci_acc_id_companyId_key'))");
  assert.equal(keys.length, 2, 'Missing previously migrated category or CI-only account key');

  const tag = randomUUID().replaceAll('-', '').toUpperCase();
  async function makeTenant(label) {
    const company = await prisma.company.create({ data: {
      companyCode: 'CI-EXMAP-' + label + '-' + tag,
      name: 'Fictional expense mapping tenant ' + label,
      country: 'INDIA', currency: 'INR', status: 'ACTIVE',
    } });
    const categories = [];
    const accounts = [];
    for (let index = 0; index < 2; index++) {
      categories.push(await prisma.expenseCategory.create({ data: {
        companyId: company.id,
        code: 'CIEXP_' + label + index + tag.slice(0, 10),
        name: 'Synthetic expense category ' + label + index,
        isActive: true,
      } }));
      accounts.push(await prisma.account.create({ data: {
        companyId: company.id,
        code: 'EX' + label + index + tag.slice(0, 12),
        name: 'Synthetic expense account ' + label + index,
        type: 'EXPENSE', isActive: true, isGroup: false,
      } }));
    }
    return { company, categories, accounts };
  }
  const a = await makeTenant('A');
  const b = await makeTenant('B');
  const mappingA = await prisma.expenseCategoryAccountMapping.create({ data: {
    companyId: a.company.id,
    categoryId: a.categories[0].id,
    expenseAccountId: a.accounts[0].id,
  } });
  const mappingB = await prisma.expenseCategoryAccountMapping.create({ data: {
    companyId: b.company.id,
    categoryId: b.categories[0].id,
    expenseAccountId: b.accounts[0].id,
  } });

  // Characterization: old single-column FKs accept a foreign account/category
  // even when the mapping's immutable companyId belongs to tenant A.
  // Detect and repair ONLY this fictional CI row before DDL.
  await prisma.$executeRawUnsafe(
    'UPDATE "expense_category_account_mappings" SET "expenseAccountId"=$1 WHERE id=$2',
    b.accounts[0].id, mappingA.id);
  assert.equal(await mismatchCount('account'), 1, 'Preflight must detect foreign account');
  await prisma.$executeRawUnsafe(
    'UPDATE "expense_category_account_mappings" SET "expenseAccountId"=$1 WHERE id=$2',
    a.accounts[0].id, mappingA.id);
  assert.equal(await mismatchCount('account'), 0);

  await prisma.$executeRawUnsafe(
    'UPDATE "expense_category_account_mappings" SET "categoryId"=$1 WHERE id=$2',
    b.categories[0].id, mappingA.id);
  assert.equal(await mismatchCount('category'), 1, 'Preflight must detect foreign category');
  await prisma.$executeRawUnsafe(
    'UPDATE "expense_category_account_mappings" SET "categoryId"=$1 WHERE id=$2',
    a.categories[0].id, mappingA.id);
  assert.equal(await mismatchCount('category'), 0);

  // Candidate composite FKs preserve existing category CASCADE and
  // expense-account RESTRICT delete policies. ONLY on disposable CI DB.
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "expense_category_account_mappings" ADD CONSTRAINT ' +
    '"ci_exp_map_category_tenant_fkey" FOREIGN KEY ("categoryId","companyId") ' +
    'REFERENCES "expense_categories"("id","companyId") ' +
    'ON DELETE CASCADE ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "expense_category_account_mappings" VALIDATE CONSTRAINT ' +
    '"ci_exp_map_category_tenant_fkey"');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "expense_category_account_mappings" ADD CONSTRAINT ' +
    '"ci_exp_map_account_tenant_fkey" FOREIGN KEY ("expenseAccountId","companyId") ' +
    'REFERENCES "accounts"("id","companyId") ' +
    'ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "expense_category_account_mappings" VALIDATE CONSTRAINT ' +
    '"ci_exp_map_account_tenant_fkey"');

  const constraints = await prisma.$queryRawUnsafe(
    "SELECT conname, convalidated FROM pg_constraint WHERE conname IN " +
    "('ci_exp_map_category_tenant_fkey', 'ci_exp_map_account_tenant_fkey')");
  assert.equal(constraints.length, 2);
  assert(constraints.every(row => row.convalidated === true));

  // PostgreSQL-level denial, bypassing service-level tenant validation.
  for (const [sql, values, label] of [
    ['UPDATE "expense_category_account_mappings" SET "categoryId"=$1 WHERE id=$2',
      [b.categories[1].id, mappingA.id], 'foreign category'],
    ['UPDATE "expense_category_account_mappings" SET "expenseAccountId"=$1 WHERE id=$2',
      [b.accounts[1].id, mappingA.id], 'foreign expense account'],
    ['UPDATE "expense_category_account_mappings" SET "companyId"=$1 WHERE id=$2',
      [b.company.id, mappingA.id], 'mapping company reassignment'],
  ]) {
    await assert.rejects(() => prisma.$executeRawUnsafe(sql, ...values),
      isFkError, label + ' must be rejected by PostgreSQL');
  }
  let stored = await prisma.expenseCategoryAccountMapping.findUniqueOrThrow({
    where: { id: mappingA.id },
  });
  assert.equal(stored.companyId, a.company.id);
  assert.equal(stored.categoryId, a.categories[0].id);
  assert.equal(stored.expenseAccountId, a.accounts[0].id);

  // Both normal same-tenant updates succeed.
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "expense_category_account_mappings" SET "expenseAccountId"=$1 WHERE id=$2',
    a.accounts[1].id, mappingA.id), 1);
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "expense_category_account_mappings" SET "categoryId"=$1 WHERE id=$2',
    a.categories[1].id, mappingA.id), 1);
  stored = await prisma.expenseCategoryAccountMapping.findUniqueOrThrow({
    where: { id: mappingA.id },
  });
  assert.equal(stored.companyId, a.company.id);
  assert.equal(stored.categoryId, a.categories[1].id);
  assert.equal(stored.expenseAccountId, a.accounts[1].id);

  // Referenced account must be RESTRICTed; deleting a category must
  // CASCADE only its own mapping, never the other tenant's mapping.
  await assert.rejects(
    () => prisma.$executeRawUnsafe('DELETE FROM "accounts" WHERE id=$1', a.accounts[1].id),
    isFkError, 'Mapped expense account must remain protected');
  await prisma.expenseCategory.delete({ where: { id: a.categories[1].id } });
  assert.equal(await prisma.expenseCategoryAccountMapping.count({
    where: { id: mappingA.id },
  }), 0);
  const savedB = await prisma.expenseCategoryAccountMapping.findUniqueOrThrow({
    where: { id: mappingB.id },
  });
  assert.equal(savedB.companyId, b.company.id);
  assert.equal(savedB.categoryId, b.categories[0].id);
  assert.equal(savedB.expenseAccountId, b.accounts[0].id);
  assert.equal(await prisma.account.count({ where: { id: a.accounts[1].id } }), 1);
  assert.equal(await prisma.journalEntry.count({
    where: { companyId: { in: [a.company.id,b.company.id] } },
  }), 0);
  assert.equal(await prisma.auditLog.count({
    where: { companyId: { in: [a.company.id,b.company.id] } },
  }), 0);
  // These FKs are not a finance approval or posted-expense workflow test.
});
