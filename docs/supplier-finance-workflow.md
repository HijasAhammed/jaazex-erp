# Supplier finance implementation

## M1 ? Bills

Routes: /purchases/supplier-bills, /new and /:id. Navigation and pages require
Purchasing entitlement and explicit supplier invoice permissions. Global COMPANY_ADMIN
identity is not a permission shortcut for this module. Current company/user/permission
changes remount scoped data and cancel pending reads.

GET /supplier-invoices supports search, supplierId, status, invoice-date from/to (inclusive),
page and limit. GET /supplier-invoices/receiving-options requires a tenant-owned active
supplier and returns paginated completed GRNs, four-decimal received/billed/available
quantities and historical costs. POST /supplier-invoices/preview calculates supported taxes
without persisting an invoice. GET /supplier-invoices/:id/finalization-preview requires
read + finalize; POST /:id/finalize remains the only finalization action.

Creation selects supplier, completed GRN and quantities; a server preview precedes Save
Draft. A frozen request ID/payload is retained on uncertain save failures. Drafts do not
reserve quantities; finalization rechecks them. Finalization always requires a confirmation
showing a current server preview. Money rendering and comparisons retain decimal precision.
Tax support is regular domestic GST/VAT, tax-exclusive billing, validated configured categories;
unsupported configurations fail explicitly. Synthetic registrations exist only in tests.

No populated writes or process restarts are part of implementation. Browser acceptance needs
separate approval for restart and actual draft/finalization transactions. Automated frontend
tests use synthetic Axios responses and do not establish a real browser acceptance result.

## M2 ? Supplier payments

POST /supplier-payments requires supplier_payments.read + supplier_payments.create +
supplier_invoices.read and Purchasing. GET collection/details require supplier_payments.read.
The optional expectedBalance decimal string is a consent precondition under the invoice lock;
a stale UI snapshot returns SUPPLIER_PAYABLE_CHANGED without recording a payment. It is included
in the canonical payload hash and does not weaken authoritative ledger/overpayment checks.
The internal allowlist adds only these two payment permissions; no standard global role
receives them. Protected populated provisioning remains separately approved.

A payment uses requestId, supplierInvoiceId, supplierId, positive two-decimal-string amount,
company-base currency, date-only paymentDate, method, optional referenceNumber and notes.
Dates before invoice date fail. Request ID plus canonical payload hash provides durable
idempotency: same payload replays, conflicting reuse returns 409. One transaction locks
request ID, locks invoice, validates ledger sum against paid/balance, inserts payment,
updates only paidAmount/balanceAmount/status and creates mandatory audit. Failure rolls all
back, including numbering. Partial payments become PARTIALLY_PAID; exact completion PAID.
No invoice tax/total/line or stock/GRN is changed. No deletion/refund/reversal API exists.

Migration 20261013200000_supplier_payment_idempotency adds nullable request metadata,
a pair check, tenant request uniqueness and a tenant invoice/date index. Legacy rows stay
unchanged. Existing globally unique payment numbers are preserved; new numbers include
the tenant company code plus tenant-local sequence. The migration is NOT applied to the
populated database. It must pass separate preflight, protected backup/recovery and approval
before runtime payment operations. No new table/runtime privilege grant is needed.

## M3 ? Payment UI

/purchases/supplier-payments and /:id provide paginated register/details. Supplier bill
payment history requires supplier_payments.read. Recording additionally requires create,
bill read, a finalized outstanding bill, Purchasing access and explicit user confirmation.
Forms compare decimal strings using integer minor units. Local pending operations contain
only financial request metadata, scoped by company/user/bill; no authentication tokens.
Web Locks coordinate tabs. Inputs remain frozen after uncertain responses/reloads. Retry
reuses the exact request ID and payload; GET /supplier-payments/request/:requestId can
resolve a recorded outcome. An absent lookup does not authorize discarding uncertain work.
Successful settlement refreshes bill, history and financial views. There are no automatic
payment submissions, reversals or deletes.

## M4 ? Current accounts payable

GET /dashboard/accounts-payable requires Purchasing + supplier_invoices.read +
supplier_payments.read and customer-tenant identity. It accepts page/billPage/limit,
supplierSearch and billWindow=overdue|upcoming|all. Summary covers all tenant recognized
bills; filters apply to the paginated supplier and bill tables only. No client company ID
or arbitrary historical as-of parameter is accepted. Money is always decimal strings.

Recognized statuses are FINALIZED/PARTIALLY_PAID/PAID with finalizedAt. Draft/cancelled bills
are excluded. For each recognized bill, outstanding = tax-inclusive total - sum(recorded
payments). Stored paid/balance/status and supplier/tenant/currency relationships must match;
otherwise reports fail closed. No currency mixing or double counting. Payments are posted
when recorded; paymentDate is a business label, not a scheduling instruction. This endpoint
is a current snapshot, not a historical report.

Reporting uses company-local calendar dates: Asia/Kolkata for India, Asia/Dubai for UAE.
Invoice dueDate is date-only at UTC midnight. Due today is current; overdue starts tomorrow.
Due soon is today through 7 days ahead inclusive. Aging is current, 1?30, 31?60, 61?90 and
more than 90 days overdue. All buckets are returned even when zero. Required schema due dates
cannot be missing; malformed legacy recognized rows fail integrity checks.

Summary contains outstanding/overdue/dueSoon amounts, outstanding/unpaid/partially paid/paid
bill counts. Supplier balances and overdue/upcoming bill lists use SQL aggregation and
backend pagination in one repeatable-read snapshot. The existing financial-summary adds
available AP amount/overdue only when the caller has both supplier read permissions and
Purchasing entitlement; otherwise its prior unavailable shape is preserved. Sales/AR
calculations are unchanged.

Historical trend is explicitly unavailable: no snapshot/reversal history supports a reliable
historical payable series. No charting dependency is added; aging/supplier bars use existing
exact-money/approximate-geometry conventions. Existing reports are demo shells with no
verified export infrastructure; CSV export is not added in this increment.

## Deployment and browser acceptance (separate approvals)

1. Review migration 20261013200000_supplier_payment_idempotency against the populated
12-migration database with read-only checks, confirm no legacy request/numbering conflicts,
create a fresh protected backup and rehearse restoration into a new recovery database.
2. Obtain explicit approval to stop writers and apply only that migration via the guarded
isolated migration launcher. Reconcile all business counts/hashes/stock/GRN and all 13
migration checksums. Never reset, seed or migrate original/recovery databases.
3. Separately approve tenant-bound supplier_payments.read/create provisioning for the
uniquely verified target user only. Definitions/grants/audit are one reviewed transaction;
no global role mappings or extra runtime table privileges are needed. Existing invoice
read/create/finalize grants must remain intact.
4. Separately approve a guarded backend restart. The running server does not load these
new routes automatically. Frontend source uses Vite HMR; do not restart it automatically.
Reload the browser after approved rollout. Production deployment/push remains unapproved.
5. Use the legitimate browser login; verify /auth/me effective permissions and Purchasing
entitlement, bill/payment lists and empty AP first. Never extract/share browser tokens.
6. Separately approve any tenant tax correction or real test transactions. Use valid configured
business tax details; never disguise fictional registrations as genuine. Unsupported tax
scenarios should fail clearly. No real drafts/payments/finalizations are created by verification.
7. Under explicit transaction approval: preview and save one draft, review details/allocations,
confirm finalization, verify unchanged stock, record a partial then full payment with independent
request IDs, verify payment history and exact AP reduction. Verify other tenants cannot read
these bills/payments. Use synthetic fixtures instead for automated acceptance.
8. Check rejected/uncertain network responses, duplicate clicks and page reloads; retain the
same pending payment ID/payload and resolve with replay/read-only lookup. Check aging/due-date
boundaries and INR/AED rendering. Browser acceptance is NOT claimed by unit/integration tests.

The current protected backup predates these source changes and permission additions; do not
use it as evidence that migration 13 has been applied. New schema is tested on disposable
DBs only. Partial deployment is unsafe for payment writes until the additive migration is approved.
