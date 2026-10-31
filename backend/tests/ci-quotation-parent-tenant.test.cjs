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

test('CI-only quotation customer/creator/converted-order composite FKs enforce tenants', async () => {
  // Check existing rows BEFORE adding/validating any temporary CI constraints.
  const [badCustomers, badCreators, badOrders] = await Promise.all([
    prisma.$queryRaw`SELECT count(*)::integer AS count
      FROM "quotations" q JOIN "customers" c ON c.id=q."customerId"
      WHERE q."companyId"<>c."companyId"`,
    prisma.$queryRaw`SELECT count(*)::integer AS count
      FROM "quotations" q JOIN "users" u ON u.id=q."createdByUserId"
      WHERE q."companyId"<>u."companyId"`,
    prisma.$queryRaw`SELECT count(*)::integer AS count
      FROM "quotations" q JOIN "sales_orders" so ON so.id=q."convertedSalesOrderId"
      WHERE q."companyId"<>so."companyId"`,
  ]);
  assert.equal(badCustomers[0].count, 0, 'Existing CI quotations must not cross customer tenants');
  assert.equal(badCreators[0].count, 0, 'Existing CI quotations must not cross creator tenants');
  assert.equal(badOrders[0].count, 0, 'Existing CI converted orders must not cross tenants');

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

  // A nullable converted-sales-order reference must never null out tenant
  // identity when its referenced sales order is later deleted.
  // PostgreSQL 16 supports an explicit SET NULL column list.
  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX "ci_sales_orders_id_companyId_key" ON "sales_orders"("id", "companyId")');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotations" ADD CONSTRAINT "ci_quote_converted_order_company_fkey" ' +
    'FOREIGN KEY ("convertedSalesOrderId", "companyId") REFERENCES "sales_orders"("id", "companyId") ' +
    'ON DELETE SET NULL ("convertedSalesOrderId") ON UPDATE RESTRICT NOT VALID');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "quotations" VALIDATE CONSTRAINT "ci_quote_converted_order_company_fkey"');

  const constraints = await prisma.$queryRaw`SELECT conname, convalidated
    FROM pg_constraint WHERE conname IN
    ('ci_quote_customer_company_fkey', 'ci_quote_creator_company_fkey',
     'ci_quote_converted_order_company_fkey')`;
  assert.equal(constraints.length, 3);
  assert(constraints.every(c => c.convalidated === true));
  // PostgreSQL 16 catalog contract: the subset of columns nulled on delete
  // must be exactly convertedSalesOrderId, never required companyId.
  const deleteSet = await prisma.$queryRawUnsafe(
    'SELECT k.confdeltype AS action, pg_get_constraintdef(k.oid) AS definition, ' +
    '(SELECT array_agg(a.attname::text ORDER BY a.attnum) FROM pg_attribute a ' +
    ' WHERE a.attrelid=k.conrelid AND a.attnum=ANY(k.confdelsetcols)) AS "setColumns" ' +
    'FROM pg_constraint k WHERE k.conname=$1',
    'ci_quote_converted_order_company_fkey');
  assert.equal(deleteSet.length, 1);
  assert.equal(deleteSet[0].action, 'n', 'FK delete must use SET NULL');
  assert.deepEqual(deleteSet[0].setColumns, ['convertedSalesOrderId']);
  assert.match(deleteSet[0].definition,
    /ON DELETE SET NULL \("convertedSalesOrderId"\)/);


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
  // Sales orders need ordinary same-tenant customer and creator fields.
  // Use separate, synthetic records to test both foreign-tenant rejection
  // and deletion of a genuinely same-tenant linked order.
  async function createOrder(tenant, which) {
    return prisma.salesOrder.create({ data: {
      companyId: tenant.company.id, orderNumber: 'CI-QSO-' + which + '-' + tag,
      customerId: tenant.customer.id, createdByUserId: tenant.user.id,
      status: 'DRAFT', currency: 'INR',
      subtotal: '10.00', totalAmount: '10.00',
    } });
  }
  const orderA = await createOrder(a, 'A');
  const orderB = await createOrder(b, 'B');

  // A foreign order must fail even though it exists and has a valid PK.
  await assert.rejects(
    () => prisma.$executeRaw`UPDATE "quotations"
      SET "convertedSalesOrderId"=${orderB.id} WHERE "id"=${quote.id}`,
    isForeignKeyError,
    'Foreign-tenant converted sales order must fail at the database FK',
  );
  let unchanged = await prisma.quotation.findUniqueOrThrow({ where: { id: quote.id } });
  assert.equal(unchanged.convertedSalesOrderId, null);
  assert.equal(unchanged.companyId, a.company.id);

  // A same-tenant link succeeds and deleting the linked order must clear
  // ONLY convertedSalesOrderId, not the non-null tenant companyId.
  await prisma.$executeRaw`UPDATE "quotations"
    SET "convertedSalesOrderId"=${orderA.id} WHERE "id"=${quote.id}`;
  unchanged = await prisma.quotation.findUniqueOrThrow({ where: { id: quote.id } });
  assert.equal(unchanged.convertedSalesOrderId, orderA.id);
  assert.equal(unchanged.companyId, a.company.id);
  await prisma.salesOrder.delete({ where: { id: orderA.id } });
  const persisted = await prisma.quotation.findUniqueOrThrow({ where: { id: quote.id } });
  assert.equal(persisted.convertedSalesOrderId, null,
    'Deleted same-tenant order must clear only its nullable reference');
  assert.equal(persisted.companyId, a.company.id);
  assert.equal(persisted.customerId, a.customer.id);
  assert.equal(persisted.createdByUserId, a.user.id);
  assert.equal(persisted.status, 'DRAFT');
  assert.equal(await prisma.salesOrder.count({ where: { id: orderA.id } }), 0);
  assert.equal(await prisma.salesOrder.count({ where: { id: orderB.id } }), 1);
  assert.equal(await prisma.quotation.count({
    where: { companyId: b.company.id },
  }), 0);
  assert.equal(await prisma.journalEntry.count({
    where: { companyId: { in: [a.company.id, b.company.id] } },
  }), 0);
});
