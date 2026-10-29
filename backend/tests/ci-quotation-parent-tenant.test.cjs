'use strict';
// Disposable GitHub Actions PostgreSQL ONLY. Candidate DDL rehearsal, NOT a migration.
// Does not modify the protected launcher, migrations, Prisma schema or hosted databases.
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
after(async () => { await prisma.$disconnect(); });

function isForeignKeyError(error) {
  // Prisma raw-query errors typically wrap PostgreSQL 23503 in meta.code.
  return error?.code === 'P2003' ||
    error?.meta?.code === '23503' ||
    /foreign key constraint|\\b23503\\b/i.test(String(error?.message));
}

test('CI-only quotation customer/creator composite FKs reject foreign tenant IDs', async () => {
  // Check existing rows BEFORE adding/validating any temporary CI constraints.
  const [badCustomers, badCreators] = await Promise.all([
    prisma.$queryRaw`SELECT count(*)::integer AS count
      FROM "quotations" q JOIN "customers" c ON c.id=q."customerId"
      WHERE q."companyId"<>c."companyId"`,
    prisma.$queryRaw`SELECT count(*)::integer AS count
      FROM "quotations" q JOIN "users" u ON u.id=q."createdByUserId"
      WHERE q."companyId"<>u."companyId"`,
  ]);
  assert.equal(badCustomers[0].count, 0, 'Existing CI quotations must not cross customer tenants');
  assert.equal(badCreators[0].count, 0, 'Existing CI quotations must not cross creator tenants');

  // Users already have an (id, companyId) key from the old permission migration.
  const userKey = await prisma.$queryRaw`SELECT count(*)::integer AS count
    FROM pg_indexes WHERE schemaname='public' AND tablename='users'
      AND indexname='users_id_companyId_key'`;
  assert.equal(userKey[0].count, 1, 'Required existing composite user key is absent');

  // Rehearse only two proposed FKs in this disposable CI container.
  // PostgreSQL needs the additional unique referenced (id, companyId) key.
  // DO NOT move these statements into checked-in migrations without separate review.
  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX "ci_customers_id_companyId_key" ON "customers"("id", "companyId")');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotations" ADD CONSTRAINT "ci_quote_customer_company_fkey" ' +
    'FOREIGN KEY ("customerId", "companyId") REFERENCES "customers"("id", "companyId") ' +
    'ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotations" VALIDATE CONSTRAINT "ci_quote_customer_company_fkey"');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotations" ADD CONSTRAINT "ci_quote_creator_company_fkey" ' +
    'FOREIGN KEY ("createdByUserId", "companyId") REFERENCES "users"("id", "companyId") ' +
    'ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotations" VALIDATE CONSTRAINT "ci_quote_creator_company_fkey"');

  const constraints = await prisma.$queryRaw`SELECT conname, convalidated
    FROM pg_constraint WHERE conname IN
    ('ci_quote_customer_company_fkey', 'ci_quote_creator_company_fkey')`;
  assert.equal(constraints.length, 2);
  assert(constraints.every(c => c.convalidated === true));

  const tag = randomUUID().replaceAll('-', '');
  const role = await prisma.role.create({
    data: { name: 'CI_QUOTE_TENANT_ROLE_' + tag, isSystem: false },
  });
  async function makeTenant(which) {
    const company = await prisma.company.create({ data: {
      companyCode: 'CI-QTENANT-' + which + '-' + tag,
      name: 'Synthetic quotation tenant ' + which,
      country: 'INDIA', currency: 'INR', status: 'ACTIVE',
    } });
    const user = await prisma.user.create({ data: {
      companyId: company.id, roleId: role.id,
      email: 'ci-qtenant-' + which + '-' + tag + '@ci.invalid',
      fullName: 'Synthetic quotation operator ' + which,
      passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
    } });
    const customer = await prisma.customer.create({ data: {
      companyId: company.id, customerCode: 'CI-Q-CUST-' + which + '-' + tag,
      name: 'Synthetic quotation customer ' + which,
      currency: 'INR', country: 'INDIA', isActive: true,
    } });
    return { company, user, customer };
  }
  const a = await makeTenant('A');
  const b = await makeTenant('B');
  const quote = await prisma.quotation.create({ data: {
    companyId: a.company.id, quotationNumber: 'CI-Q-' + tag,
    customerId: a.customer.id, createdByUserId: a.user.id,
    status: 'DRAFT', currency: 'INR',
    subtotal: '10.00', totalAmount: '10.00',
  } });
  assert.equal(quote.companyId, a.company.id);
  assert.equal(quote.customerId, a.customer.id);
  assert.equal(quote.createdByUserId, a.user.id);

  // Deliberately bypass the quotation service to prove PostgreSQL, not the
  // application's per-tenant lookup, rejects cross-company modifications.
  await assert.rejects(
    () => prisma.$executeRaw`UPDATE "quotations" SET "customerId"=${b.customer.id}
      WHERE "id"=${quote.id}`,
    isForeignKeyError,
    'Cross-tenant quotation customer must fail at the database FK',
  );
  await assert.rejects(
    () => prisma.$executeRaw`UPDATE "quotations" SET "createdByUserId"=${b.user.id}
      WHERE "id"=${quote.id}`,
    isForeignKeyError,
    'Cross-tenant quotation creator must fail at the database FK',
  );
  // Valid same-tenant data and invoice references remain unchanged.
  const persisted = await prisma.quotation.findUniqueOrThrow({ where: { id: quote.id } });
  assert.equal(persisted.companyId, a.company.id);
  assert.equal(persisted.customerId, a.customer.id);
  assert.equal(persisted.createdByUserId, a.user.id);
  assert.equal(persisted.status, 'DRAFT');
  assert.equal(await prisma.quotation.count({
    where: { companyId: b.company.id },
  }), 0);
  assert.equal(await prisma.journalEntry.count({
    where: { companyId: { in: [a.company.id, b.company.id] } },
  }), 0);
});
