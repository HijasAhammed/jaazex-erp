# Offline referential-action reconciliation — 2026-10-21

Scope: current Prisma schema versus all 18 migration.sql files, including inline foreign keys, ALTER TABLE additions, and subsequent column nullability changes. No database inspection or migration execution. Applied/unapplied status is taken from the supplied readiness evidence; it was not queried.

## Confirmed mismatches and correction

Prisma references below are in `backend/prisma/schema.prisma`. All nine corrections are schema-only, adopting the already prepared SQL's more restrictive actions. No migration SQL was modified, whether historical or pending.

| Relation / Prisma line | Before | Existing SQL / exact location | Correction |
|---|---|---|---|
| CompanyAccountMapping.accountsReceivable — 1393 | Implicit UPDATE Cascade | `backend/prisma/migrations/20261021230000_accounting_periods_and_sales_posting/migration.sql:38` — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| CompanyAccountMapping.salesRevenue — 1394 | Implicit UPDATE Cascade | Same file, line 39 — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| CompanyAccountMapping.outputTaxLiability — 1395 | Implicit UPDATE Cascade | Same file, line 40 — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| CompanyAccountMapping.defaultBankAccount — 1396 | Implicit UPDATE Cascade | Same file, line 41 — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| CompanyAccountMapping.accountsPayable — 1397 | Implicit UPDATE Cascade | `backend/prisma/migrations/20261021235000_supplier_finance_and_expense_posting/migration.sql:13` — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| CompanyAccountMapping.inputTaxCredit — 1398 | Implicit UPDATE Cascade | Same file, line 14 — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| CompanyAccountMapping.inventoryClearingAccount — 1399 | Implicit UPDATE Cascade | Same file, line 15 — UPDATE RESTRICT | Explicit onUpdate: Restrict |
| ExpenseCategoryAccountMapping.company — 1412 | DELETE Cascade | Same file, line 27 — DELETE RESTRICT | onDelete: Restrict |
| ExpenseCategoryAccountMapping.expenseAccount — 1414 | Implicit UPDATE Cascade | Same file, line 29 — UPDATE RESTRICT | Explicit onUpdate: Restrict |

All account mapping relations retain DELETE RESTRICT. Optional AP/input-tax/clearing IDs remain nullable; nullable does not require SET NULL when an explicit RESTRICT policy exists. UPDATE RESTRICT prevents changing a referenced account identifier while it is mapped; it does not prevent an authorized mapping operation from selecting a different valid account.

Rationale: accounts and accounting periods already restrict tenant deletion; account hierarchy, journal-account relations and creator/poster relationships protect accounting references. Mapping updates validate active, non-grouping accounts and tenant ownership in `backend/src/services/accounting.service.ts:747–863`; account updates change business fields, not account primary IDs. Preserving prepared SQL's restrictive account-ID behavior and tenant mapping ownership avoids weakening those controls. No new cascade was introduced.

## Static comparison outcome

- Before: 119 owning Prisma relations matched 119 SQL foreign keys; nine action mismatches above.
- After: **119/119 matched** for local fields, referenced table/fields, effective DELETE and UPDATE actions; **zero action/ownership-target mismatches**, missing foreign keys or foreign-key scalar nullability mismatches found by the scoped text comparison.
- Defaults were resolved as UPDATE Cascade; required relation DELETE Restrict, optional relation DELETE SetNull unless explicitly overridden. Explicit NoAction, if present, is compared distinctly from Restrict; they are not treated as interchangeable.
- Optional composite expense supplier relation retains optional supplierId with required companyId and explicit DELETE/UPDATE RESTRICT. Relation array/back-reference declarations do not own extra foreign keys.
- Table mappings, relation names, field types, decimal precision, indexes and uniqueness declarations are unchanged. Partial-index representation findings in the readiness report remain outside this correction.
- No historical foreign-key action discrepancy requiring a new corrective migration was identified. This is source consistency only, not a conclusion about any existing database's catalog or applied checksums.

## Existing policies intentionally unchanged

These are matching Prisma/SQL behaviors, not outstanding referential-action mismatches. Their broader retention policy cannot safely be redesigned by inference in this task.

| Area | Existing behavior / relevant source | Unresolved policy or limit |
|---|---|---|
| Company-owned historical records | Company cascades remain on historical customers, suppliers, sales/purchasing and inventory relations; see schema relation declarations and their original migrations. Customer/supplier service delete operations deactivate records (`customer.service.ts:237`, `supplier.service.ts:232`). | A deliberate tenant purge/retention policy needs separate approval; absence of an application hard-delete endpoint is not a database-level retention guarantee. Historical SQL must not be rewritten to change this. |
| Quotations | `schema.prisma:1231–1256`: company→quotation and quotation→lines Cascade; customer/product/creator Restrict; converted order SetNull. `quotation.service.ts:236` replaces lines during an allowed update. | Preserve existing draft/conversion workflow. Whether converted quotations and their sales-order linkage must survive every administrative deletion is an unresolved retention decision. |
| Accounts and hierarchy | `schema.prisma:1280–1281`: company and parent Restrict. Service validates hierarchy and posted account usage. | No cascade or ownership change introduced. Composite tenant FKs are a separate hardening concern. |
| Journals and posted lines | `schema.prisma:1325–1351`: company/creator/poster/account Restrict; journal→lines Cascade. `accounting.service.ts:467–470` rejects editing posted journals, while draft edits can replace lines at 484. | Existing SQL does not make a cascade conditional on journal status. Database-enforced posted-header/line deletion protection remains unproven; adding it would be a separate policy/constraint change, not action parity repair. |
| Accounting periods | `schema.prisma:1370–1371`: company and optional closer Restrict. | Date-overlap/concurrency and close-versus-post findings remain separate. |
| Expense category mappings | `schema.prisma:1413`: category→mapping Cascade already matches SQL line 28; company now Restrict, expense account Restrict. | Category mapping lifetime versus historical retention needs explicit policy before changing the matching category cascade. Expenses themselves restrict category deletion. |
| Audit/user attribution | `schema.prisma:245–246`: optional audit company/user relations SetNull; audit row survives parent deletion. Required financial actor links remain Restrict. | Do not replace this historical behavior silently. Whether identifiers must remain attached after authorized identity/tenant removal needs a separate retention/privacy decision and future corrective migration if changed. |

No cascading deletion of posted records, audit history or tenant ownership was added. Existing matching cascades do not establish whole-system financial immutability.

## Offline verification

- Prisma schema validation: PASS using inspected local offline tooling; no connection or query.
- Prisma Client generation: PASS, version 6.19.3, installed local engines and explicit dummy URL; no migration command.
- Backend TypeScript build: PASS.
- Existing database-independent accounting configuration: PASS, **36 tests across five files** (accounting 12, accounting audit 10, financial reports 4, quotation route mocks 6, PDF utility 4). Configuration has envDir:false and no database setup. Database modules/services are mocked, or the target is a pure utility; no default database-backed test configuration was used.
- Static migration/relation comparison: PASS within the inspected grammar and scope, 119 owning relations/119 foreign keys. Local comparison utility is under ignored `node_modules/.cache/offline-integration/compare-relations.cjs`, reads only source text, and imports no project/application code.

Passing schema validation, generation, compilation and mocked tests does **not** prove migrations apply, actual referential actions execute correctly, existing data conforms, or posted records are immutable in PostgreSQL.

## Completion and remaining work

Versioned-source changes for this task: `backend/prisma/schema.prisma` and this report. Local generated client/cache/build artifacts were refreshed. SQL changes: **none**. Service/test/business-logic changes: **none**.

Referential-action source reconciliation is complete for all confirmed discrepancies. Retention-policy questions above and real-database validation remain unresolved. Next integration findings remain journal replay conflicts, exact monetary arithmetic, period/posting concurrency, partial-index representation, report permission/data/export behavior and blocked accounting recognition policies. The earlier audit payload defect was corrected in the preceding task; the original readiness report remains a historical snapshot.

No database connections, migration execution, infrastructure operations, Phase 4E execution or deployment occurred.

Historical A1: **UNRESOLVED**. P0: **NOT_APPROVED**. P1: **BLOCKED**. T: **BLOCKED**.
