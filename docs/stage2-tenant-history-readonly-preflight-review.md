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


### A02 — account ancestry cycles and depth-limit review

*Requires migration 16.* A self-parent or two-account/deeper cycle can
survive simple ownership FKs; this bounded traversal reports all starting
accounts whose parent chain reaches a cycle. **Depth-limited records
are UNKNOWN**, not proof of an acyclic hierarchy. For live-sized data,
a separately approved DBA must assess the recursive plan and limits.

~~~sql
WITH RECURSIVE ancestry AS (
  SELECT a.id AS start_id, a.id AS node_id,
         a."parentId" AS next_parent,
         ARRAY[a.id] AS path,
         false AS has_cycle, 1 AS depth
  FROM public.accounts a
  UNION ALL
  SELECT w.start_id, p.id, p."parentId",
         w.path || p.id,
         p.id = ANY(w.path), w.depth + 1
  FROM ancestry w
  JOIN public.accounts p ON p.id = w.next_parent
  WHERE NOT w.has_cycle AND w.depth < 32
)
SELECT count(DISTINCT start_id) FILTER (
         WHERE has_cycle
       ) AS accounts_reaching_cycle,
       count(DISTINCT start_id) FILTER (
         WHERE depth = 32 AND next_parent IS NOT NULL AND NOT has_cycle
       ) AS depth_limit_hits
FROM ancestry;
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


### S01 — posted source-ledger reconciliation and source ownership

*Requires migration 18 to cover all four document types.* A source
reference must resolve to the matching source table and company.
Posted source journals should reconcile their header to the summed
journal lines and to the source-document amount; a missing source,
foreign company, mismatched amount or incomplete source key is flagged.
This diagnostic **does not** check document state-machine eligibility,
historical settlement/payment allocation, tax eligibility or the
completeness of every business posting.

~~~sql
WITH ledger AS (
  SELECT j.id, j."companyId", j."sourceType", j."sourceId",
         j.status, j."totalDebit", j."totalCredit",
         count(l.id) AS line_count,
         coalesce(sum(l.debit),0) AS line_debit,
         coalesce(sum(l.credit),0) AS line_credit
  FROM public.journal_entries j
  LEFT JOIN public.journal_lines l ON l."journalEntryId" = j.id
  GROUP BY j.id
), resolved AS (
  SELECT j.*,
         CASE j."sourceType"
           WHEN 'SALES_INVOICE' THEN si.id
           WHEN 'CUSTOMER_PAYMENT' THEN cp.id
           WHEN 'SUPPLIER_INVOICE' THEN bi.id
           WHEN 'SUPPLIER_PAYMENT' THEN bp.id
         END AS document_id,
         CASE j."sourceType"
           WHEN 'SALES_INVOICE' THEN si."companyId"
           WHEN 'CUSTOMER_PAYMENT' THEN cp."companyId"
           WHEN 'SUPPLIER_INVOICE' THEN bi."companyId"
           WHEN 'SUPPLIER_PAYMENT' THEN bp."companyId"
         END AS document_company_id,
         CASE j."sourceType"
           WHEN 'SALES_INVOICE' THEN si."totalAmount"
           WHEN 'CUSTOMER_PAYMENT' THEN cp.amount
           WHEN 'SUPPLIER_INVOICE' THEN bi."totalAmount"
           WHEN 'SUPPLIER_PAYMENT' THEN bp.amount
         END AS source_amount
  FROM ledger j
  LEFT JOIN public.sales_invoices si
    ON j."sourceType" = 'SALES_INVOICE' AND si.id = j."sourceId"
  LEFT JOIN public.customer_payments cp
    ON j."sourceType" = 'CUSTOMER_PAYMENT' AND cp.id = j."sourceId"
  LEFT JOIN public."SupplierInvoice" bi
    ON j."sourceType" = 'SUPPLIER_INVOICE' AND bi.id = j."sourceId"
  LEFT JOIN public."SupplierPayment" bp
    ON j."sourceType" = 'SUPPLIER_PAYMENT' AND bp.id = j."sourceId"
)
SELECT count(*) FILTER (
         WHERE ("sourceType" IS NULL) <> ("sourceId" IS NULL)
       ) AS incomplete_source_pair,
       count(*) FILTER (
         WHERE "sourceType" IN (
           'SALES_INVOICE','CUSTOMER_PAYMENT',
           'SUPPLIER_INVOICE','SUPPLIER_PAYMENT'
         ) AND "sourceId" IS NOT NULL AND document_id IS NULL
       ) AS missing_source,
       count(*) FILTER (
         WHERE document_id IS NOT NULL
           AND document_company_id <> "companyId"
       ) AS foreign_source,
       count(*) FILTER (
         WHERE status = 'POSTED' AND document_id IS NOT NULL
           AND ("totalDebit" <> source_amount
             OR "totalCredit" <> source_amount)
       ) AS posted_source_amount_mismatch,
       count(*) FILTER (
         WHERE status = 'POSTED' AND "sourceType" IN (
           'SALES_INVOICE','CUSTOMER_PAYMENT',
           'SUPPLIER_INVOICE','SUPPLIER_PAYMENT'
         ) AND "sourceId" IS NOT NULL
           AND (line_count < 2
             OR "totalDebit" <> line_debit
             OR "totalCredit" <> line_credit
             OR line_debit <> line_credit)
       ) AS posted_source_line_mismatch
FROM resolved;
~~~


### S02 — source-document lifecycle and currency review

*Requires migration 18 for all four source types.* A POSTED
sales/supplier invoice journal should refer to a finalized, partially paid
or paid source. Payment source amounts should be positive and the source
currency should match the journal. Non-posted source-linked journals and
unknown source types need separate examination. Missing or foreign
source references are covered by S01.

These are diagnostic review signals, not finance-policy authorization.
A source can change state after posting; historical audit and the
approved business process must determine whether an anomaly is genuine.
Expense posting remains blocked.

~~~sql
WITH states AS (
  SELECT j.status AS journal_status,
         j."sourceType" AS source_type, j."sourceId" AS source_id,
         j.currency AS journal_currency,
         si.status AS sales_status, si.currency AS sales_currency,
         bi.status AS supplier_status, bi.currency AS supplier_currency,
         cp.amount AS customer_payment_amount,
         cp.currency AS customer_payment_currency,
         bp.amount AS supplier_payment_amount,
         bp.currency AS supplier_payment_currency
  FROM public.journal_entries j
  LEFT JOIN public.sales_invoices si
    ON j."sourceType" = 'SALES_INVOICE' AND si.id = j."sourceId"
  LEFT JOIN public.customer_payments cp
    ON j."sourceType" = 'CUSTOMER_PAYMENT' AND cp.id = j."sourceId"
  LEFT JOIN public."SupplierInvoice" bi
    ON j."sourceType" = 'SUPPLIER_INVOICE' AND bi.id = j."sourceId"
  LEFT JOIN public."SupplierPayment" bp
    ON j."sourceType" = 'SUPPLIER_PAYMENT' AND bp.id = j."sourceId"
)
SELECT count(*) FILTER (
         WHERE journal_status = 'POSTED'
           AND source_type = 'SALES_INVOICE'
           AND sales_status IS NOT NULL
           AND sales_status NOT IN ('FINALIZED','PARTIALLY_PAID','PAID')
       ) AS posted_unfinalized_sales_invoice,
       count(*) FILTER (
         WHERE journal_status = 'POSTED'
           AND source_type = 'SUPPLIER_INVOICE'
           AND supplier_status IS NOT NULL
           AND supplier_status NOT IN ('FINALIZED','PARTIALLY_PAID','PAID')
       ) AS posted_unfinalized_supplier_invoice,
       count(*) FILTER (
         WHERE journal_status = 'POSTED'
           AND source_type = 'CUSTOMER_PAYMENT'
           AND customer_payment_amount <= 0
       ) AS posted_nonpositive_customer_payment,
       count(*) FILTER (
         WHERE journal_status = 'POSTED'
           AND source_type = 'SUPPLIER_PAYMENT'
           AND supplier_payment_amount <= 0
       ) AS posted_nonpositive_supplier_payment,
       count(*) FILTER (
         WHERE journal_status = 'POSTED'
           AND source_type IS NOT NULL
           AND source_type NOT IN (
             'MANUAL','SALES_INVOICE','CUSTOMER_PAYMENT',
             'SUPPLIER_INVOICE','SUPPLIER_PAYMENT'
           )
       ) AS unknown_posted_source_type,
       count(*) FILTER (
         WHERE journal_status <> 'POSTED'
           AND source_type IN (
             'SALES_INVOICE','CUSTOMER_PAYMENT',
             'SUPPLIER_INVOICE','SUPPLIER_PAYMENT'
           )
           AND source_id IS NOT NULL
       ) AS unposted_source_journal,
       count(*) FILTER (
         WHERE journal_status = 'POSTED'
           AND CASE source_type
             WHEN 'SALES_INVOICE' THEN sales_currency
             WHEN 'CUSTOMER_PAYMENT' THEN customer_payment_currency
             WHEN 'SUPPLIER_INVOICE' THEN supplier_currency
             WHEN 'SUPPLIER_PAYMENT' THEN supplier_payment_currency
           END IS NOT NULL
           AND CASE source_type
             WHEN 'SALES_INVOICE' THEN sales_currency
             WHEN 'CUSTOMER_PAYMENT' THEN customer_payment_currency
             WHEN 'SUPPLIER_INVOICE' THEN supplier_currency
             WHEN 'SUPPLIER_PAYMENT' THEN supplier_payment_currency
           END <> journal_currency
       ) AS posted_source_currency_mismatch
FROM states;
~~~


### S03 — supplier payment settlement linkage and balance review

*Requires migration 18.* The single-column historical supplier-payment
foreign keys ensure existence, but do not guarantee same-company supplier
and invoice, matching supplier on the invoice, matching currency or a
consistent settlement amount. Report counts rather than editing records.
Positive payments may represent multiple settlements; invoice
\`paidAmount\` and \`balanceAmount\` are historical business fields that
require audit and status review before deciding whether a mismatch is
genuine. Never classify a full preflight as clear from this query alone.

~~~sql
WITH payment_links AS (
  SELECT p.id, p."companyId" AS payment_company,
         p."supplierId" AS payment_supplier,
         p."supplierInvoiceId" AS invoice_id,
         p.currency AS payment_currency,
         bi.id AS matched_invoice,
         bi."companyId" AS invoice_company,
         bi."supplierId" AS invoice_supplier,
         bi.currency AS invoice_currency,
         s.id AS matched_supplier,
         s."companyId" AS supplier_company
  FROM public."SupplierPayment" p
  LEFT JOIN public."SupplierInvoice" bi
    ON bi.id = p."supplierInvoiceId"
  LEFT JOIN public.suppliers s ON s.id = p."supplierId"
), settlement AS (
  SELECT bi.id AS invoice_id,
         bi."totalAmount" AS invoice_total,
         bi."paidAmount" AS recorded_paid,
         bi."balanceAmount" AS recorded_balance,
         coalesce(sum(p.amount),0) AS payments_total
  FROM public."SupplierInvoice" bi
  LEFT JOIN public."SupplierPayment" p
    ON p."supplierInvoiceId" = bi.id
  GROUP BY bi.id
)
SELECT count(*) FILTER (
         WHERE matched_invoice IS NULL
       ) AS missing_invoice,
       count(*) FILTER (
         WHERE matched_supplier IS NULL
       ) AS missing_supplier,
       count(*) FILTER (
         WHERE matched_invoice IS NOT NULL
           AND invoice_company <> payment_company
       ) AS foreign_invoice,
       count(*) FILTER (
         WHERE matched_supplier IS NOT NULL
           AND supplier_company <> payment_company
       ) AS foreign_supplier,
       count(*) FILTER (
         WHERE matched_invoice IS NOT NULL
           AND invoice_supplier <> payment_supplier
       ) AS invoice_supplier_mismatch,
       count(*) FILTER (
         WHERE matched_invoice IS NOT NULL
           AND invoice_currency <> payment_currency
       ) AS payment_invoice_currency_mismatch,
       (SELECT count(*) FROM settlement
        WHERE payments_total > invoice_total
       ) AS oversettled_invoices,
       (SELECT count(*) FROM settlement
        WHERE recorded_paid + recorded_balance <> invoice_total
       ) AS recorded_balance_mismatch,
       (SELECT count(*) FROM settlement
        WHERE recorded_paid <> payments_total
       ) AS recorded_vs_payments_mismatch
FROM payment_links;
~~~


### S04 — supplier split allocations and unmodelled reversal signals

*Requires migration 18.* More than one positive supplier payment on
the same invoice is **normal**; the split-invoice count is *informational*,
not an anomaly. A negative or zero payment is a **review flag**, never
proof of a lawful refund or credit note: the present SupplierPayment
model has **no explicit reversal status or reversal-document link**.
A net-zero reversal-like pair may fool S03 arithmetic; S04 reports
the signed inputs separately. Invoices marked PAID despite remaining
balance, PARTIALLY_PAID without a positive partial balance, or DRAFT /
CANCELLED with payments require historical and policy review.

~~~sql
WITH allocation AS (
  SELECT bi.id,
         bi.status, bi."totalAmount" AS total,
         bi."paidAmount" AS recorded_paid,
         bi."balanceAmount" AS recorded_balance,
         count(p.id) AS payment_count,
         count(p.id) FILTER (WHERE p.amount < 0) AS negative_count,
         count(p.id) FILTER (WHERE p.amount = 0) AS zero_count
  FROM public."SupplierInvoice" bi
  LEFT JOIN public."SupplierPayment" p
    ON p."supplierInvoiceId" = bi.id
  GROUP BY bi.id
)
SELECT coalesce(sum(negative_count),0) AS negative_reversal_like_payments,
       coalesce(sum(zero_count),0) AS zero_payment_records,
       count(*) FILTER (
         WHERE payment_count > 1
       ) AS split_allocation_invoices,
       count(*) FILTER (
         WHERE payment_count > 0
           AND status IN ('DRAFT','CANCELLED')
       ) AS payments_on_draft_or_cancelled,
       count(*) FILTER (
         WHERE status = 'PAID'
           AND (recorded_balance <> 0 OR recorded_paid <> total)
       ) AS paid_status_amount_mismatch,
       count(*) FILTER (
         WHERE status = 'PARTIALLY_PAID'
           AND (recorded_paid <= 0 OR recorded_balance <= 0
             OR recorded_paid >= total)
       ) AS partial_status_amount_mismatch
FROM allocation;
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
C01–C04, Q01–Q02, A01–A02, J01–J03, S01–S04, P01, M01–M02. The test runs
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
## Converted-order, hierarchy-cycle and source-ledger CI negative cases

A follow-up synthetic CI check creates two fictional companies, an
ordinary same-company converted sales order, a valid account parent
chain, and a posted source-linked journal with two balanced lines.
Neither `Q01`, `A02` nor `S01` should emit a false-positive counter.

The same **uncommitted** transaction then creates a cross-tenant
converted-order link, a two-account ancestry cycle, and source journal
faults (foreign/missing source, incomplete source key, source amount
and journal-line amount drift). Every expected diagnostic counter
must rise by exactly its synthetic delta. A missing converted-order
test temporarily drops only the old single-column FK *inside* this
transaction, then aborts. The FK and all fictional records must be
restored/discarded on rollback and original source query results
must be identical afterward.

`A02` bounds traversals to 32 links. `depth_limit_hits` is a
conservative indeterminate result, not a pass. `S01` is a selective
source-reconciliation diagnostic, **not** authorization to post
supplier tax credits or expenses; it does not prove complete source
workflow validity. All protected database preflights remain UNRUN.
## Long account paths, source lifecycle and recovery limitations

A further disposable-CI regression exercises a **34-account valid chain**.
Because A02 is intentionally bounded at 32 links, the test must
produce a positive `depth_limit_hits` (indeterminate), not a false
all-clear. A three-account cycle is also injected and must be detected.

**S02** checks posted source invoice status, positive payment amounts,
unknown source types, incomplete lifecycle transitions and currency
drift. Synthetic invoice/payment/unknown source mutations must each
increase the correct diagnostic count without false positives.
Supplier lifecycle faults and historical tax treatment remain for
separate independent review; no finance-policy gate is changed.

**Recovery is separately gated:** see the
[NO-GO abort/restore decision matrix](stage2-tenant-recovery-decision-review.md).
Even a fully rolled-back fictional database transaction does not prove
backup retention, isolated restore viability, business write replay,
RTO/RPO, or an approved rollback path on the protected target.
## Supplier lifecycle and source-ledger synthetic negatives

A distinct disposable PostgreSQL fault-injection test now exercises
two fictional suppliers, invoices, supplier payments and valid
source-linked posted journals. It checks that all S01, S02 and J03
anomaly counters remain unchanged on valid same-company records.
The test then individually introduces: supplier invoice DRAFT state
after journal posting, nonpositive supplier payment, mismatched invoice
or payment currency, foreign/missing source IDs for *both* supplier
document types, wrong bill or payment amount, drift in physical
journal lines, and an unposted source-linked journal.

Every anomaly must increase the expected diagnostic counter by
exactly one, be separately restored, and leave original aggregate
results unchanged after an intentionally aborted transaction. This
does not test every supplier state-machine transition, evidence of
actual supplier settlement, period posting policy or input tax credit.
Those remain independent operational and finance-policy decisions.
## Supplier settlement negatives and recovery packet structural validation

Disposable-CI S03 checks a fictional invoice with matching same-tenant
supplier/payment, positive settlement, matched currency, and consistent
`totalAmount = paidAmount + balanceAmount`. Each negative change
(wrong-company invoice, foreign supplier, wrong supplier/invoice link,
currency drift, over-settlement, recorded balance and payment-sum drift)
must increment the corresponding review counter. The test aborts the
one transaction and confirms the original aggregate counters and
fictional tenant state are restored.

These are **diagnostic counts**, not a settlement ledger approval:
historical allocations, refunds, payment reversals and status
transitions need independent reconciliation before remediation.

An additional **pure in-memory** recovery evidence validator checks
that a proposed isolated-restore evidence packet has all required
fields, distinct target/restore identities, an independent reviewer,
coherent UTC order and explicit writer isolation. Its result is only
`structurallyReviewable`; even a complete synthetic packet returns
`executionAuthorized: false` and `protectedReadAuthorized: false`.
Missing references, stale/pending placeholders, original destination
reuse, connected production writers, self-review and impossible
timestamps are blocked. No backup or restore is performed.
## Split allocations and reversal-like inputs — review only

The extra S04 check differentiates a legitimate **two-payment split**
from unsupported negative/zero supplier payment entries, and flags
PAID, PARTIALLY_PAID, DRAFT and CANCELLED invoice settlement states
for independent historical review. The canonical supplier payment
table contains no explicit refund/reversal lifecycle model; a negative
payment is **not** evidence of an authorized refund and S04 must never
be used to create one.

Disposable CI proves that a 4 + 2 payment split on a 20-unit invoice
with paid amount 6 is not flagged, whereas a contrived -2 + 2
signed pair **still looks balanced to S03** but S04 reports the
negative payment. Each simulated inconsistency is restored in a
deliberately rolled-back transaction. No settlement/reversal endpoint
or finance recognition policy is changed.
## 4. Redacted result and independent sign-off template

Capture one record per query ID (**C01-C04, Q01-Q02, A01-A02,
J01-J03, S01-S04, P01, M01-M02, F01**) without raw customer, user, supplier,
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
