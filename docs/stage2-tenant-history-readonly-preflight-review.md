# Stage 2 tenant-data preflight: read-only SQL review packet

**Status: DRAFT / NOT APPROVED / NOT EXECUTED.** This is a source-derived
*query review packet*, not a runnable migration, a production runbook, an
authorization to connect to a protected environment, or evidence from live data.
No hosted, Render, preview, protected Stage 2 or retained DB has been queried.

**Review source:** `backend/prisma/schema.prisma` and five checked-in
`backend/prisma/migrations/20261021*/migration.sql` files, on draft PR #1
at source baseline `e0fd0d7`. PostgreSQL 16 synthetic acceptance is documented
in [the tenant constraint design](stage2-additive-tenant-constraints-design.md)
and [production readiness NO-GO register](stage2-tenant-migration-production-readiness-checklist.md).
This document does **not** assert that the real target matches either source.

**Stage 2 stop:** The protected browser launcher intentionally expects **13**
migrations, while the repository has **18**. Preserve
`UNEXPECTED_LOCAL_MIGRATION`; never repin, edit checksums/checkpoints,
override guards, or run absent 18-migration queries against a 13-migration DB.
The optional new child `companyId` columns are **not** in the canonical
Prisma schema or 18 checked-in migration files.

## Review and execution separation

- **Source review now:** a reviewer can inspect the query logic and compare
  it with schema/migration SQL entirely offline. None of the following
  SQL has been executed, benchmarked or approved for a protected system.
  Only the separately guarded **disposable CI fixture** can exercise the
  source-state queries, as described later in this review packet.
- **Future read-only preflight, if separately authorized:** the owner must
  identify exact target, database/cluster identity, allowed tables and tenant
  scope, least-privilege observer account, UTC window, query time/row/lock
  budgets, reporting location, independent DBA reviewer and stop authority.
  Even `SELECT` scans can consume I/O and interfere with active workloads.
- **Never turn this into an auto-run pipeline.** Each section has a
  *prerequisite migration state* and should be separately reviewed,
  explained and timed on a safe comparable dataset before any real use.
  No `ALTER`, DML, Prisma migration, `CREATE INDEX`, temporary tables,
  writable functions, triggers, privilege edits, exports of raw PII, or
  backups/restores are authorized here.
- **Read safety:** consider PostgreSQL `READ ONLY` / `REPEATABLE READ`
  transaction boundaries and reviewed `statement_timeout`,
  `lock_timeout`, isolation, query plan, connection cap and cancellation
  behavior; **no numeric production thresholds are chosen here**.
  A long read-only snapshot can delay vacuum and affect replication;
  split heavy tables into reviewed bounded scans where appropriate.
- **Fail closed:** missing table/column, unexpected migration count/hash,
  mismatch, unbounded plan, missing permission or inexplicable result =>
  *STOP / NO-GO*. A missing table must be recorded as *NOT APPLICABLE AT
  THIS MIGRATION STATE*, never reinterpreted as zero anomalous rows.

## Applicability matrix

| Evidence | Minimum source migration for table/column | Notes |
| --- | --- | --- |
| `companies`, `users`, `customers`, `products`, `sales_orders` | Earlier than 14 | Catalog and base master checks may exist at 13, but verify actual catalog |
| `expense_categories` | 14: `20261021180000_expense_recording` | Do not assume available at protected 13 |
| `quotations`, `quotation_lines` | 15: `20261021200000_quotations_management` | `quotation_lines.companyId` **absent** at this source state |
| `accounts`, `journal_entries`, `journal_lines` | 16: `20261021220000_accounting_general_ledger` | `journal_lines.companyId` **absent** |
| `accounting_periods`, `company_account_mappings` (first four account fields) | 17: `20261021230000_accounting_periods_and_sales_posting` | Source journal posting columns also extended |
| Last three fields in `company_account_mappings` and `expense_category_account_mappings` | 18: `20261021235000_supplier_finance_and_expense_posting` | Seven-field mapping check **only** when these columns exist |
| New `companyId` on quotation/journal lines; composite keys and guard | Future **unapproved** additive migration | **Never** select missing future columns on the present 18-migration schema |

The number preceding each migration is its place in the 18-migration source
sequence, **not** proof of what is applied in any target.

## 1. Mandatory catalog and migration-history gate (review first)

**C01 — exact database fingerprint:** PostgreSQL catalog functions reveal
metadata only. Match the target to an independently approved identity,
PostgreSQL server version and read-only observer role *before* examining
business records.

~~~sql
SELECT current_database() AS database_name,
       current_user AS observer_role,
       current_setting('server_version') AS server_version,
       pg_is_in_recovery() AS is_standby;
~~~

**C02 — applied migration names, checksums and abnormal states.** This
is not an approval to use migration tooling or update Prisma history.
Do not disclose hashes of user secrets (Prisma checksums are code
integrity values, not credentials).

~~~sql
SELECT "migration_name", "checksum", "started_at",
       "finished_at", "rolled_back_at"
FROM public."_prisma_migrations"
ORDER BY "started_at", "migration_name";
~~~

Reviewer must reconcile actual names and checksums with all 18
checked-in immutable files and the protected **13**-migration gate.
An unexpected installed/failed/rolled-back migration is **STOP**;
do not repair it with a baseline, resolve, delete or repin.

**C03 — table/column presence and nullable status.** Before running
any business-data query, record its required columns by schema name,
including absence of proposed future fields.

~~~sql
SELECT table_name, column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN (
    'quotations','quotation_lines','sales_orders','customers',
    'users','products','accounts','journal_entries','journal_lines',
    'accounting_periods','company_account_mappings',
    'expense_categories','expense_category_account_mappings'
  )
ORDER BY table_name, ordinal_position;
~~~

**C04 — actual FK, delete and index definitions.** Cross-reference
`pg_get_constraintdef`, validation and owner columns with reviewed
migration SQL. PostgreSQL's `confdelsetcols` is vital for the
nullable `convertedSalesOrderId` composite-FK design.

~~~sql
SELECT cls.relname AS table_name, con.conname,
       con.contype, con.convalidated,
       pg_get_constraintdef(con.oid) AS definition,
       con.confdeltype,
       (
         SELECT array_agg(att.attname ORDER BY att.attnum)
         FROM pg_attribute att
         WHERE att.attrelid = con.conrelid
           AND att.attnum = ANY(con.confdelsetcols)
       ) AS on_delete_set_columns
FROM pg_constraint con
JOIN pg_class cls ON cls.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = cls.relnamespace
WHERE ns.nspname = 'public'
  AND cls.relname IN (
    'quotations','quotation_lines','journal_entries','journal_lines',
    'company_account_mappings','expense_category_account_mappings'
  )
ORDER BY cls.relname, con.conname;
~~~

A reviewer must also inspect `pg_indexes` for candidate unique
`(id,companyId)` pairs and unusable/invalid indexes, `pg_trigger`
for unexpected triggers, role/ACL/RLS privilege boundaries and
`pg_stat_activity` / `pg_locks` for blocking sessions. Do not
assume synthetic CI's constraint names exist in the target.

## 2. Source-state anomaly checks — review independently per table

The templates below return aggregate *counts*, not individual customer,
supplier, user or financial records. They are **illustrations for peer
review** and still require query plans, resource budgets and authorization.
A reported count of zero only describes one snapshot of one approved
database; it does not prove a safe future migration.

### Q01 — quotation customer, creator and converted-order ownership

*Requires migration 15 and source tables.* Missing referenced records
are distinct from referenced records belonging to a different company.
The optional converted order is expected to be null for many quotations.

~~~sql
SELECT count(*) AS quotation_count,
       count(*) FILTER (WHERE c.id IS NULL) AS missing_customer,
       count(*) FILTER (
         WHERE c.id IS NOT NULL AND c."companyId" <> q."companyId"
       ) AS foreign_customer,
       count(*) FILTER (WHERE u.id IS NULL) AS missing_creator,
       count(*) FILTER (
         WHERE u.id IS NOT NULL AND u."companyId" <> q."companyId"
       ) AS foreign_creator,
       count(*) FILTER (
         WHERE q."convertedSalesOrderId" IS NOT NULL AND so.id IS NULL
       ) AS missing_converted_order,
       count(*) FILTER (
         WHERE so.id IS NOT NULL AND so."companyId" <> q."companyId"
       ) AS foreign_converted_order
FROM public.quotations q
LEFT JOIN public.customers c ON c.id = q."customerId"
LEFT JOIN public.users u ON u.id = q."createdByUserId"
LEFT JOIN public.sales_orders so
  ON so.id = q."convertedSalesOrderId";
~~~

### Q02 — quotation-line parent/product anomalies

*Requires migration 15.* The existing canonical line table does NOT
have `companyId`; the authoritative tenant is the quotation parent.
A product must belong to that same tenant.

~~~sql
SELECT count(*) AS quotation_line_count,
       count(*) FILTER (WHERE q.id IS NULL) AS orphan_quotation,
       count(*) FILTER (WHERE p.id IS NULL) AS orphan_product,
       count(*) FILTER (
         WHERE q.id IS NOT NULL AND p.id IS NOT NULL
           AND p."companyId" <> q."companyId"
       ) AS cross_company_product
FROM public.quotation_lines l
LEFT JOIN public.quotations q ON q.id = l."quotationId"
LEFT JOIN public.products p ON p.id = l."productId";
~~~

### A01 — account hierarchy ownership

*Requires migration 16.* A parent reference may legitimately be null.
Self-parent and deeper account cycles need separate bounded graph
analysis; a composite FK alone cannot enforce an acyclic hierarchy.

~~~sql
SELECT count(*) AS account_count,
       count(*) FILTER (
         WHERE a."parentId" IS NOT NULL AND p.id IS NULL
       ) AS missing_parent,
       count(*) FILTER (
         WHERE p.id IS NOT NULL AND p."companyId" <> a."companyId"
       ) AS foreign_parent,
       count(*) FILTER (WHERE a."parentId" = a.id) AS self_parent
FROM public.accounts a
LEFT JOIN public.accounts p ON p.id = a."parentId";
~~~

### J01 — journal creator/poster ownership

*Requires migration 16.* Nullable `postedById` must not be treated as
an orphan when null.

~~~sql
SELECT count(*) AS journal_count,
       count(*) FILTER (WHERE maker.id IS NULL) AS missing_creator,
       count(*) FILTER (
         WHERE maker.id IS NOT NULL
           AND maker."companyId" <> j."companyId"
       ) AS foreign_creator,
       count(*) FILTER (
         WHERE j."postedById" IS NOT NULL AND poster.id IS NULL
       ) AS missing_poster,
       count(*) FILTER (
         WHERE poster.id IS NOT NULL
           AND poster."companyId" <> j."companyId"
       ) AS foreign_poster
FROM public.journal_entries j
LEFT JOIN public.users maker ON maker.id = j."createdById"
LEFT JOIN public.users poster ON poster.id = j."postedById";
~~~

### J02 — journal-line parent/account ownership

*Requires migration 16.* The canonical `journal_lines` table does NOT
yet have `companyId`; derive ownership only from its journal.

~~~sql
SELECT count(*) AS journal_line_count,
       count(*) FILTER (WHERE j.id IS NULL) AS orphan_journal,
       count(*) FILTER (WHERE a.id IS NULL) AS orphan_account,
       count(*) FILTER (
         WHERE j.id IS NOT NULL AND a.id IS NOT NULL
           AND a."companyId" <> j."companyId"
       ) AS cross_company_account
FROM public.journal_lines l
LEFT JOIN public.journal_entries j ON j.id = l."journalEntryId"
LEFT JOIN public.accounts a ON a.id = l."accountId";
~~~

### J03 — posted ledger integrity snapshot (not posting authorization)

*Requires migration 16.* This flags posted document header imbalance,
missing lines and differences between stored totals and summed entries.
It does not change posted records or permit blocked finance operations.

~~~sql
WITH summed AS (
  SELECT "journalEntryId",
         count(*) AS line_count,
         sum(debit) AS debits,
         sum(credit) AS credits
  FROM public.journal_lines
  GROUP BY "journalEntryId"
)
SELECT count(*) AS posted_count,
       count(*) FILTER (
         WHERE j."totalDebit" <> j."totalCredit"
           OR j."totalDebit" <= 0
       ) AS bad_header_balance,
       count(*) FILTER (
         WHERE s.line_count IS NULL OR s.line_count = 0
       ) AS missing_lines,
       count(*) FILTER (
         WHERE j."totalDebit" IS DISTINCT FROM s.debits
            OR j."totalCredit" IS DISTINCT FROM s.credits
       ) AS header_vs_lines_mismatch
FROM public.journal_entries j
LEFT JOIN summed s ON s."journalEntryId" = j.id
WHERE j.status = 'POSTED';
~~~

### P01 — period closer identity

*Requires migration 17.* `closedById` is optional.

~~~sql
SELECT count(*) AS period_count,
       count(*) FILTER (
         WHERE p."closedById" IS NOT NULL AND u.id IS NULL
       ) AS missing_closer,
       count(*) FILTER (
         WHERE u.id IS NOT NULL
           AND u."companyId" <> p."companyId"
       ) AS foreign_closer
FROM public.accounting_periods p
LEFT JOIN public.users u ON u.id = p."closedById";
~~~

### M01 — all seven company-account-mapping references

*Requires migration 18* for `accountsPayableId`,
`inputTaxCreditId` and `inventoryClearingAccountId`.
Nulls on optional references are expected, not failures.
The reviewer must not run this query at migration 17 or earlier.

~~~sql
SELECT x.field_name,
       count(*) FILTER (WHERE a.id IS NULL) AS missing_account,
       count(*) FILTER (
         WHERE a.id IS NOT NULL AND a."companyId" <> m."companyId"
       ) AS foreign_account
FROM public.company_account_mappings m
CROSS JOIN LATERAL (
  VALUES
    ('accountsReceivableId',m."accountsReceivableId"),
    ('salesRevenueId',m."salesRevenueId"),
    ('outputTaxLiabilityId',m."outputTaxLiabilityId"),
    ('defaultBankAccountId',m."defaultBankAccountId"),
    ('accountsPayableId',m."accountsPayableId"),
    ('inputTaxCreditId',m."inputTaxCreditId"),
    ('inventoryClearingAccountId',m."inventoryClearingAccountId")
) AS x(field_name, account_id)
LEFT JOIN public.accounts a ON a.id = x.account_id
WHERE x.account_id IS NOT NULL
GROUP BY x.field_name
ORDER BY x.field_name;
~~~

### M02 — expense category and account mapping

*Requires migration 18.* Both mapping references are mandatory.

~~~sql
SELECT count(*) AS mapping_count,
       count(*) FILTER (WHERE c.id IS NULL) AS missing_category,
       count(*) FILTER (
         WHERE c.id IS NOT NULL AND c."companyId" <> m."companyId"
       ) AS foreign_category,
       count(*) FILTER (WHERE a.id IS NULL) AS missing_account,
       count(*) FILTER (
         WHERE a.id IS NOT NULL AND a."companyId" <> m."companyId"
       ) AS foreign_account
FROM public.expense_category_account_mappings m
LEFT JOIN public.expense_categories c ON c.id = m."categoryId"
LEFT JOIN public.accounts a ON a.id = m."expenseAccountId";
~~~

### F01 — future nullable child company fields, ONLY after an approved additive migration

These columns are **absent** in the checked-in 18-migration source.
This sample must be skipped until a separately approved schema and
catalog check confirms both fields exist. It never supplies a reason to
add them or run a backfill automatically.

~~~sql
SELECT 'quotation_lines' AS relation,
       count(*) AS rows_seen,
       count(*) FILTER (WHERE l."companyId" IS NULL) AS null_owner,
       count(*) FILTER (
         WHERE q.id IS NOT NULL
           AND l."companyId" IS DISTINCT FROM q."companyId"
       ) AS wrong_owner
FROM public.quotation_lines l
LEFT JOIN public.quotations q ON q.id = l."quotationId"
UNION ALL
SELECT 'journal_lines',
       count(*),
       count(*) FILTER (WHERE l."companyId" IS NULL),
       count(*) FILTER (
         WHERE j.id IS NOT NULL
           AND l."companyId" IS DISTINCT FROM j."companyId"
       )
FROM public.journal_lines l
LEFT JOIN public.journal_entries j ON j.id = l."journalEntryId";
~~~

## 3. Secondary evidence the reviewer must design

Do not assume the above aggregate samples are exhaustive. Independent
review must add checks for:

- Per-tenant base row counts and stable digest/reconciliation method,
  orphan company IDs and key uniqueness across all relevant tables.
  A duplicate composite `(id,companyId)` check can be masked by a
  pre-existing globally unique `id` PK; catalog key presence remains
  a separate required gate.
- Account hierarchy cycles, overlapping accounting periods and
  exactly-once source posting keyed by `(companyId,sourceType,sourceId)`.
  Review index predicates and `NULL` uniqueness semantics.
- Finance policy-specific reports, account mapping completeness and
  audit provenance without running or approving blocked posting flows.
- A separately approved per-tenant, batch-safe backfill plan that
  derives quotation-line company only from `quotations`, and
  journal-line company only from `journal_entries`. Count orphan
  parents and cross-company referenced products/accounts **before**
  any hypothetical backfill.
- Observed table sizes, statistics, maintenance windows, plans, lock
  and I/O risk, active workers and historical updates while the scan
  is in progress. A successful PostgreSQL 16 disposable test is not
  a benchmark of hosted data or production locks.
- Zero unexplained differences on a repeated independent snapshot
  after any separately authorized correction or staged cutover.
  **No automated fixes** may be inferred from a diagnostic count.


## Disposable CI-only execution-plan review (never the protected target)

A guarded acceptance test at
\`backend/tests/ci-stage2-history-preflight-review.test.cjs\` extracts
**these exact SQL templates** from the Markdown packet and, after
synthetic fixtures plus exactly 18 checked-in migrations, runs
\`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)\` and SELECT results for
C01–C04, Q01–Q02, A01, J01–J03, P01, M01–M02. The test runs
*before* proposed CI-only composite constraints/child company columns.
It rejects unexpected migration states, changed SQL IDs, missing
required tables, writable/multi-statement query text and results with
unexpected shapes; it requires a PostgreSQL **read-only repeatable-read
transaction**, bounded statement/lock timeout and exactly the
GitHub Actions localhost \`jaazex_erp_test_ci_acceptance\` connection.

F01 is explicitly **NOT EXECUTED**; its future child columns must be
absent before the CI-only schema modifications. The CI report contains
only SQL query IDs, JSON plan node types, execution time for tiny
fictional records, plan estimates, buffer counts and result row counts
—not tenant IDs, names, migration hashes, customer records or ledger
values. These tiny synthetic measurements **cannot** certify index
strategy, query cost, lock wait, replication impact, or safe execution
on any real dataset.

Even if this CI check passes, the earlier statement that protected
historical-data checks remain **UNRUN** is unchanged. A future
target-specific DBA plan/permissions review is still mandatory.

## Transactional synthetic anomaly detection (CI only)

A second test in `backend/tests/ci-stage2-history-preflight-review.test.cjs`
creates fictional company A/B records **inside one disposable
PostgreSQL transaction**. It runs the exact review-packet SELECTs on
valid same-tenant/optional-NULL records and requires no false-positive
diagnostic counters. It then injects cross-company customer, product,
account, journal actor, period closer and mapping references, asserting
the expected counters increase by exactly one, not just nonzero.

To test **missing/orphan** cases the historical single-column FKs
normally prevent, the test temporarily drops eleven *exact canonical*
FKs within that same uncommitted disposable transaction, injects
broken references, and verifies orphan counters. It deliberately
aborts the entire transaction, compares all resulting preflight
aggregates to the original baseline and confirms every FK was
restored. No such FK disabling, orphan injection or transaction
occurs on any protected/hosted database.

Limitations: isolated tiny synthetic records do not establish full
historical coverage, field completeness, query performance at scale,
concurrency, production permissions or safe use against the protected
13-migration stage. Both the protected historical scans and F01
remain unrun and NO-GO.
## 4. Redacted result and independent sign-off template

Capture one record per query ID (**C01-C04, Q01-Q02, A01,
J01-J03, P01, M01-M02, F01**) without raw customer, user, supplier,
account or finance identifiers in GitHub.

| Field | Value |
| --- | --- |
| Source and exact query ID/hash | **NOT RECORDED** |
| Exact approved target alias and migration-state fingerprint | **NOT APPROVED** |
| Operator, independent reviewer, UTC time and approval reference | **MISSING** |
| Role/capability and read-only snapshot boundary | **NOT VERIFIED** |
| Query plan / timeout / resource budget sign-off | **MISSING** |
| Applicability (migration number, required columns) | **NOT VERIFIED** |
| Aggregate result, baseline and severity | **NOT MEASURED** |
| Orphan/tenant mismatch counts; separately verified meaning | **NOT MEASURED** |
| Storage/retention and redaction evidence | **MISSING** |
| Stop/exception disposition and authorized next step | **NO-GO** |

**Decision:** All historical-data checks are **UNRUN**; all protected
access, backup/restore, data correction, DDL and migration gates remain
**NO-GO**. Only source review is permitted by this PR. Never turn
these diagnostic examples into executable automation without independent
authorization and a target-specific safety review.
