'use strict';
// GitHub-hosted disposable PostgreSQL ONLY: temporary DDL rehearsal,
// never a migration or protected browser Stage 2 operation.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
assert.equal(process.env.GITHUB_ACTIONS, 'true');
assert.equal(process.env.JAAZEX_CI_PG_ACCEPTANCE, 'true');
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.DATABASE_URL, process.env.TEST_DATABASE_URL);
const url = new URL(process.env.TEST_DATABASE_URL);
assert.equal(url.protocol, 'postgresql:');
assert.equal(url.hostname, '127.0.0.1');
assert.equal(url.port, '55432');
assert.equal(url.pathname, '/jaazex_erp_test_ci_acceptance');
assert.equal(url.username, 'jaazex_test');
assert.equal(url.searchParams.get('schema'), 'public');
require('../dist/config/test-database').assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);

const { prisma } = require('../dist/config/database');
after(async () => prisma.$disconnect());

function foreignKeyError(error) {
  return error?.code === 'P2003' || error?.meta?.code === '23503' ||
    /foreign key constraint|23503/i.test(String(error?.meta?.message || error?.message));
}
async function mismatchCount() {
  const r = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS count FROM "quotation_lines" line ' +
    'JOIN "quotations" q ON q.id=line."quotationId" ' +
    'JOIN "products" p ON p.id=line."productId" ' +
    'WHERE q."companyId"<>p."companyId"');
  return r[0].count;
}
test('CI-only line backfill and dual composite FKs protect quotation/product ownership', async () => {
  assert.equal(await mismatchCount(), 0, 'Existing CI lines must be tenant-consistent');
  const tag = randomUUID().replaceAll('-', '');
  const role = await prisma.role.create({ data: {
    name: 'CI_Q_LINE_ROLE_' + tag, isSystem: false,
  } });
  async function makeTenant(which) {
    const company = await prisma.company.create({ data: {
      companyCode: 'CI-QLINE-' + which + '-' + tag,
      name: 'Synthetic line tenant ' + which,
      country: 'INDIA', currency: 'INR', status: 'ACTIVE',
    } });
    const user = await prisma.user.create({ data: {
      companyId: company.id, roleId: role.id,
      email: 'ci-qline-' + which + '-' + tag + '@ci.invalid',
      fullName: 'Synthetic line operator ' + which,
      passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
    } });
    const customer = await prisma.customer.create({ data: {
      companyId: company.id, customerCode: 'QLINE-CUST-' + which + '-' + tag,
      name: 'Synthetic quotation customer ' + which, country: 'INDIA', currency: 'INR',
    } });
    const category = await prisma.productCategory.create({ data: {
      companyId: company.id, code: 'QLINE', name: 'Synthetic products',
    } });
    const unit = await prisma.unitOfMeasure.create({ data: {
      companyId: company.id, code: 'PCS', name: 'Pieces', symbol: 'pcs',
    } });
    async function makeProduct(n) {
      return prisma.product.create({ data: {
        companyId: company.id, categoryId: category.id, unitId: unit.id,
        sku: 'CI-QLINE-' + which + n + '-' + tag,
        name: 'Synthetic product ' + which + n,
        currency: 'INR', productType: 'GOODS', isStockTracked: false,
      } });
    }
    const first = await makeProduct('1');
    const second = await makeProduct('2');
    const quotation = await prisma.quotation.create({ data: {
      companyId: company.id, quotationNumber: 'CI-QLINE-' + which + '-' + tag,
      customerId: customer.id, createdByUserId: user.id,
      status: 'DRAFT', currency: 'INR',
      subtotal: '10.00', totalAmount: '10.00',
    } });
    return { company, first, second, quotation };
  }
  const a = await makeTenant('A');
  const b = await makeTenant('B');
  const good = await prisma.quotationLine.create({ data: {
    quotationId: a.quotation.id, productId: a.first.id,
    quantity: '1.0000', unitPrice: '10.00', lineTotal: '10.00',
  } });
  const deliberatelyBad = await prisma.quotationLine.create({ data: {
    quotationId: a.quotation.id, productId: b.first.id,
    quantity: '1.0000', unitPrice: '10.00', lineTotal: '10.00',
  } });

  // Existing single-column FKs allow this fictional mismatch.
  // Catch it and delete ONLY the synthetic invalid row BEFORE test DDL.
  assert.equal(await mismatchCount(), 1, 'Preflight must find foreign line product');
  await prisma.quotationLine.delete({ where: { id: deliberatelyBad.id } });
  assert.equal(await mismatchCount(), 0, 'Preflight must be clean for trial DDL');

  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX "ci_quotation_id_companyId_key" ON "quotations"("id","companyId")');
  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX "ci_product_id_companyId_key" ON "products"("id","companyId")');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotation_lines" ADD COLUMN "companyId" TEXT');
  await prisma.$executeRawUnsafe(
    'UPDATE "quotation_lines" line SET "companyId"=q."companyId" ' +
    'FROM "quotations" q WHERE line."quotationId"=q.id');
  const nulls = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS count FROM "quotation_lines" WHERE "companyId" IS NULL');
  const backfillMismatches = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS count FROM "quotation_lines" line ' +
    'JOIN "quotations" q ON q.id=line."quotationId" ' +
    'WHERE line."companyId"<>q."companyId"');
  assert.equal(nulls[0].count, 0);
  assert.equal(backfillMismatches[0].count, 0);
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotation_lines" ALTER COLUMN "companyId" SET NOT NULL');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotation_lines" ADD CONSTRAINT "ci_line_quote_tenant_fkey" ' +
    'FOREIGN KEY ("quotationId","companyId") REFERENCES "quotations"("id","companyId") ' +
    'ON DELETE CASCADE ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotation_lines" VALIDATE CONSTRAINT "ci_line_quote_tenant_fkey"');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotation_lines" ADD CONSTRAINT "ci_line_product_tenant_fkey" ' +
    'FOREIGN KEY ("productId","companyId") REFERENCES "products"("id","companyId") ' +
    'ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotation_lines" VALIDATE CONSTRAINT "ci_line_product_tenant_fkey"');

  const cs = await prisma.$queryRawUnsafe(
    "SELECT conname,convalidated FROM pg_constraint WHERE conname IN " +
    "('ci_line_quote_tenant_fkey','ci_line_product_tenant_fkey')");
  assert.equal(cs.length, 2);
  assert(cs.every(c => c.convalidated === true));
  const nonnull = await prisma.$queryRawUnsafe(
    "SELECT attnotnull FROM pg_attribute WHERE attrelid='quotation_lines'::regclass " +
    "AND attname='companyId'");
  assert.equal(nonnull.length, 1);
  assert.equal(nonnull[0].attnotnull, true);

  // Raw SQL bypasses normal service validation; PostgreSQL must refuse.
  await assert.rejects(
    () => prisma.$executeRawUnsafe(
      'UPDATE "quotation_lines" SET "productId"=$1 WHERE id=$2', b.first.id, good.id),
    foreignKeyError, 'Foreign product must fail');
  await assert.rejects(
    () => prisma.$executeRawUnsafe(
      'UPDATE "quotation_lines" SET "quotationId"=$1 WHERE id=$2', b.quotation.id, good.id),
    foreignKeyError, 'Foreign quotation must fail');
  await assert.rejects(
    () => prisma.$executeRawUnsafe(
      'UPDATE "quotation_lines" SET "companyId"=$1 WHERE id=$2', b.company.id, good.id),
    foreignKeyError, 'Tenant reassignment must fail');

  // A valid same-tenant product change must succeed, preserving amounts.
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "quotation_lines" SET "productId"=$1 WHERE id=$2', a.second.id, good.id), 1);
  const saved = await prisma.$queryRawUnsafe(
    'SELECT "quotationId","productId","companyId",quantity::text AS quantity,' +
    '"unitPrice"::text AS price,"lineTotal"::text AS total FROM "quotation_lines" WHERE id=$1',
    good.id);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].quotationId, a.quotation.id);
  assert.equal(saved[0].productId, a.second.id);
  assert.equal(saved[0].companyId, a.company.id);
  assert.equal(saved[0].quantity, '1.0000');
  assert.equal(saved[0].price, '10.00');
  assert.equal(saved[0].total, '10.00');
  assert.equal(await prisma.quotationLine.count({ where: { quotationId: b.quotation.id } }), 0);
  assert.equal(await prisma.journalEntry.count({
    where: { companyId: { in: [a.company.id, b.company.id] } },
  }), 0);

  // WARNING: today's Prisma model and nested quotation writers do not
  // populate companyId. They MUST be updated before this DDL can deploy.
});
