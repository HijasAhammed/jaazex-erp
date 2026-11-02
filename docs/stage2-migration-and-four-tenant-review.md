# Stage 2: five-migration compatibility and four-tenant browser fixture review

Status: **SOURCE REVIEW / PLAN ONLY — NOT APPROVED FOR EXECUTION**. Reviewed against
the isolated candidate on 2026-10-29. The guarded local browser launcher intentionally
pins 13 migrations, while the repository has 18. Do not repin, modify checksums,
provision protected tenants/roles, execute Stage 2, change Render, merge, or use hosted
databases based on this document. Independent review and explicit operational approval
remain required.

**Production migration readiness:** [NO-GO checklist and decision/evidence register](stage2-tenant-migration-production-readiness-checklist.md).
This source-level proposal and the synthetic CI checks are not an authorization to inspect or modify protected or hosted data.
## Scope and evidence boundaries

- Files examined: the five `backend/prisma/migrations/20261021*/migration.sql`
  files, `backend/prisma/schema.prisma`,
  `backend/scripts/browser-acceptance.cjs`,
  `backend/scripts/browser-acceptance-fixtures.cjs`,
  `backend/scripts/browser-ledger-contract.cjs`,
  `backend/tests/postgres-accounting-fixtures.test.cjs`,
  `backend/tests/postgres-ledger-source-posting.test.cjs`,
  `backend/tests/http-auth-tenant.test.cjs`, and relevant service/route code.
- Exact code candidate `c5f9d4f`: isolated [PostgreSQL/API CI PASS](https://github.com/HijasAhammed/jaazex-erp/actions/runs/40928881610)
  and [dependency/security CI PASS](https://github.com/HijasAhammed/jaazex-erp/actions/runs/40928881231).
  Readiness-document candidate `ecad8b7`: isolated
  [PostgreSQL CI PASS](https://github.com/HijasAhammed/jaazex-erp/actions/runs/40929471123)
  and [security CI PASS](https://github.com/HijasAhammed/jaazex-erp/actions/runs/40929471144).
- The isolated GitHub Actions database applies all 18 migrations and tests synthetic
  service/API cases; it is **not** the protected local browser database or a
  real end-to-end browser session. Migrating cleanly does **not** prove database
  tenant constraints, workflow suitability, tax compliance, or UI acceptance.

## Additive constraint proposal

The follow-up [tenant-composite constraint design](stage2-additive-tenant-constraints-design.md)
maps exact parent/child ownership keys, the missing company columns on
quotation and journal lines, necessary unique pairs, preflight mismatch
counts, delete-action hazards, Prisma updates and PostgreSQL negative
tests. **It is source-only planning, not an executable migration or a
change to the protected launcher.**

## Migration-by-migration source findings

| Migration | Present source evidence | Unresolved compatibility / negative test |
| --- | --- | --- |
| `20261021180000_expense_recording` | Expense category, optional supplier, and creator relationships use composite `(id, companyId)` foreign keys; amount/currency/request uniqueness checks are present. | Verify expense entitlement, restricted-user refusal, duplicate/replayed request behavior, report/audit behavior, and blocked expense-to-ledger policy. Expense posting is **not approved**. |
| `20261021200000_quotations_management` | Adds quotations and lines, with tenant-scoped quotation-number uniqueness. Customer, creator, converted sales order, and product relationships are single-column FKs. The quotation service performs company-scoped lookups. | Database constraints do not independently prove a quotation's customer, creator, converted order and product belong to its company. Review tenant-composite FKs / corresponding unique keys or equivalent enforced safeguards; test cross-company values via API and separately authorized database-level negative cases. Verify create/update/convert and retry under the same tenant. |
| `20261021220000_accounting_general_ledger` | Adds tenant-owned accounts and journals with balance, line and request checks. The service and read-only snapshot validate account ownership and posted-line totals. | Account `parentId`, journal `createdById`/`postedById` and journal-line `accountId` each use independent, single-column FKs; a DB-level cross-company parent/line is not excluded solely by those FKs. Review composite ownership enforcement and negative tests independently of service-layer validation. |
| `20261021230000_accounting_periods_and_sales_posting` | Adds periods, account mappings and per-tenant source-document journal uniqueness; application tests cover overlap, closing, tenant account selection and replay. | Period `closedById` and mapping account IDs use single-column FKs, rather than a composite company identity check. Independently verify tenant ownership, overlapping/closed-period race behavior, mapping changes and reporting after posting. |
| `20261021235000_supplier_finance_and_expense_posting` | Adds AP/input-tax/inventory-clearing account mappings and expense-category account mappings. Expense-account mapping uniqueness is scoped by company and category. | Newly added AP/tax/clearing account IDs, expense `categoryId` and `expenseAccountId` refer through single-column FKs. Review cross-company association rejection and role/entitlement checks. Taxed supplier invoice input-credit and expense-to-GL recognition remain deliberately **blocked pending finance policy**. |

**Finding classification:** These are *database-layer ownership gaps to review*,
not a claim that the normal API currently permits a cross-tenant write. The
service layer already has tenant checks in relevant paths. Before approval,
decide whether follow-up **additive, separately reviewed** tenant-composite
foreign keys and supporting unique indexes are needed. Never rewrite
historically applied migrations, bypass the guard, or infer that an existing
single-column FK verifies tenant ownership.

**Non-tenant issues requiring review:** confirm correct currency per company;
ensure status transitions are coherent; verify source/request replay identities;
preserve per-company INR/AED reporting without aggregate mixing; confirm
account-hierarchy cycles are rejected; check fiscal period close, account
mappings and deletion policies; reconcile posting audits after denied writes.

## Checkpoint identity uniqueness finding (2026-11-02, source-only)

The currently protected launcher validates exactly **three** fixture entries,
country/currency consistency and UUID-shaped company/user IDs, but
`validateCheckpoint()` does **not** require the three `companyId` values
or the three `userId` values to be pairwise distinct. A signed checkpoint
can therefore be structurally valid while incorrectly repeating a fixture
identity (assuming it was signed by the expected key). A valid HMAC proves
integrity of that packet, not its business-identity uniqueness.

**Future change-control requirement:** before any separately authorized
four-company fixture or checkpoint format, explicitly validate unique
company/user identities, correct role/restricted/tax-registration
configuration, fixture-to-company ownership and ledger/stock baseline
binding. Include positive/negative signature and duplicate-identity
tests; define a versioned checkpoint transition without treating the
existing three-fixture format as a four-fixture format. No protected
launcher, checkpoint, migration pin or fixture provisioning changes are
approved or made by this finding.

## Proposed protected browser fixture matrix (not provisioned)

The current protected `browser-acceptance-fixtures.cjs` loops over
`['INDIA','UAE','INDIA']`, with three actual protected scenario descriptions
and five supplier-finance grants on two authorized tenants. The checkpoint
requires `fixtures.length === 3`; the supplied 13-migration schema lacks
the five new tables. **Do not simply add a fourth iteration.** A fourth
company requires separate schema, privilege, checksum, fixture and signed
checkpoint format review.

| Scenario | Company / user | Tax configuration | Expected baseline & authorization |
| --- | --- | --- | --- |
| India GST registered | India / company admin | `GST`, registered, active, synthetic GSTIN | INR; current stock/PO/GRN 1 unit at cost 100.0000; existing narrowly scoped supplier-finance grants |
| UAE VAT | UAE / company admin | `VAT`, registered, active, synthetic TRN | AED; independent stock/PO/GRN 1 unit at cost 100.0000; same narrow grants |
| India restricted | Separate India tenant / employee | `GST`, registered, active, synthetic GSTIN | INR; own stock/PO/GRN baseline; **no added supplier-finance grants** |
| India unregistered (proposed) | Separate India tenant / company admin | `GST` configuration with `isRegistered=false`, `taxRegistrationType=UNREGISTERED`, `taxRegistrationStatus=INACTIVE`, **null GSTIN** | INR; no output GST; permissions, subscription, account mapping and stock scenarios **must be explicitly designed and approved**, not copied from registered tenants |

Do not treat the fourth scenario as an existing protected database record.
The disposable CI test creates four **different, fictional CI records**
and separately checks unregistered Indian tax behavior through authenticated
HTTP. Neither action changes the three-fixture protected browser initializer.

## Required design changes before separately authorized Stage 2

1. Review the five newer migration DDLs and Prisma relations, existing
   table uniqueness constraints, access/entitlements and all actual
   `browser-acceptance-fixtures.cjs` writes. Determine the additive schema
   changes needed to enforce tenant relationships at the database level.
   Review the resulting migration order, hashes, failure/rollback behavior
   and permissions before altering any approved pin.
2. Define **four** protected fixture identities, unique synthetic login
   credentials, country/currency/registered flags, and minimum role grants
   with audit provenance. Explicitly extend the signed checkpoint's schema
   and `validateCheckpoint` logic; do not permit old three-fixture
   checkpoints to be silently treated as four-fixture checkpoints.
3. Extend synthetic sources only as needed: own-tenant customers,
   quotations, sales invoices, accounts, company mappings, open periods,
   invoice source journals and audit histories. Keep the original
   inventory, PO/GRN and grant hashes immutable unless a separately
   reviewed baseline migration explicitly replaces them.
4. Define exactly which subscription modules and permissions each actor
   needs. Check that a plan-eligible admin can perform an allowed workflow,
   a restricted actor cannot, and a signed-in actor cannot use another
   company's IDs. Never grant all permissions to make tests pass.
5. Keep taxed supplier-bill input-tax credit and expense-to-GL posting as
   explicit **refusal** scenarios until finance policy approval. Do not
   record a prohibited posting as a success.
6. In a **separately approved disposable** protected environment, require
   source-to-ledger and posting-audit reconciliation, snapshot invariants,
   GST/VAT/PDF/session UI evidence and boundary denials. Protect login
   credentials, cookies and tokens from reports.

## Minimum acceptance assertions for the proposed fourth company

- Company administration and tax-config screens show no seller GSTIN,
  `UNREGISTERED`/`INACTIVE` status, and India/INR identity.
- Signed-in tax preview and **DRAFT** invoice for a permitted,
  separately prepared synthetic product priced at INR 100.00, quantity 2,
  must reproduce the CI software invariant: `taxRegime=NONE`,
  `taxTreatment=UNREGISTERED`, total GST 0.00, payable INR 200.00.
  **Check whether the product can be non-stock-tracked or whether an
  additional authorized stock baseline is required before adopting this
  exact quantity.** Do not consume the existing single GRN unit silently.
  This proves configured software behavior only, **not statutory GST
  registration eligibility**.
- Validate UI, PDF, persisted invoice record, read-only report and audit
  consistently; no tax component or GSTIN should be invented by display.
  Only test finalization/posting if the relevant business policy and
  accounting period/mapping have been independently approved.
- Reject cross-tenant customer/product/invoice/quotation IDs and mismatched
  `companyId` in header/query/body; verify no source, stock, journal or
  audit drift following denial. Test a repeated identical request and
  conflicting replay keys without creating duplicate postings.
- Verify distinct sessions and refresh/revocation behavior for each company
  through a fresh browser profile, and that a restricted user remains
  blocked. Never export real tokens, session cookies or passwords.

## Four-scenario metadata versus observed acceptance evidence (2026-11-02)

The planning-only regression at `backend/tests/browser-acceptance-launcher.test.cjs`
compares synthetic scenario descriptors to the expected country, currency,
registration flags, role and `ledgerCompanyId`/`ledgerCurrency` fields. Those
fields are **self-declared test metadata**. Passing that test does **not**
establish that a persisted user has the intended grants, that tax records
exist, or that journal/stock data belongs to the claimed company. The
independent disposable PostgreSQL accounting-fixture test exercises some
persisted four-company records, but remains neither the protected fixture
initializer nor a signed real-browser acceptance result.

A separately authorized real acceptance design must reconcile *observed*
company, actor/role/grant, subscription/module, tax-config, inventory,
journal/audit and report records against the declared scenario identities.
It must reject duplicate identities, missing/foreign associations, currency
drift, incorrect unregistered India tax treatment, elevated restricted-user
privileges and missing posting-audit evidence. Evidence must include
redacted IDs/digests, expected/actual values, exact source SHA, migration
fingerprint, collection time and independent review. Do not use synthetic
metadata equivalence as a substitute for observed records.

The protected launcher still pins 13 migrations and three fixtures. No
approval to repin, create four protected fixtures, connect to a protected
database, execute browser acceptance, or deploy is implied.

## Source-to-acceptance coverage reconciliation (2026-11-02)

The following reconciles current **synthetic CI evidence** with the missing
**protected real-browser** proof. It is a review of source and existing tests;
no browser session, protected credential, tenant grant or database was used.

| Scenario / control | Current isolated evidence | Still missing for protected acceptance |
| --- | --- | --- |
| India registered GST and UAE VAT | `postgres-accounting-fixtures.test.cjs` persists and reads four synthetic companies, users, tax configs and role IDs; `browser-ledger-contract.cjs` lists GST/INR and VAT/AED scenarios. | Browser login, displayed tax identity, actual rendered invoice/PDF totals, persisted report and audit correlation per tenant. |
| India restricted employee | Disposable fixture checks role assignment and zero permission grants; `http-auth-tenant.test.cjs` checks live authenticated permission and disabled-module refusals for synthetic HTTP users. | The *same* restricted browser actor must be denied each sensitive route and UI action; verify no corresponding journal, inventory, invoice or audit drift after refusal. |
| India unregistered seller | Authenticated synthetic HTTP tax preview and draft invoice assert `NONE`/`UNREGISTERED`, seller GSTIN null, total tax zero and INR 200; persisted DRAFT invoice is read back. | A separately created fourth browser tenant, fresh session, tax UI/PDF/report consistency, approved non-stock or sufficient-stock baseline and verified user entitlement; no statutory eligibility claim. |
| Accounting source and ownership | Synthetic PostgreSQL four-company run verifies tenant account mappings, accounting periods, INR/AED journal totals, replay, cross-tenant account refusal and posting audit. | Match signed fixture IDs to observed company/user/grant/subscription, account ownership, source-document rows, stock, journals and audits from the *same* protected session/snapshot. |
| Sessions and modules | `http-auth-tenant.test.cjs` checks permission deletion, module disablement, suspended accounts, mismatched signed company claims and refresh-token replay in disposable API tests. | Real browser multi-profile login/refresh/logout/revocation, UI navigation, PDF/download behavior, and denial of cross-tenant URLs and selectors. |

**Critical distinction:** `postgres-accounting-fixtures.test.cjs` uses
fictional user role IDs and deliberately grants zero permissions; it is
not evidence that a proposed company admin can complete a role-gated
browser workflow. Conversely, `http-auth-tenant.test.cjs` provisions
specific synthetic HTTP permissions/modules for two distinct tenants,
not the four proposed protected browser identities. Evidence from those
different test populations cannot be silently joined into one successful
four-company acceptance result.

**Next required evidence package (planning only):** define four unique,
scope-bound identities and an observed-per-scenario matrix of role and
grant IDs, active subscription/modules, tax configuration, allowed/denied
API actions, invoice/PDF/UI snapshots, ledger/source/audit reconciliation,
stock baseline and session lifecycle. Bind every record to an immutable
source SHA, schema/migration fingerprint and collection timestamp; redact
secrets and require independent signoff. Keep expense-to-GL and supplier
input-tax posting explicitly blocked until finance policy approval.

## Readiness / authorization decision

**SCHEMA RELATION REVIEW: OPEN. FOURTH PROTECTED FIXTURE: NOT CREATED.
BROWSER ACCEPTANCE: NOT RUN. FINANCE POLICY: UNAPPROVED.
STAGE 2: NOT APPROVED. PR: KEEP DRAFT. RENDER: UNCHANGED.**

The next implementation task is a separately reviewed additive constraint
proposal and source-level fixture/checkpoint design; it is **not** migration
re-pinning or fixture deployment. Record approved owners and exact scope
before any protected DB/role, migration, browser or financial operation.
