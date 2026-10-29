'use strict';
// CI-ONLY: temporary composite accounting FKs in a disposable localhost
// PostgreSQL container; never a migration, Render, or protected Stage 2.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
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
const { prisma } = require('../dist/config/database');
after(async () => prisma.$disconnect());

const fkError = e => e?.code === 'P2003' || e?.meta?.code === '23503' ||
  /foreign key constraint|23503/i.test(String(e?.meta?.message || e?.message));

test('CI-only GL creator/poster, account parent, and period closer FKs reject foreign users/accounts', async () => {
  // A clean checked-in 18-migration schema and existing CI fixtures are
  // prerequisites. Refuse to validate FKs over already inconsistent rows.
  const preflights = [
    ['journal createdBy', 'SELECT count(*)::integer AS n FROM "journal_entries" j JOIN "users" u ON u.id=j."createdById" WHERE j."companyId"<>u."companyId"'],
    ['journal postedBy', 'SELECT count(*)::integer AS n FROM "journal_entries" j JOIN "users" u ON u.id=j."postedById" WHERE j."companyId"<>u."companyId"'],
    ['account parent', 'SELECT count(*)::integer AS n FROM "accounts" a JOIN "accounts" p ON p.id=a."parentId" WHERE a."companyId"<>p."companyId"'],
    ['period closedBy', 'SELECT count(*)::integer AS n FROM "accounting_periods" p JOIN "users" u ON u.id=p."closedById" WHERE p."companyId"<>u."companyId"'],
  ];
  for (const [label, sql] of preflights) {
    const rows = await prisma.$queryRawUnsafe(sql);
    assert.equal(rows[0].n, 0, label + ' must be tenant-consistent before CI-only DDL');
  }
  const userIndex = await prisma.$queryRawUnsafe(
    "SELECT count(*)::integer AS n FROM pg_indexes WHERE schemaname='public' " +
    "AND tablename='users' AND indexname='users_id_companyId_key'");
  assert.equal(userIndex[0].n, 1, 'Expected previously migrated user tenant unique key');

  // CI-only parent uniqueness and four new composite ownership constraints.
  // SQL is fixed constants; there are no operator-supplied identifiers.
  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX "ci_acc_id_companyId_key" ON "accounts"("id","companyId")');
  const ddl = [
    ['journal_entries','ci_journal_creator_tenant_fkey','createdById','users','RESTRICT'],
    ['journal_entries','ci_journal_poster_tenant_fkey','postedById','users','RESTRICT'],
    ['accounts','ci_account_parent_tenant_fkey','parentId','accounts','RESTRICT'],
    ['accounting_periods','ci_period_closer_tenant_fkey','closedById','users','RESTRICT'],
  ];
  for (const [table, name, column, parent, deletion] of ddl) {
    // Identifiers are immutable literals defined only in the table above.
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "' + table + '" ADD CONSTRAINT "' + name + '" ' +
      'FOREIGN KEY ("' + column + '","companyId") REFERENCES "' + parent + '"("id","companyId") ' +
      'ON DELETE ' + deletion + ' ON UPDATE RESTRICT NOT VALID');
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "' + table + '" VALIDATE CONSTRAINT "' + name + '"');
  }
  const verified = await prisma.$queryRawUnsafe(
    "SELECT conname,convalidated FROM pg_constraint WHERE conname IN (" +
    "'ci_journal_creator_tenant_fkey','ci_journal_poster_tenant_fkey'," +
    "'ci_account_parent_tenant_fkey','ci_period_closer_tenant_fkey')");
  assert.equal(verified.length, 4);
  assert(verified.every(x => x.convalidated === true));

  const tag = randomUUID().replaceAll('-', '');
  const role = await prisma.role.create({
    data: { name: 'CI_ACCT_BOUNDARY_' + tag, isSystem: false },
  });
  async function makeTenant(label) {
    const company = await prisma.company.create({ data: {
      companyCode: 'CI-ACC-' + label + '-' + tag, name: 'Synthetic GL tenant ' + label,
      country: 'INDIA', currency: 'INR', status: 'ACTIVE',
    } });
    const user = await prisma.user.create({ data: {
      companyId: company.id, roleId: role.id,
      email: 'ci-acct-' + label + '-' + tag + '@ci.invalid',
      fullName: 'Fictional GL actor ' + label,
      passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
    } });
    const parent = await prisma.account.create({ data: {
      companyId: company.id, code: 'GROUP-' + label + '-' + tag.slice(0, 18).toUpperCase(),
      name: 'Fictional ' + label + ' parent', type: 'ASSET',
      isGroup: true, isActive: true,
    } });
    const child = await prisma.account.create({ data: {
      companyId: company.id, code: 'CHILD-' + label + '-' + tag.slice(0, 18).toUpperCase(),
      name: 'Fictional ' + label + ' child', type: 'ASSET',
      isGroup: false, isActive: true,
    } });
    return { company, user, parent, child };
  }
  const a = await makeTenant('A');
  const b = await makeTenant('B');
  const journal = await prisma.journalEntry.create({ data: {
    companyId: a.company.id, entryNumber: 'CI-JRN-' + tag,
    entryDate: new Date('2026-10-20T00:00:00.000Z'),
    status: 'DRAFT', currency: 'INR',
    description: 'Synthetic GL draft for tenant reference checks',
    createdById: a.user.id,
  } });
  const period = await prisma.accountingPeriod.create({ data: {
    companyId: a.company.id, name: 'CI fictional period ' + tag,
    startDate: new Date('2026-10-01T00:00:00.000Z'),
    endDate: new Date('2026-10-31T00:00:00.000Z'),
    status: 'OPEN',
  } });
  assert.equal(journal.postedById, null);
  assert.equal(period.closedById, null);
  assert.equal(a.child.parentId, null);

  // Bypasses service-side tenant lookup and tests PostgreSQL refusal directly.
  for (const [sql, values, message] of [
    ['UPDATE "journal_entries" SET "createdById"=$1 WHERE id=$2', [b.user.id,journal.id], 'foreign journal creator'],
    ['UPDATE "journal_entries" SET "postedById"=$1 WHERE id=$2', [b.user.id,journal.id], 'foreign journal poster'],
    ['UPDATE "accounts" SET "parentId"=$1 WHERE id=$2', [b.parent.id,a.child.id], 'foreign account parent'],
    ['UPDATE "accounting_periods" SET "closedById"=$1 WHERE id=$2', [b.user.id,period.id], 'foreign period closer'],
  ]) {
    await assert.rejects(
      () => prisma.$executeRawUnsafe(sql, ...values), fkError, message + ' must fail at FK');
  }
  let j = await prisma.journalEntry.findUniqueOrThrow({ where: { id: journal.id } });
  let account = await prisma.account.findUniqueOrThrow({ where: { id: a.child.id } });
  let periodRead = await prisma.accountingPeriod.findUniqueOrThrow({ where: { id: period.id } });
  assert.equal(j.companyId, a.company.id);
  assert.equal(j.createdById, a.user.id);
  assert.equal(j.postedById, null);
  assert.equal(account.parentId, null);
  assert.equal(periodRead.closedById, null);

  // Valid same-company references and nullable fields remain usable.
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "accounts" SET "parentId"=$1 WHERE id=$2', a.parent.id, a.child.id), 1);
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "journal_entries" SET "postedById"=$1 WHERE id=$2', a.user.id, journal.id), 1);
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "accounting_periods" SET "closedById"=$1 WHERE id=$2', a.user.id, period.id), 1);
  assert.equal((await prisma.account.findUniqueOrThrow({ where: { id: a.child.id } })).parentId, a.parent.id);
  assert.equal((await prisma.journalEntry.findUniqueOrThrow({ where: { id: journal.id } })).postedById, a.user.id);
  assert.equal((await prisma.accountingPeriod.findUniqueOrThrow({ where: { id: period.id } })).closedById, a.user.id);
  // Return optional references to NULL; this is solely an FK experiment,
  // not an accounting status/closing or posting workflow acceptance.
  await prisma.$executeRawUnsafe('UPDATE "journal_entries" SET "postedById"=NULL WHERE id=$1', journal.id);
  await prisma.$executeRawUnsafe('UPDATE "accounting_periods" SET "closedById"=NULL WHERE id=$1', period.id);
  await prisma.$executeRawUnsafe('UPDATE "accounts" SET "parentId"=NULL WHERE id=$1', a.child.id);
  j = await prisma.journalEntry.findUniqueOrThrow({ where: { id: journal.id } });
  account = await prisma.account.findUniqueOrThrow({ where: { id: a.child.id } });
  periodRead = await prisma.accountingPeriod.findUniqueOrThrow({ where: { id: period.id } });
  assert.equal(j.postedById, null);
  assert.equal(account.parentId, null);
  assert.equal(periodRead.closedById, null);
  assert.equal(j.status, 'DRAFT');
  assert.equal(j.totalDebit.toFixed(2), '0.00');
  assert.equal(j.totalCredit.toFixed(2), '0.00');
  assert.equal(periodRead.status, 'OPEN');
  assert.equal(await prisma.journalEntry.count({ where: { companyId: b.company.id } }), 0);
  assert.equal(await prisma.auditLog.count({
    where: { companyId: { in: [a.company.id, b.company.id] } },
  }), 0);
});
