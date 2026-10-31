# Proposed additive tenant-ownership constraints (source design only)

**Status: DESIGN / REVIEW — UNAPPROVED, NOT EXECUTABLE, NOT A MIGRATION.**
Reviewed against GitHub draft `security/dependency-remediation-20261028`
at `c751624` (2026-10-29). This file is an engineering specification,
not a ready-to-run SQL script and not an approval to apply schema changes.

**Hard stop:** the protected browser launcher currently pins **13** checked
migrations while the repository contains **18**. Retain
`UNEXPECTED_LOCAL_MIGRATION`; do not change the pin, its hashes, migration
history, test fixture initializer, checkpoint, protected credentials, hosted
database, Render service, or PR merge state. All operations described below
need separate review and authorization.

**Production migration readiness:** [NO-GO checklist and decision/evidence register](stage2-tenant-migration-production-readiness-checklist.md).
This source-level proposal and the synthetic CI checks are not an authorization to inspect or modify protected or hosted data.
## Why an additive migration is needed

Single-column FKs guarantee the *existence* of a referenced ID, but not
that its record belongs to the **same company** as the referring record.
The API and services already validate tenant scope in several paths, and
the isolated CI checks pass; that is not the same as a database-enforced
ownership invariant on every write path. No confirmed cross-tenant API
exploit is asserted here.

A future migration must retain existing historical migrations unchanged
and add **composite** relations of the form
`FOREIGN KEY ("foreignId", "companyId") REFERENCES "parent"("id", "companyId")`.
PostgreSQL requires a matching unique/primary referenced key for this.
The present single-column PK `id` alone is **not** a composite referenced
key. Ensure the application's Prisma relationship definitions agree with
the resulting schema, and review any existing single-column FK for
redundancy and delete semantics rather than dropping it blindly.

## Scope and exact relationship inventory

| Referring table | Current columns / FK target | Proposed database ownership rule |
| --- | --- | --- |
| `quotations` | `customerId` → `customers.id` | `(customerId, companyId)` → `customers(id, companyId)` |
| `quotations` | `createdByUserId` → `users.id` | `(createdByUserId, companyId)` → `users(id, companyId)` |
| `quotations` | nullable `convertedSalesOrderId` → `sales_orders.id` | `(convertedSalesOrderId, companyId)` → `sales_orders(id, companyId)` |
| `quotation_lines` | `quotationId`, `productId`, **no companyId** | Add `companyId`; composite FKs to both `quotations(id, companyId)` and `products(id, companyId)` |
| `accounts` | nullable self-parent `parentId` → `accounts.id` | `(parentId, companyId)` → `accounts(id, companyId)` |
| `journal_entries` | `createdById`, nullable `postedById` → `users.id` | Both reference `users(id, companyId)` |
| `journal_lines` | `journalEntryId`, `accountId`, **no companyId** | Add `companyId`; composite FKs to both `journal_entries(id, companyId)` and `accounts(id, companyId)` |
| `accounting_periods` | nullable `closedById` → `users.id` | `(closedById, companyId)` → `users(id, companyId)` |
| `company_account_mappings` | `accountsReceivableId`, `salesRevenueId`, `outputTaxLiabilityId`, `defaultBankAccountId`, nullable `accountsPayableId`, `inputTaxCreditId`, `inventoryClearingAccountId` → `accounts.id` | Each of these **seven** account references must be constrained jointly with mapping `companyId` |
| `expense_category_account_mappings` | `categoryId` → `expense_categories.id`; `expenseAccountId` → `accounts.id` | Constrain both with mapping `companyId` |

The **expense recording** migration already uses tenant-composite FKs
for expense category, optional supplier and creator. Preserve these
existing safeguards. The `users(id, companyId)`,
`suppliers(id, companyId)`, and `expense_categories(id, companyId)`
unique keys already exist; do not recreate them.

This is a targeted review of the five later migrations, **not** a
guarantee that all earlier ERP tables have tenant-composite FKs.

## Supporting keys that must be independently verified

The following referenced pairs are not declared as unique pairs in the
current Prisma models: `customers(id, companyId)`,
`sales_orders(id, companyId)`, `products(id, companyId)`,
`quotations(id, companyId)`, `accounts(id, companyId)`, and
`journal_entries(id, companyId)`. Verify catalog state before assuming
the historical DDL matches the Prisma schema; if absent, propose additive
unique indexes/constraints for exactly those pairs.

The existing `users(id, companyId)` and
`expense_categories(id, companyId)` pairs are defined in prior migrations.
Verify their actual catalog definitions during a separately authorized
inspection. A company-scoped sequence/key such as
`(companyId, quotationNumber)` is **not** interchangeable with the
required unique pair `(id, companyId)`.

**Reviewer-only preflight SQL and evidence checklist:** [historical tenant-data query review packet](stage2-tenant-history-readonly-preflight-review.md). It contains examples only, not permission to run queries against protected databases.

## Preflight evidence to require before any DDL

Run catalog/data checks only against a separately authorized disposable
fixture, not the live/preview database or protected Stage 2. Record
**counts and synthetic IDs, not private user data**, for:

1. Every quotation whose customer, creator, or non-null converted sales
   order belongs to a different company.
2. Every quotation line whose referenced quote's company differs from
   its product's company.
3. Every account whose optional parent account belongs to a different
   company, plus self-links/cycles that a composite FK alone will not fix.
4. Every journal whose creating or non-null posting user is foreign, and
   every journal line whose account and journal company differ.
5. Every accounting period whose non-null closing user is foreign.
6. Every company-account mapping whose **any one** of seven referenced
   accounts is foreign. Null optional references should be allowed.
7. Every expense category/account mapping whose category or expense
   account is foreign; also check category deletion behavior.

An example **review-only** data query shape for a quote/product mismatch:

```sql
-- ILLUSTRATIVE REVIEW QUERY ONLY; do not run against protected/hosted DB.
SELECT count(*) AS bad_quotation_product_links
FROM "quotation_lines" line
JOIN "quotations" q ON q.id = line."quotationId"
JOIN "products" p ON p.id = line."productId"
WHERE q."companyId" IS DISTINCT FROM p."companyId";
```

Before the additive constraints can be enforced, mismatches must be zero
or separately reviewed and repaired. Do not automatically rewrite
`companyId` on customer records, accounts, financial entries, or audit
history. Zero existing mismatches establishes only a clean current
snapshot, not protection from later writes.

## Proposed migration dependency order (NOT approved to execute)

### Phase A — schema/catalog review, no writes

Verify table names and existing FKs/indexes in PostgreSQL 16, Prisma
field/relationship annotations, which writes come from seed/fixture or
business services, cross-company negative tests, and the minimum
permissions needed for intended behavior. Obtain approval for the
precise follow-up migration and any reversibility/deployment plan.

### Phase B — parent uniqueness

Add unique `(id, companyId)` referenced keys to `customers`,
`sales_orders`, `products`, `quotations`, `accounts` and
`journal_entries`, only if absent. Review index build locks/DDL
transaction behavior; `CREATE INDEX CONCURRENTLY` cannot run inside a
normal transaction block. Do not claim concurrent index creation is
automatically compatible with Prisma Migrate's execution model.

### Phase C — child company ownership

For `quotation_lines` and `journal_lines` add a company identity
column, initially nullable. Populate it *only from the existing
quote/journal parent* after data-mismatch preflight, in controlled
transactions. Review service inserts (including nested Prisma writes
and any `createMany`), test fixtures and reporting code, then make the
column required with a reviewed constraint/validation procedure.
The parent's identity and the referenced product/account must both
match the child company's identity. Merely adding a column without both
FKs is insufficient.

### Phase D — composite FKs and delete semantics

Use joint `(foreignId, companyId)` FKs for all the relationships in
the inventory. Consider `NOT VALID` followed by `VALIDATE CONSTRAINT`
where supported and appropriate, but validate existing rows and locking
impacts before any cutover. Retain the desired update/delete behavior.

**Special case: `quotations.convertedSalesOrderId` is nullable and its
current FK uses `ON DELETE SET NULL`.** A naïve composite
`ON DELETE SET NULL` can also null `companyId`, which is invalid and
would corrupt tenant identity. For PostgreSQL 16, a candidate is a
column-specific `ON DELETE SET NULL ("convertedSalesOrderId")`, to
preserve `companyId`; confirm Postgres syntax/Prisma schema generation
compatibility before selecting that option. Alternatively, explicitly
review changing this deletion behavior to `RESTRICT`, together with
the application consequences. Do **not** deploy a composite FK whose
delete action erases `companyId`.

For `quotation_lines` and `journal_lines`, deleting the parent has
the existing cascade behavior, but the product/account association
must remain restricted. For nullable user/account/parent references,
review `MATCH SIMPLE` null semantics, constraint names and
`ON UPDATE RESTRICT` or equivalent policy.

### Phase E — Prisma/fixtures/CI evidence

Update the Prisma composite `@relation(fields: ..., references: ...)`
annotations and `@@unique([id, companyId])` declarations where
needed. Run `prisma validate`, `prisma generate`, build and type
checks in disposable CI. Modify nested line write code to populate
the company field explicitly.

In **newly authorized disposable CI data only**, assert:
- same-company quotation/customer/creator/order/product associations
  succeed, and cross-tenant inserts/updates fail at PostgreSQL (SQLSTATE
  foreign-key violation, not just a service's thrown application error);
- cross-company account hierarchy, GL creator/poster/account, period
  closer, all seven account mapping slots and expense mappings fail;
- ordinary NULL optional references and correct cascade/restrict
  semantics continue to work;
- two-tenant successful postings, request replay, accounting
  periods, balanced journals, source-to-ledger and audit baselines
  still reconcile with no false cross-tenant rejections;
- a rejected write does not change source rows, stock, posted journal,
  posting audit or grants.

Keep the two finance policy refusals intact:
`INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED` and
`EXPENSE_POSTING_POLICY_BLOCKED`. These are **policy gates**,
not mere FK-validation issues.

## First test-only CI rehearsal — quotation header references

A narrow, isolated PostgreSQL regression at
`backend/tests/ci-quotation-parent-tenant.test.cjs` uses the already
configured GitHub-hosted `127.0.0.1:55432/jaazex_erp_test_ci_acceptance`
database **after** the regular 18 checked-in migrations and other acceptance
suites. It fails before DDL unless all CI environment/database guards match.

The test first checks for existing foreign-tenant quotation
customer/creator/converted-sales-order references, then creates
**CI-only** supporting unique keys and three composite foreign keys.
It validates the constraints and verifies that raw SQL attempts to
assign a foreign-tenant customer, creator, or converted sales order
are rejected by PostgreSQL. It also proves that a legitimate
same-tenant order may be linked, and its deletion clears only
`convertedSalesOrderId`, preserving the quotation's `companyId`
and other fields. The PostgreSQL 16 column-specific
`ON DELETE SET NULL ("convertedSalesOrderId")` option is **a test-only
candidate**; Prisma schema generation/constraint compatibility for a
real migration is **not approved**. Quotation lines, conversion workflow
and accounting relationships remain unimplemented and unapproved.

**This is not a Prisma migration or protected-schema change.** The
candidate constraints exist only in the ephemeral CI container, and the
checked-in schema/18 migrations and guarded launcher/13 pins remain
unaltered. A real additive migration still requires the full independent
review and deployment authorization below.

## Second test-only CI rehearsal — quotation line ownership

The separate `backend/tests/ci-quotation-line-tenant.test.cjs` runs after
the parent-quotation CI test in the already guarded, disposable GitHub
Actions PostgreSQL database. It creates an intentionally foreign-tenant
product reference using the legacy single-column line FKs, proves a
preflight query detects that fictional mismatch, and deletes only the
invalid synthetic row **before any candidate DDL**.

The test creates CI-only `(id, companyId)` supporting unique indexes on
quotes and products, adds `quotation_lines.companyId`, backfills from
the owning quotation, enforces NOT NULL, and adds/validates both
`(quotationId, companyId)` and `(productId, companyId)` composite FKs.
It expects direct SQL foreign-product, foreign-quotation and attempted
company-reassignment updates to fail, while a same-company product change
preserves line amounts, quantity and ledger counts.

**Important:** the actual Prisma QuotationLine model and nested creation
paths still lack a `companyId` field. The test is only a temporary
PostgreSQL proof and **does not prove future application write
compatibility**. Review and update Prisma schema, service writers,
fixture initialization, pre-existing-row backfill, locking and reversal
strategy before proposing any additive migration. No protected
migration, hosted database, browser session, grant or Render change.

## Third CI-only rehearsal — accounting parent and actor relationships

A new guarded `backend/tests/ci-accounting-parent-tenant.test.cjs`
checks **four** tenant relationships on disposable GitHub Actions
PostgreSQL after the existing 18 migrations and prior acceptance tests:
journal creator, optional journal poster, optional chart-of-accounts
parent and optional accounting-period closer. The script checks
pre-existing ownership mismatches first; it then adds/validates
temporary composite FKs using the existing `users(id, companyId)`
key and a CI-only `accounts(id, companyId)` unique index.

Synthetic tenant A/B rows are used to test **database-level**
cross-company rejection for all four relationships. Same-company
reference updates and optional NULL references must succeed, while
the synthetic draft journal totals/status, open-period status and
audit isolation remain unchanged. This **does not** test a real
financial posting/period-close workflow, account hierarchy cycles,
journal-line backfills or the seven company account mapping slots.

The future migration, Prisma changes, and protected Stage 2 remain
unapproved. DDL and synthetic account/user/period writes are limited
to the expressly guarded **ephemeral CI-only** PostgreSQL container.

## Fourth CI-only rehearsal — journal lines and seven account mappings

New `backend/tests/ci-journal-lines-and-mappings-tenant.test.cjs`
runs after other isolated acceptance suites on the exact guarded
GitHub Actions disposable PostgreSQL container. It refuses DDL if
pre-existing lines or any of the seven company-account mapping slots
reference another company. It demonstrates the historical single-column
journal-line FK permits a fictional foreign account, detects that
invalid synthetic row and deletes only that row before trial DDL.

CI-only DDL adds `journal_lines.companyId` backfilled exclusively
from each journal's `companyId`, verifies complete backfill, makes
the column non-null, adds a referenced
`journal_entries(id, companyId)` unique key, and validates
both composite line FKs against `journal_entries` and `accounts`.
The existing earlier CI-only `accounts(id, companyId)` index is reused.

Seven CI-only mapping FKs cover required
`accountsReceivableId`, `salesRevenueId`,
`outputTaxLiabilityId`, `defaultBankAccountId` and nullable
`accountsPayableId`, `inputTaxCreditId`, and
`inventoryClearingAccountId`, paired with each mapping's
`companyId`. Direct raw SQL cross-company reference attempts
must fail for all nine relationships, and valid same-company
references and permitted NULL mapping fields must still work.

**Test-only caveat:** current Prisma `JournalLine` and the posting
writers do not populate `companyId`. This experiment is not a
deployable migration or proof of application-level write compatibility.
All protected Stage 2 gates, pending finance policy refusals and
Render environments remain unchanged. Expense category/account
mappings are still pending independent database enforcement tests.

## Fifth CI-only rehearsal — expense category/account mapping ownership

The `backend/tests/ci-expense-category-mapping-tenant.test.cjs` regression
uses the already guarded, disposable GitHub Actions PostgreSQL container
**after** the existing accounting and quotation suites. It first
validates existing mapping ownership and ensures supporting
`expense_categories(id, companyId)` and prior test-only
`accounts(id, companyId)` unique indexes exist.

Synthetic tenants A/B demonstrate two historical weaknesses:
a category/account mapping may reference another tenant's expense
category or chart-of-accounts row with only the original
single-column foreign keys. The test detects each deliberate
mismatch using a read-only preflight and restores the fictional row
before adding/validating **two temporary composite FKs**.

Direct raw SQL foreign-category, foreign-account and company-ID
reassignment attempts must be rejected by PostgreSQL. Same-tenant
category/account updates succeed. The experiment preserves the
existing **category deletion CASCADE** policy for the mapped row,
the mapped account **RESTRICT** deletion policy, and leaves the
other tenant's mapping, account, journal and audit data unchanged.

Unlike `quotation_lines` and `journal_lines`, this mapping
already stores a required `companyId`, so no new tenant column
is needed. A deployable migration still needs Prisma relation
compatibility, anomaly preflight, validated DDL/lock review and
independent approval; this regression neither authorizes nor
executes any finance posting or protected-hosted operations.

## Prisma compatibility and writer inventory (CI-only candidate validation)

**Not a checked-in Prisma schema update or an authorized migration.**
A guarded test at `backend/tests/ci-prisma-tenant-compatibility.test.cjs`
builds a **temporary copy of the full canonical Prisma schema** in the
GitHub Actions runner's OS temp directory, adds proposed
`(id, companyId)` keys to quotation, product, journal and account
parents, adds `companyId String` to the two line models, rewrites
their two composite relation pairs, and rewrites the **seven company
account mapping** and **two expense mapping** relations. It runs
**only** `prisma validate`, then deletes the temp copy. It does not
run `prisma generate`, `migrate`, `db push`, or execute any SQL.

Current canonical nested writer inventory:

| Service and method | Current nested line creation | Future integration verification |
| --- | --- | --- |
| `QuotationService.createQuotation` | `input.lines.map` in `quotation.create` | Nested parent-to-child companyId propagation |
| `QuotationService.updateQuotation` | `input.lines.map` in `quotation.update` | Nested propagation and tenant-scoped replacement |
| `AccountingService.createJournalEntry` | `validatedLines.map` | Nested propagation and balanced debits/credits |
| `AccountingService.updateJournalEntry` | `validatedLines.map` | Nested propagation and immutable-posted checks |
| `AccountingService.postSalesInvoiceToLedger` | `lines.map` | Nested propagation, posted journal and audit |
| `AccountingService.postCustomerPaymentToLedger` | `lines.map` | Nested propagation and replay protection |
| `AccountingService.postSupplierBillToLedger` | `lines.map` | Nested propagation; preserve blocked tax credit |
| `AccountingService.postSupplierPaymentToLedger` | `lines.map` | Nested propagation and posting audit/replay |

**Generated Client finding:** When a line is created nested under its
parent, Prisma's `QuotationLineUncheckedCreateWithoutQuotationInput` and
`JournalLineUncheckedCreateWithoutJournalEntryInput` omit `companyId`.
Explicit `companyId` in these nested objects is rejected by generated
TypeScript types because the shared tenant scalar belongs to the
parent relation. Conversely, direct unchecked line-create types
require `companyId`. All eight existing nested writers therefore need
runtime proof of parent-to-child tenant propagation, rather than a
blind addition of `companyId` to nested input. This is not a proof of
the persistence behavior or safe migration readiness.

**Further write and migration review required:** The quotation update
path currently deletes old lines by `quotationId` and updates the
quotation by `id` after a separate company-scoped read; the journal
update path deletes journal lines by `journalEntryId`. Recheck
tenant-scoped row locking, deletion filters, retries and audit atomicity
before deploying a required child `companyId` field. A future
migration requires (1) historical mismatch preflight, (2) parent
composite unique keys, (3) ADD nullable line company fields, (4)
service release verified for nested propagation and any direct child writer, (5) batched ownership backfill,
(6) staged NOT VALID/VALIDATE composite FKs, and (7) NOT NULL only
after every live writer and old session is compatible. Sequence,
locking and reversal plans remain unapproved.

The `quotations.convertedSalesOrderId` nullable
`ON DELETE SET NULL ("convertedSalesOrderId")` candidate remains a
**separate PostgreSQL 16 SQL/Prisma generator compatibility gate**.
Do not replace it with Prisma's blanket composite `SetNull`,
which could also null mandatory tenant `companyId`. No migration
history, protected pin, Render deployment or finance policy changes.

## Disposable generated Prisma Client type evidence

An additional CI-only test in
`backend/tests/ci-prisma-tenant-compatibility.test.cjs`
generates the candidate full-project Prisma Client inside a temporary
`backend/.ci-shadow-prisma-types-*` directory on the GitHub Actions
runner, then type-checks a standalone TypeScript fixture with the
generated Client types. It covers the two quotation nested line-write
payloads and six accounting journal-line writer payloads using
parent-supplied company identity. Generated nested child inputs omit
`companyId`, while direct child create types require it. The temp Client and test source are
deleted after the check. The canonical Prisma schema, normal
`@prisma/client`, eight real writer implementations and migrations
are not modified.

**Interpretation:** Passing this test means representative typed
nested-create payloads compile against a generated *candidate* Client,
including the distinction between direct and nested `companyId` types.
This does not establish database propagation or runtime transaction safety.
It does **not** mean the entire app compiles with the candidate Client
or that services actually write successfully to PostgreSQL after a
new migration. Existing runtime services remain unchanged. Generated
typing is a separate readiness gate, not a deployment authorization.
The nullable converted-sales-order FK, multi-phase rollout, live
backfill and historical-migration checkpoints still need independent
review and approval.

## Disposable PostgreSQL runtime trial — Prisma parent-owned nested lines

A new isolated GitHub Actions acceptance step runs **after** all the
existing ephemeral-only quotation and accounting composite FK tests.
It invokes `ci-prisma-tenant-compatibility.test.cjs` with the
`runtime shadow Prisma Client` test name pattern. Guarded to
`127.0.0.1:55432/jaazex_erp_test_ci_acceptance` and exact CI flags,
it first requires four validated composite child FKs and NOT NULL
`companyId` on both child tables.

The test generates an alternate full-project Prisma Client into an
OS temporary directory (never overwriting the real `@prisma/client`).
It creates two fictional tenant companies and related customer,
product, user and ledger accounts, then uses the **candidate Prisma
Client** to create and replace nested quotation and journal lines
with no explicit child `companyId`. It verifies the actual
PostgreSQL child columns match the owning parent, line amounts and
draft journal balance survive nested replacement, and cross-company
product/account references are rejected without extra lines or
cross-tenant journal/audit drift.

**Limited evidence, not a rollout:** this is a generated alternate
Client talking only to the disposable PostgreSQL after CI-only DDL.
It does not exercise the complete eight production service
implementations, concurrency, real financial posting, historical
multi-phase rollout or schema lock/rollback behavior. Schema,
services, original migrations, protected Stage 2 launcher, finance
gates, Render and hosted database remain unchanged.

## Real service method compatibility — disposable-only test

A separate CI test uses the **actual compiled** `QuotationService` and
`AccountingService` implementations with a generated candidate Prisma
Client injected into the compiled database module **only for the test
Node process**. No source, canonical Prisma, migrations, Render
environment, permissions or protected browser are edited.

Two fictional tenants test `QuotationService.createQuotation`,
`QuotationService.updateQuotation`, `AccountingService.createJournalEntry`
and `AccountingService.updateJournalEntry` after all four temporary
line-level company FKs have been validated. Tests compare physical
`quotation_lines.companyId` and `journal_lines.companyId` to
their parents. Quotation foreign-product lookup must fail without mutation;
an oversized Decimal price must fail after line deletion and roll back
the entire update and audit count. Manual journal requests must replay
identically on matching `requestId`, reject a conflicting payload,
and keep document and audit counts stable. An oversized journal-line
description must fail after the old lines are deleted in a transaction,
restoring prior lines and balanced totals.

This tests **four** specific live service methods, not the four source
posting services or all concurrent HTTP/API request paths. Since the
test-generated Client is loaded in place of the normal one only in a
throwaway process, this is compatibility evidence, not an application
deployment or approval. The quote service audit logging path uses a
non-transaction-bound audit call; a full audit atomicity review is still
needed. The separate nullable converted-order FK, launch pins and finance
posting policies remain outside scope.

## Source-posting Prisma runtime and quotation audit atomicity

The isolated CI runner now runs the existing
`postgres-ledger-source-posting.test.cjs` suite a second time **after**
the CI-only composite FK/backfill rehearsals, in a child Node process
with a **temporary generated candidate Prisma Client** injected into
the compiled database export. The original source posting suite is
unchanged and still runs earlier with the canonical Client.

This exercises all four real `AccountingService` source methods:
`postSalesInvoiceToLedger`, `postCustomerPaymentToLedger`,
`postSupplierBillToLedger`, and `postSupplierPaymentToLedger`.
The follow-on test isolates exactly four new source journals and
checks their nine physical `journal_lines.companyId` columns against
the owning journals, totals and balance. The original source suite
retains idempotent replay, duplicate/conflicting request refusal,
tenant isolation and real tax/expense policy blockers; neither
`INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED` nor
`EXPENSE_POSTING_POLICY_BLOCKED` is bypassed.

**Quotation audit correction on draft only:** The real
`QuotationService` now passes its active transaction client
to `AuditService.log` on quotation create, update and conversion.
Previously these paths invoked best-effort audit logging outside
their business transaction. The disposable service integration
test forces an actual invalid audit-user FK during quote create and
update and asserts the quotation, replacement lines, sequence and
previous audit event counts remain unchanged. This is a draft
source-code security fix, **not** a deployed feature or an approved
migration. Conversion audit atomicity requires a separate targeted
runtime replay/rollback fixture.

Remaining limits include historical migration/backfill planning,
mixed-version writers, concurrency, performance/locks and protected
Stage 2 authorization. No hosted database, Render, production
finance policy or pinned migration is modified.

## Conversion audit rollback and old-client cutover rehearsal

Disposable CI now invokes the unchanged real quotation conversion service with a
generated candidate Prisma Client. An invalid audit user FK is injected after
tentative sales-order, line, sequence and quotation-link writes. The test must
confirm the entire transaction rolls back; then it verifies a successful
conversion and one idempotent replay, no duplicate order/line/audit/sequence,
and rejection of another tenant's quotation ID.

A second negative test uses the actual OLD generated Prisma Client to attempt
ordinary nested quotation and journal writes after the temporary CI schema
has NOT NULL child company IDs and composite FKs. It must fail atomically.
Passing that test proves a compatibility blocker, NOT that a live cutover is safe.

## Historical backfill and locking risks — proposed rollout review only

1. Before touching any protected environment, obtain independently approved
read-only counts for orphan children, mismatched parent/child company identity,
products/accounts in other companies, null fields, duplicate candidate keys,
active clients, schema/migration drift and actual table sizes. CI data is synthetic
and cannot substitute for a real historical preflight.
2. Stage nullable child tenant columns, add an independently tested compatible
writer path or narrowly reviewed database mechanism, and prove both OLD and NEW
application versions can coexist WITHOUT producing null or wrong-company lines.
Do not infer tenants from referenced products or accounts; derive from quotation
or journal header. A legacy Prisma Client cannot supply child companyId.
3. Backfill by parent ID in controlled bounded batches, with row counts and
high-water-mark reconciliation. Fail closed on orphan, null or mismatched data.
Capture writes arriving during backfill and repeat consistency checks before
enforcing any non-null requirement.
4. Composite parent unique keys and FK indexes need individually reviewed
PostgreSQL DDL, lock_timeout, statement_timeout, active transaction/pool load,
deadlock and rollback/recovery criteria. CREATE INDEX CONCURRENTLY (when justified)
does not run inside a normal transaction and can leave invalid indexes on failure.
Staging NOT VALID then VALIDATE CONSTRAINT can reduce some lock impact but
does NOT mean no locking. SET NOT NULL may scan and require strong locks.
5. Hard-cutover companyId NOT NULL only after all old clients, workers and
background jobs are drained or an approved compatibility mechanism is verified.
CI explicitly demonstrates old nested writers FAIL against this stricter schema.
An application rollback alone would break after hard cutover. Rehearse database
rollback, traffic gating, instrumentation and operator stop/restore decisions.
6. Preserve checked-in migrations, checksums and the protected Stage 2 13-vs-18
guard mismatch. Never change migration pins, protected browser states, DB roles,
grants or Render as part of this planning-only review.

Separate gate: convertedSalesOrderId nullable composite FK with PostgreSQL
column-scoped ON DELETE SET NULL must receive Prisma and runtime review.
Blanket composite SetNull risks nullifying mandatory companyId.

These are proposed steps and open sign-offs, NOT an approved migration.
## PostgreSQL 16 nullable composite FK catalog and Prisma round-trip probe

The disposable quotation FK rehearsal now verifies the live PostgreSQL
`pg_constraint.confdelsetcols` column subset for
`ci_quote_converted_order_company_fkey` is **exactly**
`convertedSalesOrderId`, with `confdeltype='n'`. The existing deletion
test verifies the linked sales order can be deleted while quotation
`companyId` survives. This is PostgreSQL behavior, not proof that Prisma
can recreate or preserve the same constraint during a migration.

A separate end-of-acceptance read-only `prisma db pull --print` probe
introspects the CI-only schema into a temporary file, retaining the
canonical Prisma schema untouched. The test checks the composite
relation and `SetNull` action are visible in the result, but warns
that Prisma relation syntax has no independent property for PostgreSQL
column-specific `ON DELETE SET NULL` target columns. Automatically
generating a Prisma migration from that representation is **blocked**
until a reviewed, explicit SQL constraint is preserved and diff-tested.

## Nullable old/new Prisma coexistence — disposable test

The final CI-only acceptance step temporarily drops only the new
NOT NULL attributes from quotation and journal line company columns
in its guarded ephemeral database; it does **not** alter protected
Stage 2, canonical Prisma, migration history or Render. It creates
fictional records with the real OLD generated client (children have
NULL companyId), then with the generated composite-relationship client
(children carry the parent tenant). With ordinary PostgreSQL
`MATCH SIMPLE`, a cross-tenant product referenced by a legacy child
whose company field is NULL can bypass the composite FK. A parent-led
backfill correctly fails on that hostile row; removing the bad fixture
then backfilling legitimate rows succeeds, and only then does the test
restore NOT NULL and prove old-client nested writes fail again.

**Rollout conclusion:** Merely adding nullable tenant columns and a
composite FK DOES NOT make mixed-version traffic tenant-safe. Explicit
write compatibility/DB enforcement, ongoing orphan/mismatch scans and
an owner-approved old-worker drain are prerequisites for any final
NOT NULL cutover. All tests use fictional CI data, not hosted records.
## Disposable trigger-based legacy writer safeguard — candidate only

A final isolated GitHub Actions CI step installs a candidate PostgreSQL
`BEFORE INSERT OR UPDATE` trigger on each quotation and journal line
table, using a single temporary CI-only function. The trigger looks up
the authoritative quotation/journal parent with `FOR KEY SHARE`, fills
missing tenant IDs on legacy INSERT, rejects explicit wrong tenant IDs
and refuses updates that change a line's tenant or parent identity.
Existing validated composite product/account FKs enforce the referenced
resource owner after the trigger fills companyId, closing the nullable
`MATCH SIMPLE` hole demonstrated by the earlier negative case.

The trial creates fictional tenants and uses both the unchanged old
Prisma Client and the generated candidate Client; checks physical
child tenant ownership; verifies rejection and rollback of foreign
product/account references and raw tenant/reparent tampering; restores
NOT NULL while the guard is active and confirms valid old writes still
work. It then removes the CI-only triggers and confirms the legacy
writer once again fails under NOT NULL without a guard.

**This is not an approved production trigger or live migration.**
Concurrency, lock contention, exception handling, privilege boundaries,
schema drift, integrity of pre-existing null rows, mixed workers and
rollback/restore must receive a separate owner-approved review.
Canonical Prisma and migration history, Render, protected Stage 2
and tax/expense posting policies remain unchanged.
## Concurrent legacy Client and parent-row locking acceptance — CI-only

Extend the temporary `BEFORE INSERT OR UPDATE` guard rehearsal to launch
parallel OLD and candidate-generated Prisma nested quotation/journal
creates for the same fictional tenant, alongside old-client hostile
cross-company product/account attempts. The four valid documents must
persist with matching physical child company ownership; both hostile
requests must roll back. Synthetic successful parallel records are
removed after verification to restore the fixture baseline.

Parent ownership and key tampering are tested separately: SQL attempts
to switch a quoted/journal header to another company or change its
primary key must fail while children reference it. Two controlled
independent-session transactions then hold `SELECT ... FOR UPDATE`
on the parent quotation/journal row; a second connection tries a child
insert under `SET LOCAL lock_timeout = '350ms'`. The trigger's
`FOR KEY SHARE` parent lookup must block until timeout. Assert the
failed child did not persist; after releasing the parent lock, a legacy
child insert must succeed and inherit the correct tenant, then be
deleted. All test operations occur in one disposable PostgreSQL
container; SQL is not added to a migration.

**Limitations:** bounded single-row lock tests and a small parallel
batch do not establish throughput, serializability under production
traffic, RLS or privilege isolation, safe application rollbacks,
full parent deletion/rewriting semantics, performance SLOs or a
production runbook. Lock waits introduce potential latency and
deadlocks; explicit operator gating and target-data review remain
mandatory before any production change.
## Online DDL install/removal under active writes — isolated CI rehearsal

The existing disposable PostgreSQL CI tenant-trigger test now also
simulates **active DML versus trigger DDL** in two separate Prisma
connections. One transaction updates an existing quotation line,
holding a real table `ROW EXCLUSIVE` lock. Another transaction sets
`SET LOCAL lock_timeout='350ms'` before attempting a temporary
`CREATE TRIGGER`, which must fail with lock timeout rather than
half-install. It then verifies no trigger survived, deliberately
aborts a subsequent successful CREATE transaction and verifies DDL
rollback, and finally retries a valid CREATE after the writer commits.
That temporary probe is removed, with original guard still active.

The DROP rehearsal similarly holds a real line write transaction
while a different connection tries to drop the *actual* CI tenant
guard trigger. A bounded lock timeout must preserve both quotation
and journal guards; an intentionally aborted successful DROP must
also roll back. A subsequent legitimate old-client write demonstrates
the restored guard continues populating the correct company ID.
After NOT NULL is restored, normal CI cleanup removes both guards
and their temporary function; catalog queries prove removal, while
the existing old-client negative test proves it can no longer write
under the stricter schema.

**Operational interpretation:** A timeout/failure in trigger DDL
must be treated as **not applied**, with catalog verification before
retry. A deployment runbook must never combine a half-applied nullable
cutover and unguarded legacy writes. This is a two-session synthetic
CI lock trial, **not** a production load test, downtime estimate,
recovery approval or authorization to migrate protected databases.
## Required independent sign-offs

1. Database model + DDL compatibility review, covering original
   18 migrations and any additional migration needed.
2. Negative-case disposable PostgreSQL evidence with exact new commit
   and both CI workflows PASS.
3. Prisma write-path and fixture compatibility review, including line
   backfills, company identity and audit invariants.
4. Separate owner/operator approval for the protected four-company
   browser schema and for creating *new* roles, test database, grants,
   migrations, sessions and financial source records.
5. Finance-policy approval before treating blocked tax-credit and
   expense recognition as accepted accounting flows.
6. Separate approval to update the guarded launcher and signed
   checkpoint format, with deliberate treatment of old checkpoints.

**Decision: DESIGN ONLY · PINS UNCHANGED · NO MIGRATION RUN · NO
HOSTED DATA CHANGE · NO RENDER DEPLOY · PR REMAINS DRAFT.**
