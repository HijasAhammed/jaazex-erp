'use strict';
// TEST-ONLY DDL on the exact disposable GitHub Actions PostgreSQL container.
// No checked-in migration or Prisma schema change. No protected database access.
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

const fkError = e => e?.code === 'P2003' || e?.meta?.code === '23503' ||
  /foreign key constraint|23503/i.test(String(e?.meta?.message || e?.message));

// Checked-in table names / columns only; no dynamic inputs from users.
const mappingColumns = [
  { key: 'accountsReceivableId', optional: false },
  { key: 'salesRevenueId', optional: false },
  { key: 'outputTaxLiabilityId', optional: false },
  { key: 'defaultBankAccountId', optional: false },
  { key: 'accountsPayableId', optional: true },
  { key: 'inputTaxCreditId', optional: true },
  { key: 'inventoryClearingAccountId', optional: true },
];

test('CI-only journal-line backfill and all seven account mapping composite FKs', async () => {
  // Refuse to apply even test-only DDL if a historical synthetic CI row
  // has an account belonging to another company's journal or mapping.
  const existingLines = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS n FROM "journal_lines" line ' +
    'JOIN "journal_entries" journal ON journal.id=line."journalEntryId" ' +
    'JOIN "accounts" account ON account.id=line."accountId" ' +
    'WHERE journal."companyId"<>account."companyId"');
  assert.equal(existingLines[0].n, 0, 'Journal lines require clean tenant data');
  for (const { key } of mappingColumns) {
    const rows = await prisma.$queryRawUnsafe(
      'SELECT count(*)::integer AS n FROM "company_account_mappings" mapping ' +
      'JOIN "accounts" account ON account.id=mapping."' + key + '" ' +
      'WHERE mapping."companyId"<>account."companyId"');
    assert.equal(rows[0].n, 0, key + ' mappings must be tenant-consistent');
  }

  // The prior CI-only accounting parent test supplies this account key.
  const accountKey = await prisma.$queryRawUnsafe(
    "SELECT count(*)::integer AS n FROM pg_indexes WHERE schemaname='public' " +
    "AND tablename='accounts' AND indexname='ci_acc_id_companyId_key'");
  assert.equal(accountKey[0].n, 1, 'Expected preceding CI-only account unique index');

  const tag = randomUUID().replaceAll('-', '').toUpperCase();
  const role = await prisma.role.create({ data: {
    name: 'CI_JOURNAL_MAP_ROLE_' + tag, isSystem: false,
  } });
  async function makeTenant(label) {
    const company = await prisma.company.create({ data: {
      companyCode: 'CI-JMAP-' + label + '-' + tag,
      name: 'Fictional journal line and account mapping tenant ' + label,
      country: 'INDIA', currency: 'INR', status: 'ACTIVE',
    } });
    const user = await prisma.user.create({ data: {
      companyId: company.id, roleId: role.id,
      email: 'ci-jmap-' + label + '-' + tag.toLowerCase() + '@ci.invalid',
      fullName: 'Synthetic journal operator ' + label,
      passwordHash: 'CI_NON_LOGIN_FIXTURE', status: 'ACTIVE',
    } });
    const types = ['ASSET','INCOME','LIABILITY','ASSET','LIABILITY','ASSET','ASSET','EXPENSE'];
    const accounts = [];
    for (let i=0; i<types.length; i++) {
      accounts.push(await prisma.account.create({ data: {
        companyId: company.id,
        code: 'JM' + label + i + tag.slice(0, 12), // uppercase, under VARCHAR(30)
        name: 'Synthetic account ' + label + ' ' + i,
        type: types[i], isGroup: false, isActive: true,
      } }));
    }
    return { company, user, accounts };
  }
  const a = await makeTenant('A');
  const b = await makeTenant('B');
  const journal = await prisma.journalEntry.create({ data: {
    companyId: a.company.id, entryNumber: 'CI-JMAP-' + tag,
    entryDate: new Date('2026-10-20T00:00:00.000Z'), status: 'DRAFT',
    currency: 'INR', description: 'Synthetic journal lines for FK rehearsal',
    createdById: a.user.id,
  } });
  const line = await prisma.journalLine.create({ data: {
    journalEntryId: journal.id, accountId: a.accounts[0].id,
    debit: '10.00', credit: '0.00',
  } });
  // A legacy single-column account FK accepts this foreign-tenant line.
  const bad = await prisma.journalLine.create({ data: {
    journalEntryId: journal.id, accountId: b.accounts[0].id,
    debit: '1.00', credit: '0.00',
  } });
  const mismatches = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS n FROM "journal_lines" line ' +
    'JOIN "journal_entries" journal ON journal.id=line."journalEntryId" ' +
    'JOIN "accounts" account ON account.id=line."accountId" ' +
    'WHERE journal."companyId"<>account."companyId"');
  assert.equal(mismatches[0].n, 1, 'Preflight detects intentionally invalid legacy CI row');
  await prisma.journalLine.delete({ where: { id: bad.id } });
  assert.equal((await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS n FROM "journal_lines" line ' +
    'JOIN "journal_entries" journal ON journal.id=line."journalEntryId" ' +
    'JOIN "accounts" account ON account.id=line."accountId" ' +
    'WHERE journal."companyId"<>account."companyId"'))[0].n, 0);

  // Existing mapped rows are clean; a brand-new synthetic mapping exercises
  // all four required and all three optional columns.
  const mappingData = { companyId: a.company.id };
  const foreignMappingData = { companyId: b.company.id };
  mappingColumns.forEach(({ key }, i) => {
    mappingData[key] = a.accounts[i].id;
    foreignMappingData[key] = b.accounts[i].id;
  });
  const mapping = await prisma.companyAccountMapping.create({ data: mappingData });
  await prisma.companyAccountMapping.create({ data: foreignMappingData });

  // Backfill from owning journal (not account), check every historical line,
  // then enforce both references and a required company identity.
  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX "ci_journal_entries_id_companyId_key" ' +
    'ON "journal_entries"("id","companyId")');
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "journal_lines" ADD COLUMN "companyId" TEXT');
  await prisma.$executeRawUnsafe(
    'UPDATE "journal_lines" line SET "companyId"=journal."companyId" ' +
    'FROM "journal_entries" journal WHERE line."journalEntryId"=journal.id');
  const nullCount = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS n FROM "journal_lines" WHERE "companyId" IS NULL');
  assert.equal(nullCount[0].n, 0);
  const wrongBackfill = await prisma.$queryRawUnsafe(
    'SELECT count(*)::integer AS n FROM "journal_lines" line ' +
    'JOIN "journal_entries" journal ON journal.id=line."journalEntryId" ' +
    'WHERE line."companyId"<>journal."companyId"');
  assert.equal(wrongBackfill[0].n, 0);
  await prisma.$executeRawUnsafe(
    'ALTER TABLE "journal_lines" ALTER COLUMN "companyId" SET NOT NULL');

  const lineFks = [
    ['ci_jline_journal_tenant_fkey','journalEntryId','journal_entries','CASCADE'],
    ['ci_jline_account_tenant_fkey','accountId','accounts','RESTRICT'],
  ];
  for (const [name, column, referenced, onDelete] of lineFks) {
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "journal_lines" ADD CONSTRAINT "' + name + '" ' +
      'FOREIGN KEY ("' + column + '","companyId") ' +
      'REFERENCES "' + referenced + '"("id","companyId") ' +
      'ON DELETE ' + onDelete + ' ON UPDATE RESTRICT NOT VALID');
    await prisma.$executeRawUnsafe('ALTER TABLE "journal_lines" VALIDATE CONSTRAINT "' + name + '"');
  }

  // Cover all seven mapping fields, including the nullable AP, input tax,
  // and clearing slots, with independent composite FKs.
  for (const { key } of mappingColumns) {
    const name = 'ci_map_' + key + '_tenant_fkey';
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "company_account_mappings" ADD CONSTRAINT "' + name + '" ' +
      'FOREIGN KEY ("' + key + '","companyId") REFERENCES "accounts"("id","companyId") ' +
      'ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID');
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "company_account_mappings" VALIDATE CONSTRAINT "' + name + '"');
  }
  const constraints = await prisma.$queryRawUnsafe(
    "SELECT conname, convalidated FROM pg_constraint WHERE conname LIKE 'ci_jline_%_tenant_fkey' " +
    "OR conname LIKE 'ci_map_%_tenant_fkey'");
  const expectedCount = lineFks.length + mappingColumns.length;
  assert.equal(constraints.length, expectedCount);
  assert(constraints.every(row => row.convalidated === true));
  const isNotNull = await prisma.$queryRawUnsafe(
    "SELECT attnotnull FROM pg_attribute WHERE attrelid='journal_lines'::regclass " +
    "AND attname='companyId'");
  assert.equal(isNotNull.length, 1);
  assert.equal(isNotNull[0].attnotnull, true);

  // Independent FK refusals: foreign account, foreign journal and tenant
  // reassignment of a journal line. Neither amount nor status can drift.
  for (const [sql, values, description] of [
    ['UPDATE "journal_lines" SET "accountId"=$1 WHERE id=$2', [b.accounts[0].id, line.id], 'foreign account'],
    ['UPDATE "journal_lines" SET "companyId"=$1 WHERE id=$2', [b.company.id, line.id], 'foreign company identity'],
  ]) {
    await assert.rejects(() => prisma.$executeRawUnsafe(sql, ...values), fkError, description);
  }
  const otherJournal = await prisma.journalEntry.create({ data: {
    companyId: b.company.id, entryNumber: 'CI-JMAP-B-' + tag,
    entryDate: new Date('2026-10-20T00:00:00.000Z'),
    status: 'DRAFT', currency: 'INR', description: 'Synthetic B journal',
    createdById: b.user.id,
  } });
  await assert.rejects(
    () => prisma.$executeRawUnsafe(
      'UPDATE "journal_lines" SET "journalEntryId"=$1 WHERE id=$2', otherJournal.id, line.id),
    fkError, 'foreign journal');

  // Each of the seven mapped account fields must reject a foreign tenant
  // with no drift to the stored original row.
  for (let i=0; i<mappingColumns.length; i++) {
    const { key } = mappingColumns[i];
    await assert.rejects(
      () => prisma.$executeRawUnsafe(
        'UPDATE "company_account_mappings" SET "' + key + '"=$1 WHERE "companyId"=$2',
        b.accounts[i].id, a.company.id),
      fkError, 'foreign account mapping ' + key);
    const stored = await prisma.companyAccountMapping.findUniqueOrThrow({
      where: { companyId: a.company.id },
    });
    assert.equal(stored[key], a.accounts[i].id, key + ' should remain unchanged');
  }

  // Same-tenant update and optional-null values continue working.
  assert.equal(await prisma.$executeRawUnsafe(
    'UPDATE "journal_lines" SET "accountId"=$1 WHERE id=$2', a.accounts[7].id, line.id), 1);
  for (const { key, optional } of mappingColumns) {
    if (optional) {
      await prisma.$executeRawUnsafe(
        'UPDATE "company_account_mappings" SET "' + key + '"=NULL WHERE "companyId"=$1',
        a.company.id);
      const saved = await prisma.companyAccountMapping.findUniqueOrThrow({
        where: { companyId: a.company.id },
      });
      assert.equal(saved[key], null, 'nullable mapping ' + key);
      await prisma.$executeRawUnsafe(
        'UPDATE "company_account_mappings" SET "' + key + '"=$1 WHERE "companyId"=$2',
        a.accounts[mappingColumns.findIndex(x => x.key === key)].id, a.company.id);
    }
  }
  const savedLine = await prisma.$queryRawUnsafe(
    'SELECT "journalEntryId","accountId","companyId",debit::text AS debit,' +
    'credit::text AS credit FROM "journal_lines" WHERE id=$1', line.id);
  assert.equal(savedLine.length, 1);
  assert.equal(savedLine[0].journalEntryId, journal.id);
  assert.equal(savedLine[0].companyId, a.company.id);
  assert.equal(savedLine[0].accountId, a.accounts[7].id);
  assert.equal(savedLine[0].debit, '10.00');
  assert.equal(savedLine[0].credit, '0.00');
  assert.equal((await prisma.journalEntry.findUniqueOrThrow({ where: { id: journal.id } })).status, 'DRAFT');
  assert.equal(await prisma.journalLine.count({ where: { journalEntryId: otherJournal.id } }), 0);
  assert.equal(await prisma.auditLog.count({
    where: { companyId: { in: [a.company.id, b.company.id] } },
  }), 0);

  // Required for a *future* rollout: Prisma journalLine schema and nested
  // posting writers currently omit companyId; this disposable CI test does
  // not prove application compatibility with a required new column.
});
