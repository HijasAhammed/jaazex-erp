# Guarded browser acceptance — implementation only

Phase 4D-3G8A implements a separate environment; it does not authorize executing it.
No database, roles, fixtures, checkpoints or running services were created during
implementation. Existing development launchers, ports 5100/3001 and credentials
are unchanged. No package.json aliases were added.

For the five-migration DB ownership review and four-company protected browser
specification, see [Stage 2 migration and four-tenant review](stage2-migration-and-four-tenant-review.md).
This is review material only; no guarded operation is authorized.

## Current isolated CI evidence — no protected Stage 2 authorization (2026-10-29)

The exact isolated security commit `c5f9d4f` passed both GitHub Actions
checks: [PostgreSQL tenant, rollback and authenticated HTTP acceptance](https://github.com/HijasAhammed/jaazex-erp/actions/runs/40928881610)
and [dependency/build/security checks](https://github.com/HijasAhammed/jaazex-erp/actions/runs/40928881231).
The tenant HTTP test now rejects conflicting company selectors supplied
via query/header or query/header/body and confirms a denied body-conflict
attempt leaves the original invoice DRAFT. These checks use GitHub-hosted,
disposable CI resources; they are **not protected browser Stage 2 evidence**.

**Protected browser readiness gate (all remain open):**

| Gate | Current evidence | Required before Stage 2 approval |
| --- | --- | --- |
| Migration compatibility | Source reviewed; 18 repository migrations versus 13 pinned launcher migrations | Independently review the five later migrations, fixture compatibility and hashes; explicitly approve any launcher change |
| Four protected companies | Four synthetic accounting descriptors and separate disposable CI rows only; protected launcher still seeds three | Review actual registered India, UAE, restricted India and unregistered India protected fixtures, roles, grants, tax and entitlement baselines |
| Financial reconciliation | Read-only guarded snapshot includes ledger balancing, audit, source-document reconciliation; CI service and in-memory tests pass | Stage 2 validation against the actual protected fixtures, including failed writes, postings, report totals and signed checkpoints |
| Real application workflows | Some signed-in HTTP acceptance on isolated CI, not browser sessions | Browser invoice/tax UI, PDF, reports, navigation, login/session refresh, and cross-tenant/restricted-user refusal |
| Finance policy | Supplier input-tax eligibility and expense-to-ledger recognition intentionally blocked | Separate explicit tax/expense policy decisions and matching positive/negative posting acceptance |
| Operator authorization | No permission to provision guarded Stage 2 resources | Separate approval for database/role creation, schema migrations, fixture/grant writes, service startup and financial actions |

Do not infer approval from green CI, source review, migration success in
disposable CI, or PR status. Keep the PR draft and the live preview unchanged.

## Current branch compatibility blocker (2026-10-29)

**DO NOT RUN the browser-acceptance commands below against the current checkout.**
This is a preserved implementation/reference procedure, not approval to execute.
The launcher pins **13** reviewed migrations but the current repository checks in
**18**. Its `localMigrations()` check refuses with `UNEXPECTED_LOCAL_MIGRATION`
before protected credential loading, any database creation, migration, fixture
write or service startup. The refusal is intentional; do not bypass it by
removing migrations, downgrading the schema, changing hashes without review, or
reusing a previously prepared database.

Five later migrations require independent schema/fixture/permission/reconciliation
review before updating the launcher and its pinned checksums:

- `20261021180000_expense_recording`: expense categories, expenses and tenant keys.
- `20261021200000_quotations_management`: quotations and quotation lines.
- `20261021220000_accounting_general_ledger`: accounts and journal ledger.
- `20261021230000_accounting_periods_and_sales_posting`: periods, account mappings and journal posting identity.
- `20261021235000_supplier_finance_and_expense_posting`: finance/expense mapping changes.

Review the synthetic fixture seed, roles/permissions and entitlements, runtime
grants for new tables, immutable stock baseline, financial posting baseline,
journals and posting audit invariants, and all acceptance scenarios. After
code changes, run only the documented **non-database refusal/unit tests**
until separate Stage 2 authorization explicitly covers the new disposable
database, roles, migrations, fixtures, service startup and financial writes.
The isolated GitHub Actions workflow runs these refusal tests before its
own unrelated disposable CI database migrations; it does not authorize
the safeguarded local browser environment.

## 18-migration accounting and fixture review (2026-10-29)

This is a source review, **not** sign-off to re-pin the migration list or
run Stage 2. The checked-in database migrations have run successfully only
in disposable CI tests; the protected local browser acceptance launcher
still pins 13 and must refuse current checkouts.

| New migration | Browser compatibility findings | Remaining evidence |
| --- | --- | --- |
| `20261021180000_expense_recording` | Adds expense categories/expenses with tenant-composite foreign keys and request-id uniqueness. Current three fixtures create no expenses. | Explicit Expenses entitlement and per-user grant scenario, expense audit + idempotency, and financial-policy decision; expense ledger posting remains blocked. |
| `20261021200000_quotations_management` | Adds quotes/lines; existing fixtures have suppliers but **no customers or sales quotations**. | Add disposable customers, quotation conversion tests and cross-tenant read/write denial without changing PO/GRN baseline. |
| `20261021220000_accounting_general_ledger` | Adds accounts, journal entries and lines. The guarded read-only snapshot **now validates** posted journal balancing, owner/currency, sources and matching posting audits. | Validate actual protected fixture account/GL baselines and failed writes under separately authorized Stage 2; offline and disposable CI tests do not prove browser acceptance. |
| `20261021230000_accounting_periods_and_sales_posting` | Adds accounting periods, company account mappings and source uniqueness. No accounting periods or account mappings are prepared by current fixture. | Controlled per-tenant open periods, mapped accounts, cross-tenant account rejection and idempotent source posting tests. |
| `20261021235000_supplier_finance_and_expense_posting` | Adds AP, input-tax and inventory-clearing mappings, and expense category/account mapping. Existing India/UAE supplier bill fixtures are both **taxed**. | Taxed supplier-bill GL posting intentionally fails with `INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED`; do not treat it as an accepted GL posting scenario. Supplier payments need separate mapping and posted-entry checks. |

**Access review:** The accounting API previously checked `accounting.*`
permissions but not the subscription module `accounts`. The candidate
branch now adds `requireModule('accounts')` to every accounting route,
including financial reports; a dedicated signed-in disposable HTTP
regression checks that a disabled module blocks accounts, posting and
reports. This source change is **not deployed**.

**Fixture and reconciliation gaps:** The three existing fixtures cover
registered India GST, UAE VAT and a restricted registered India user.
They do not cover an India **unregistered** company, real sales billing
and Reports navigation, a browser refresh cycle, or an approved GL
posting flow. The signed checkpoint still treats stock, PO/GRN, roles
and grants as immutable; the new ledger summary separately checks
posted journals. Expense/quotation state, GL periods and account
mappings are not yet covered by a reviewed protected baseline.
Extend those fixtures and financial policy tests before any new
launcher pin.
Avoid falsely treating a successful generic `verify` as proof of
GL balances or cross-tenant financial isolation.

**Gate:** No migration checksum edits, no change to `MIGRATIONS`,
no local browser startup, no new administrator credentials, and no
hosted database changes are authorized by this review.

## Offline ledger reconciliation and fourth fixture plan

The source-only `backend/scripts/browser-ledger-contract.cjs` introduces a
**pure, zero-I/O** validation contract for the 18-migration accounting model.
It rejects cross-company journal accounts, currency mismatches, unbalanced or
fractional-cent posted lines, duplicate source/request identities, incomplete
posting metadata and absent/duplicate/mismatched tenant-bound posting audits.
Totals are calculated separately for each company and currency, never summed
across INR and AED. Its current source-specific audit rules cover manual,
sales invoice, customer payment, supplier invoice and supplier payment postings.

The same module exports four **proposed protected-browser scenario descriptors**
(registered India GST, UAE VAT, restricted India and unregistered India).
A separate GitHub-hosted disposable PostgreSQL CI test creates synthetic rows
for those four scenarios, and signed-in CI HTTP tests cover unregistered India
tax behavior. The protected browser launcher still provisions only three
fixtures; no fourth protected fixture or real browser tax/PDF acceptance exists.

The validator is now **wired to the guarded launcher read-only snapshot**:
the snapshot loads companies, accounts, journal entries with lines and audit
records in its existing protected transaction, and records the reconciled
`ledger` summary in the signed baseline checkpoint and verification reports.
An absent ledger baseline fails checkpoint validation; an absent journal model
or incomplete/incorrect posted ledger rejects snapshot creation. Posted totals
are checked per company/currency and may grow after permitted browser actions,
so they are **not** compared to the initial zero-postings baseline as an
immutable inventory invariant.

`backend/tests/browser-ledger-contract.test.cjs` tests pure contract
scenarios, and `backend/tests/browser-acceptance-launcher.test.cjs`
exercises its read-only snapshot integration with mocked Prisma model
responses. **No guarded database was initialized or accessed by these
tests.** Scenario descriptors remain planning-only; no company or grant
was created. This source integration alone does not prove the 18-migration
runtime, tax correctness, finance policies, or real browser acceptance.
The contract is already wired into the protected read-only snapshot's
source code. Before any separately approved 18-migration repin or Stage 2
execution, independently review migration compatibility, add and validate
the actual protected fourth fixture, verify accounting periods/mappings,
resolve the blocked finance policies, and collect real-browser evidence.

## CI-only signed-in unregistered India verification

A dedicated scenario in `backend/tests/http-auth-tenant.test.cjs`
extends the existing **disposable GitHub Actions PostgreSQL** acceptance
test (localhost:55432 only, `jaazex_erp_test_ci_acceptance`).
It sets the test company's India tax config to
`isRegistered=false`, `taxRegistrationType=UNREGISTERED`,
`taxRegistrationStatus=INACTIVE` and `gstin=null`, then exercises
real signed-in `POST /api/v1/tax/calculate` and
`POST /api/v1/invoices` requests with a product whose metadata
has the ordinary 18% GST rate.

Expected invariant: the tax preview and persisted draft invoice use
`taxRegime=NONE`, `taxTreatment=UNREGISTERED`, no seller GSTIN,
zero GST components and INR 200.00 due on two INR 100.00 units.
A separate tenant's existing invoice count must not change.
These are **software behavior assertions, not a legal determination of
GST-registration eligibility**.

This independent CI test **does not create or authorize the fourth
protected browser fixture**, run the browser process, approve migration
repins or connect to local/hosted databases. Actual unregistered-company
browser setup, UI tax display, invoicing/PDF and billing-policy review
remain outstanding.

## Four-company accounting rehearsal in isolated CI

A separate test, `backend/tests/postgres-accounting-fixtures.test.cjs`,
runs **only** inside the GitHub Actions disposable PostgreSQL service
(`127.0.0.1:55432/jaazex_erp_test_ci_acceptance`), following full
local-address, test-mode and CI marker assertions. It creates four new
fictional CI-only companies using the in-memory scenario descriptors:
registered India, UAE VAT, restricted India and unregistered India.
No real credentials, subscriptions, permission grants or browser sessions
are created.

The scenario also creates synthetic Chart of Accounts, company account
mappings, and October 2026 accounting periods for India unregistered and
UAE tenants. It checks foreign-tenant account rejection, overlapping
period rejection, balanced/manual journal posting, request-id replay
without duplicate audit, conflicting request refusal, foreign account
refusal, closed-period rejection, and unaffected UAE posting. It feeds
real disposable-PostgreSQL journal and audit data into the existing
ledger reconciliation contract to verify tenant/currency separation.
This is **service-level acceptance**, not signed-in accounting UI or
browser acceptance.

These are **not the fourth protected browser fixture**, and no data
from this CI scenario may be copied into or used as approval for the
guarded Stage 2 launcher. The launcher retains 13 migration pins and
must still refuse 18-migration checkouts before credential loading.
The company role/permission and tax settings also require dedicated
future browser scenario review before any actual fixture activation.

## CI-only source-to-ledger policy rehearsal

`backend/tests/postgres-ledger-source-posting.test.cjs` is a separate
**GitHub Actions disposable PostgreSQL-only** service-level regression.
It asserts strict CI/test/database identity before connecting; it creates
two fictional companies (India INR, UAE AED), separate accounting
mappings/periods, and **directly seeded structural source documents**.
It verifies successful journal postings, precise debit/credit totals,
request-id and source replay without extra entries/audits, and
cross-company denial for sales invoices and supplier payments.

Policy refusals are checked against actual transactions: a DRAFT sales
invoice cannot post; a UAE supplier bill with VAT **must fail** with
`INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED`, and expense-to-ledger
posting **must fail** with `EXPENSE_POSTING_POLICY_BLOCKED`.
Rejected operations must create no journal or posting audit. Untaxed
synthetic supplier bills and a separately seeded payment are reconciled
with posted customer finance records per company/currency by the
read-only `browser-ledger-contract.cjs` validator.

**Limitation:** The source documents are seeded directly with the CI-only
Prisma client to isolate accounting service policy checks. This is
**not end-to-end supplier receiving, tax eligibility, payment allocation
or UI acceptance**, nor evidence that structurally seeded invoices
satisfy all normal business workflow rules. The actual guarded browser
fixture and 18-migration repin remain blocked pending separate approvals.

## Read-only ledger/source-document identity verification

A separate pure, zero-I/O `backend/scripts/browser-ledger-sources.cjs`
validator checks posted sales invoice, customer payment, supplier bill and
supplier payment journals against their **actual source document IDs, tenant,
currency, amount and UTC business date**. It rejects missing/duplicated
sources, wrong company, altered values and unauthorized posting statuses;
payments also require a matching tenant-owned source invoice and
customer/supplier identity.

The guarded browser snapshot supplies all four collections from the
**same read-only transaction** as its existing stock, AP and GL checks.
The read-only source-check count is included in the report. Dedicated
in-memory regression tests cover all source types and failure paths.
This is not authorization to repin 13 to 18 migrations, provision any
protected fixtures, run Stage 2 or merge/deploy.

## Disposable-PostgreSQL source-document reconciliation evidence

The `backend/tests/postgres-ledger-source-posting.test.cjs` suite now
retrieves **actual persisted** sales invoices, customer payments, supplier
invoices and supplier payments from the GitHub Actions disposable database
and passes them, with the posted journals, into the same pure
`validateLedgerSources` function called by the protected browser snapshot.
The expected four posted source documents reconcile by company, currency,
amount, UTC business date, posting status and payment-parent identity.

Additional **in-memory-only tampering** in that PostgreSQL test confirms
that wrong invoice amounts, payment dates, tenant ownership, payment parent
links and draft source statuses are rejected without modifying any persisted
financial record. It also confirms no ledger entry was created for the
taxed supplier bill blocked by the unapproved input-tax eligibility policy.

This verifies the source validator against data from the isolated CI
database, **not** the protected browser checkout, normal customer/supplier
document-generation workflows, actual GST/VAT policy approval, or a live
Render service. The 13-versus-18 guarded migration blocker stays intact.

## Commands (only after separate Stage 2 authorization)

Run from `D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code`. The operator must first provide
an explicitly approved, protected JSON credential file containing a single `url`
property. Its URL must authenticate PostgreSQL administrator `postgres` directly
to `127.0.0.1:5432/postgres?schema=public`. Prepare that file through a separately
approved secure local procedure; never paste its contents, put its URL/password
in command arguments, or commit it. The launcher does not read backend/.env or
any development credential file, and does not discover credentials automatically.
The file ACL must permit only the current Windows user and SYSTEM.

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
$env:JAAZEX_BROWSER_ACCEPTANCE_APPROVED = '4D-3G8-STAGE2'
$env:JAAZEX_BROWSER_ADMIN_CREDENTIAL_FILE = '<absolute path to approved protected credential file>'

# One-time creation, thirteen migrations and synthetic initialization:
node backend/scripts/browser-acceptance.cjs prepare --confirm-new-disposable

# Separate persistent terminals, with the same two explicit environment settings:
node backend/scripts/browser-acceptance.cjs backend
node backend/scripts/browser-acceptance.cjs frontend

# Read-only reconciliation at baseline and after every acceptance stage:
node backend/scripts/browser-acceptance.cjs verify
```

Do not run these commands under the current implementation-only authorization.
The marker is an operator acknowledgement, not a substitute for chat approval.
Unset inherited DATABASE_URL, TEST_DATABASE_URL, DIRECT_URL, NODE_OPTIONS and
JAAZEX_ISOLATED_DEV before an authorized run; such overrides are refused.
Unknown commands, arguments, database selectors and port overrides are refused.

## Identity, storage and refusal rules

Administrator connections use only the neutral catalog, PostgreSQL 16, local IPv4
port 5432 and cluster `7693253845535830348`. The generated target must match
`jaazex_erp_test_<13-digit timestamp>_<8 hex characters>` and must not exist.
Original, populated development, recovery and retained test databases are never
selected. A new database is created from template0 with a new migration owner
and a separate nonprivileged runtime login. Role creation is a cluster operation
on the neutral catalog, affecting only the two newly generated roles.

Private state resides in ignored `node_modules/.cache/browser-acceptance.local/`.
The directory is restricted to the current Windows user and SYSTEM before secrets
are written. Existing paths/symlinks and broad ACLs fail closed. Files are created
exclusively, with restrictive inherited ACLs; POSIX environments require private
mode bits. Files include a preparation-attempt record, created database identity,
independent random secrets, protected fixture logins, and an HMAC-signed ready
checkpoint. The checkpoint pins database name/OID, cluster, role names, all thirteen
reviewed migration checksums, fixture identities and reconciliation baseline.
Only a valid ready checkpoint permits service startup or verification.

The attempt directory prevents accidental second preparation or automatic resume.
If any preparation stage fails, stop. Partial roles/database are retained for
inspection; do not delete the checkpoint, retry blindly, drop or reset anything.
Recovery/cleanup requires a separately reviewed operation. The checkpoint MAC
protects against accidental edits; the authorized user/SYSTEM who can read its
key remains trusted. It is not protection against compromise of that account.

Migration execution uses a scratch schema outside application .env discovery,
only the thirteen pinned migrations, and only the freshly identity-verified target.
Unknown local migrations or modified SQL refuse execution. There is no db push,
reset, automatic application seeding, or permission-provisioning endpoint.

## Test services

Backend binds only `127.0.0.1:5101`, CORS origin `http://127.0.0.1:3002`.
NODE_ENV=test requires DATABASE_URL to equal the explicitly selected TEST_DATABASE_URL.
The application dotenv call is disabled only inside the separate launcher process
after complete explicit environment installation, so it cannot fill gaps from
backend/.env. Existing secret validation remains active. JWT access/refresh secrets
and activation salt are independent random values; legacy activation is absent.

Administrator/migration credentials are excluded from the backend environment.
The runtime login has no administrative privileges, memberships, schema creation
or ownership. DML privileges are confined to the new database's application tables;
user_permission_grants and migration metadata are read-only. These are test roles,
not a production least-privilege provisioning design. PostgreSQL PUBLIC defaults
may permit connection attempts to other databases; no privileges or ACLs on other
databases are changed, and this launcher never targets them.

Frontend binds only `127.0.0.1:3002`, with strict port selection. It explicitly
disables development Vite config and env-file discovery, supplies React support,
sets the public API URL to `http://127.0.0.1:5101/api/v1` and overrides /api proxy
to port 5101. Sensitive files and the entire private checkpoint directory are denied.
Only public/safe operating-system variables reach Vite. Browser cache is separate.
No existing server is stopped. A conflicting port fails rather than selecting
another port. Stop only these test terminals with Ctrl+C after approved testing.

## Synthetic initialization and browser scenarios

Reference seeding runs explicitly only during prepare in the new empty database.
It creates no default-password owner or activation code. A synthetic platform
actor authorizes audited fixture grants. Three customer fixtures are created:

| Fixture | Currency/tax | Access | Receiving baseline |
| --- | --- | --- | --- |
| India admin | INR, domestic 18% GST | Five tenant-bound supplier finance grants | 1 unit at 100.0000 |
| UAE admin | AED, 5% VAT | Same five grants, own tenant only | 1 unit at 100.0000 |
| Restricted India employee | INR, domestic GST | Existing employee role, no added grants | 1 unit at 100.0000 |

Each has a supplier, category, unit, warehouse, stock-tracked GOODS product,
received PO and completed GRN generated through the receiving service, with a
coherent stock ledger. Structure-only GST/TRN examples are synthetic, not actual
registrations. Valuations are reported separately by company and currency; INR
and AED are never combined as a monetary total. Preparation creates no supplier
invoice/payment or authentication session.

Use a new browser profile at port 3002. Retrieve fixture credentials locally from
the protected fixture-logins.json, enter them in the normal login form, and never
send them in chat or export cookies/local storage/network authentication data.
No tokens are manually signed or copied from existing sessions. No supported
browser automation connector is currently available; manual browser execution
and separate real API/database evidence will be needed.

Create/finalize one bill for each authorized tenant. India: subtotal 100.00,
CGST 9.00, SGST 9.00, total 118.00. UAE: subtotal 100.00, VAT 5.00, total 105.00.
Verify draft AP exclusion, finalized AP recognition, partial payment (India 40.25
leaving 77.75; UAE 40.25 leaving 64.75), overpayment rejection, final settlement,
same-request replay with identical payload, no duplicate payment/audit, duplicate
GRN billing rejection, and cross-tenant/restricted-user denial through normal logins.
Do not edit tokens or tenant identities. Browser retry simulation must preserve the
same UUID and payload; do not repeatedly submit new payments to imitate replay.

Choose due dates relative to each tenant's current reporting date to inspect AP
aging before settlement. The existing deterministic automated boundary tests
remain the authoritative yesterday/today/tomorrow/seven/eight-day and exact
India/UAE midnight checks; do not freeze authentication clocks in the browser server.
The three initial GRNs support primary workflows, not an unlimited collection of
additional billing/aging/rounding experiments. Extra fixtures require explicit
scope approval; do not reuse already fully billed GRNs as valid new bills.

After every stage, verify creates a separate protected report using a read-only
transaction. Inventory, stock ledger, PO/GRN, roles, permission definitions/mappings
and tenant grants must match their original counts/hashes. It reconciles bill
paid/balance values against recorded payment amounts and tenant/supplier/currency
ownership, and checks new payment dates are exact UTC midnight. Financial records
and audit counts are reported rather than compared to the initial zero baseline;
expected stage-specific amounts, statuses, AP aging, audit events and HTTP results
must still be compared with the scenario evidence. A successful generic verify
alone does not establish full accounting/browser acceptance.

## Implementation validation and rollout gate

```powershell
node --check backend/scripts/browser-acceptance.cjs
node --check backend/scripts/browser-acceptance-fixtures.cjs
node --test backend/tests/browser-acceptance-launcher.test.cjs
```

These dedicated tests use pure guard checks and real-process refusals, with no
database connection, migration, fixture initialization or service startup.
Live Windows ACL creation, role/migration privileges, fixture execution and Vite
startup remain unverified until separately approved Stage 2. Stage 2 must authorize
new roles/database, migrations, synthetic fixtures/grants and test services.
Browser financial writes require explicit authorization too. Do not declare the
supplier-finance phase accepted from static/refusal tests.
