# Final offline readiness handoff — 2026-10-22

**OFFLINE HANDOFF READY. LIVE INTEGRATION: NO-GO until separately authorized.**

This consolidates the completed source work and recorded offline results. It does not certify production readiness, actual database persistence, migration application, browser behavior or live concurrency. No new implementation/audit cycle or test execution was performed for this handoff.

## Completed development scope

Implemented source covers the existing tenant application: registration/activation, authentication and refresh handling, tenant/RBAC/module checks, company users and permitted role/status management, customers, suppliers, products/categories/units, warehouses/locations, inventory movements/transfers, quotations and sales orders, sales invoices/PDF generation, customer payments, purchasing/GRNs, supplier bills/payments/AP, expense/category recording, tax settings/calculation, accounts/journals, accounting periods/mappings, supported subledger posting, financial statements and operational reports/CSV.

This is the implemented scope, not a claim that every ERP feature or production integration is complete. Source entry points are registered in `backend/src/routes/v1/index.ts`; the existing 20-area test matrix below defines the future acceptance scope.

| Targeted correction | Current source outcome |
|---|---|
| Tax settings and tenant users | Real API-backed views/actions; tenant/permission enforcement; persistence success reported only after API success. No invented invitation delivery. |
| Expenses | Company-scoped list/create/detail/edit/categories, precise amount/date validation, replay/version checks and transactional audit. Persistence awaits its unapplied migration and approved permissions/fixtures. |
| Accounting audit | All 12 corrected sites use supported `event` plus JSON `details`, actor/company attribution and source traceability; mandatory audit failures propagate within transactions. |
| Referential actions | Nine Prisma declarations aligned with restrictive prepared SQL; prior static comparison matched 119 owning relations/119 foreign keys. No migration history rewritten. |
| Journal replay/precision | Tenant-scoped request fingerprint/source checks, draft-versus-posted distinction, Decimal calculations, header/line validation and transaction coordination. Unique conflicts are errors, not fabricated success. |
| Reporting authorization | Existing report and underlying read permissions protect JSON/CSV equally; strict tenant context and joined-record scopes; permission-aware UI. No new grants. |
| Reporting correctness | Complete bounded CSV queries; real calendar validation; explicit financial dates; half-open UTC ranges; exact decimal-string financial outputs; read-only repeatable-read snapshots; retained imbalance diagnostics and stronger CSV formula protection. |

Historical documents remain unchanged: [initial readiness report](OFFLINE-INTEGRATION-READINESS-2026-10-21.md) and [referential-action reconciliation](OFFLINE-REFERENTIAL-ACTION-RECONCILIATION-2026-10-21.md). Their audit/replay/precision/authorization/export/date findings describe earlier source and are superseded by the completed corrections above. Their unresolved policy and live-verification limitations remain applicable.

## Latest recorded offline evidence

Evidence is the successful tool output from the preceding correction, including checks rerun after interruption. It is not a fresh run, independent CI attestation or signed execution manifest created by this document.

| Check | Recorded result |
|---|---|
| Prisma schema validation | PASS using local offline tooling; no database connection. Client regeneration was unnecessary for the final reporting-only correction. |
| Backend build | PASS — root `npm run build:backend` / TypeScript compilation; generated application not started. |
| Frontend TypeScript/Vite build | PASS with environment-file discovery disabled for the offline build. Vite retains the >500 kB chunk warning: approximately 835.15 kB JavaScript / 193.58 kB gzip. |
| Reporting regression type-check | PASS — explicit TypeScript check of correctness, tenant-query and authorization regression files. |
| Accounting suite | **64 passed**, six files, `backend/vitest.accounting.config.ts`. |
| Reporting suite | **190 passed**, four files, `backend/vitest.reporting.config.ts`; includes **43 new correctness cases**. |
| Selected frontend suites | **39 passed**, six files: accounting 5, reports 7, expenses UI 7/transport 5, users 7, tax settings 8. Local offline configuration under ignored cache. |
| Total | **293 passing selected offline tests**. This is not the count of all tests in the repository. |
| Database/browser/Phase 4E execution | NOT EXECUTED as part of these offline corrections. No acceptance result is inferred from mocks. |

Tests use inspected database mocks, transport mocks or pure utilities. Actual PostgreSQL locking, constraints, transactions, role grants and Linux native dependencies remain unverified.

## Final blocker register

### A. Accounting-policy decisions

| Item | Effect on future testing / decision needed |
|---|---|
| Supplier input-tax eligibility/recovery | Automatic ledger posting of taxed supplier bills intentionally rejects pending approved policy. Test the rejection; do not expect input-tax-credit success. Bill recording/payment settlement can be tested independently. |
| Expense recognition and settlement | Expense-to-ledger auto-posting remains intentionally blocked pending accrual-versus-disbursement, settlement-evidence and tax policy. Expense recording/editing can be tested independently. |
| Classification and retention | Existing P&L COGS naming/code convention remains unchanged. Tenant purge, converted quotation retention, category mapping lifetime and audit identity retention are unresolved policy boundaries; do not test destructive retention behavior without explicit scope. |

These are policy/scope limitations, not evidence that the independent supported workflows are defective. Financial statements contain posted journals only; operational records are not automatically equivalent to recognized ledger transactions.

### B. PostgreSQL and concurrency verification

| Item | Required future evidence |
|---|---|
| Five pending migrations | Fresh authorized PostgreSQL 16 application in dependency order; actual schema/checksums, foreign keys, nullability, decimal limits and required runtime grants. Current applied state was not queried. |
| Index representation | Assess Prisma versus partial nullable request/source unique-index representation using the actual disposable schema. Non-null uniqueness already exists in prepared SQL; offline corrections did not rewrite indexes. |
| Transactions/replay | Real simultaneous manual/source posting, quotation conversion, payment/receipt races, unique errors, audit-failure rollback and sequence rollback. Company-row-lock permissions and connection/timeout behavior need verification. |
| Period concurrency | Overlap creation and close-versus-post race behavior remain unverified. No claim of a database exclusion constraint or serialized period lifecycle has been made. |
| Report snapshots | Verify repeatable-read/read-only behavior, actual query filters, totals, limit rejection and supported date boundaries on PostgreSQL. |
| Financial retention | Existing service immutability and foreign keys do not establish database-wide prevention of arbitrary direct deletion or header/line manipulation. Do not grant unrestricted mutation authority to the runtime. |
| Phase 4E execution path | Existing protected host launchers must not be repurposed or bypassed. A reviewed, authorized Linux-compatible path and exact scenario scope remain prerequisites for A–T execution. Earlier helper incompatibility evidence is not treated here as a newly verified current application defect. |

### C. Browser acceptance

- Real login, role/module/tenant navigation and permission revocation; clean isolated browser profiles and synthetic users only.
- Actual persisted tax settings, users, expense edits, quotation conversion and invoice/payment workflows after authorized migration/fixture setup.
- PDF rendering and downloads, complete CSV downloads, decimal-string display, validation/loading/error states and correct 401/403/400/413 handling.
- Expense reporting has no operational report endpoint and remains visibly unavailable; invitation delivery, expense auto-posting and statutory tax filing are not claimed capabilities.
- CSV limit: 10,000 output rows (including financial totals) and 8 MiB; oversize requests reject instead of truncating. Financial reports also bound accounts to 10,000 and source lines to 50,000; tax JSON is bounded to 50,000 source invoices. Larger scopes require narrower filters, not acceptance of partial totals.
- Financial statements require explicit dates and expose monetary values as decimal strings. Operational date filters are optional/open-ended UTC ranges; current stock balances are not historical inventory reports. No unsupported future-date ban or currency conversion was introduced.

### D. Infrastructure authorization

- **P0 NOT_APPROVED:** provider/region, disposable guest identity, budget/runtime/disposal limits, source allowlist, network/management isolation and evidence storage require explicit approval. No cloud account/resource action is implied.
- **P1 BLOCKED:** separately authorize exact PostgreSQL 16 initialization, database identity, migration owner/runtime/observer roles, migration application and synthetic setup. No reuse of the protected Windows cluster or retained databases.
- **T BLOCKED:** explicitly approve the exact integration cases, business mutations, fixture operations and any concurrency/fault tests. Functional testing approval does not automatically authorize protected Phase 4E A–T execution.
- Pin Node/npm, guest image, lockfile/source revision and Linux Prisma/Argon2 compatibility before future execution. Existing default environment fallbacks and database-backed test setup must not accidentally select host configuration.
- Historical A1 discrepancy remains an independent unresolved provenance issue. New source checks or this handoff do not resolve it.

## Confirmed source-level testing blockers

No remaining confirmed source defect from the completed targeted correction list is known to prevent **all** future functional integration testing. This is a consolidation statement, not a new comprehensive audit or defect-free certification.

The missing expense-report endpoint prevents acceptance of that specific unavailable feature. Intentional accounting-policy guards prevent only their prohibited success scenarios. Migration/index execution, period races, native Linux compatibility and a Phase 4E runner are unresolved verification/execution prerequisites, not newly invented implementation tasks. Any actual failure discovered later must be recorded before deciding whether a separate correction is necessary.

## Preserved migration sequence

All existing source changes and migration SQL are preserved. The following five artifacts remain **unapplied according to the supplied project status**, not a database query:

1. `20261021180000_expense_recording`
2. `20261021200000_quotations_management`
3. `20261021220000_accounting_general_ledger`
4. `20261021230000_accounting_periods_and_sales_posting`
5. `20261021235000_supplier_finance_and_expense_posting`

On a future authorized fresh database, the 13 historical migrations precede these five. No existing database, migration history, signed checkpoint or retained evidence may be reset or altered by implication of this sequence.

## Future authorized testing sequence

1. Obtain explicit P0 approval for the isolated environment and cost/security boundaries. Freeze the approved source/lockfile/migration package without secrets, host configuration or protected evidence.
2. After separate P1 approval, initialize only the approved disposable PostgreSQL target. Record guest identity, version, cluster system identifier, endpoint/port, database name/OID and role privileges; mismatch stops work before application/fixture writes.
3. Separately authorize/review migration application and synthetic reference/activation/user/permission/business fixtures. Apply only the approved sequence; reconcile schema, grants and initial financial/inventory/audit baselines. No automatic reset or broad seed.
4. Authorize guest-only backend/frontend startup and confirm health, API target, CORS, module entitlements and normal synthetic authentication. Do not start/restart existing host services or reuse host sessions/secrets.
5. Obtain T approval for the selected cases below. Run supported cases in dependency order; distinguish expected rejections, policy blocks, infrastructure failures and NOT TESTED. Phase 4E concurrency/fault execution requires its own cleared scope/guards.
6. Reconcile exact amounts, dates, tenant records, audit deltas, permissions and inventory/PO/GRN effects; retain redacted evidence independently. Stop on unexpected identity, unauthorized access, financial mismatch or ambiguous execution; no automatic suite rerun or permission broadening.
7. Export approved results, then retain/stop/dispose only under explicit identity-bound retention/disposal authorization. A failure does not authorize cleanup or recovery against protected resources.

### Acceptance checklist — existing 20 functional areas

For every applicable area include authorized success, validation/rejection, missing permission/module, foreign tenant access, failed-operation non-mutation and supported replay behavior. Do not invent idempotency guarantees for endpoints without such a contract.

| # | Area | Acceptance focus |
|---|---|---|
| 1 | Company registration/activation | Synthetic eligible/expired/consumed codes, atomic onboarding and correct country/currency. |
| 2 | Authentication/refresh | Login/me/logout/expiry; refresh scenarios only within separately authorized security scope. |
| 3 | Tenant isolation | Own versus foreign identifiers, client company-selector tampering and no foreign effects. |
| 4 | Users/roles | Real list/create/status/role operations; no escalation or last-active-admin loss. |
| 5 | Customers/suppliers | Company ownership, validation, codes, references and deactivation. |
| 6 | Products/warehouses | Units/categories/locations, tenant references, prices and uniqueness. |
| 7 | Inventory movements | Receipts/issues/adjustments/transfers; four-decimal quantities, balances and atomicity. |
| 8 | Quotations/sales orders | Draft/edit/conversion, one linked order, replay and concurrent conversion. |
| 9 | Sales invoices/PDF | Draft/finalization, taxes, stock effects, repeat rejection and actual PDF rendering. |
| 10 | Customer payments | Partial/full settlement, excess/concurrent rejection and balances. |
| 11 | Purchase orders/GRNs | Confirmation, partial/full receipt, overreceipt rejection and movement replay. |
| 12 | Supplier bills/payments | India 118/UAE 105 fixtures, partial/full settlement, duplicate GRN and overpayment rejection, UTC dates, unchanged inventory. |
| 13 | Expenses | Categories, precise create/list/detail/edit, request/version conflicts and audit; no implied payment/posting. |
| 14 | Tax settings/calculation | Actual persisted reload, permissions, India GST/UAE VAT and inclusive/exclusive calculations. |
| 15 | GL journals | Balanced draft/post/source operations, conflicts, immutable posted state, exact header/lines and mandatory audit rollback. |
| 16 | Accounting periods | Date overlap, closed-period rejection, concurrent close/post and tenant boundaries. |
| 17 | Trial Balance | Posted/date/tenant scope, exact totals, parent exclusion and honest imbalance diagnostics. |
| 18 | Profit & Loss | Explicit date boundaries, existing approved classification, exact signs/totals and posted-only scope. |
| 19 | Balance Sheet | Assets/liabilities/equity/earnings reconcile; no fabricated balancing entries. |
| 20 | Operational reports/CSV | Underlying read permissions, complete filtered exports, limits, UTC/leap dates, formula safety and exact display; mark expense report unavailable. |

## Go / no-go criteria

**GO for handoff:** completed bounded source corrections and recorded offline checks are available for planning a controlled integration run. No further implementation is initiated by this document.

**GO for a particular future case only if:** its environment, target, runtime/grants, migrations/fixtures, test operations and evidence/disposal boundaries are explicitly approved; identity and preflight checks pass; required policy is settled or the case tests the existing policy rejection.

**NO-GO:** any gate remains uncleared; protected-resource access is possible; target/provenance/configuration is ambiguous; an execution path is unreviewed; required evidence is missing; or a case expects a deliberately unavailable/policy-blocked capability to succeed. Missing live evidence cannot be converted to PASS through offline tests. No deployment/release acceptance is granted.

**Governance unchanged:** Historical A1 **UNRESOLVED**; P0 **NOT_APPROVED**; P1 **BLOCKED**; T **BLOCKED**.

Only this handoff document was added during consolidation. No tests/builds were rerun, business logic or migration SQL changed, database accessed, infrastructure provisioned, Phase 4E executed, deployment performed, or commit/push made. Stop here pending explicit future authorization.
