# Supplier invoice finalization ? Phase 4D-3B2

## Existing architecture and scope

SupplierInvoice already has DRAFT/FINALIZED/PARTIALLY_PAID/PAID/CANCELLED status,
finalizedAt, persisted tax components, totalAmount, paidAmount and balanceAmount.
SupplierInvoiceLine already allocates to exactly one GoodsReceiptLine; the existing
unique invoice/GRN-line index prevents duplicate allocations within one invoice.
Drafts can reference the same received quantities without reserving them. No new
schema or migration is required. The existing invoice row represents the payable;
there is no general ledger or separately posted AP entry in this increment.

## API and permission

POST /api/v1/supplier-invoices/:id/finalize with an empty JSON object (or no body).
Requires authentication, tenant isolation, the purchases module, supplier_invoices.read
and the new explicit supplier_invoices.finalize permission. The existing platform
Super Admin bypass remains unchanged. Neither customer invoice permissions nor
supplier_invoices.create authorize finalization.

The permission definition is in INITIAL_PERMISSIONS, but no standard role receives
a finalization mapping automatically, including the explicit SUPER_ADMIN seed mapping.
This does not remove historical mappings or change the platform bypass. No populated
seeding/provisioning is part of implementation. Phase 4D-3B2A extends the reviewed internal grant CLI to read/create/finalize only.
Provisioning any populated tenant finalizer still requires separate approval. No public permission-management endpoint exists.

Success uses the existing envelope:

```json
{"success":true,"message":"Supplier invoice finalized","data":{"invoice":{"id":"invoice UUID","status":"FINALIZED","currency":"INR","totalAmount":"118.00","paidAmount":"0.00","balanceAmount":"118.00"},"replayed":false}}
```

The invoice object includes the usual persisted header, tax components and lines.
Monetary values are two-decimal strings, quantities four-decimal strings, and historical
receiving costs four-decimal strings. A repeated successful call returns HTTP 200,
replayed=true and the persisted invoice, without recalculation or another audit.
Wrong-tenant/not-found returns 404; permissions/module gates return 403; invalid
persisted draft/tax/currency/relationships return 400; status/overbilling return 409.
Nonempty request bodies cannot override amounts or finalization state.

## Shared validation and tax

Draft creation and finalization share calculateBill and TaxEngine.calculate. Finalization
revalidates persisted quantities, prices, discounts, dates, currency, supplier/PO/GRN/product
ownership, active supplier/product, completed GRN and matching supplier/PO/line relationships.
Legacy missing allocations/request metadata and tax-inclusive drafts fail closed.

Only explicitly configured regular domestic registered purchases are supported:
India INR GST (CGST/SGST for matching registration prefixes; IGST otherwise) and UAE AED
VAT. Validated registrations are trimmed and case-normalized for prefix comparison and
tax snapshots without modifying configured supplier/company records. Existing approved category/rate pairs support standard/reduced rates and zero-rated
or exempt goods. Product line categories remain explicit even when the header treatment
is INTRA_STATE/INTER_STATE/STANDARD_VAT. Reverse charge, imports, composition, unregistered
purchases, unsupported categories and mismatched rates are rejected. Tax-inclusive billing
is not enabled. Registration validators check structure, not government authenticity or
GST checksum/legal eligibility; test identifiers are explicitly synthetic disposable fixtures.
No existing tenant tax settings or tax engine behavior changes.

Receiving cost is a historical four-decimal snapshot. Default draft billing prices round
half-up to two decimals. Finalization uses persisted billing prices/discounts and current
validated tax configuration, recalculates and freezes line/header totals, and does not
rewrite receiving costs. A future review/preview UI should show these totals before posting.

## Transaction, allocations and payable recognition

One READ COMMITTED transaction locks the tenant-owned invoice FOR UPDATE, then validates
and locks supplier/PO FOR SHARE and the completed GRN FOR UPDATE. Same-invoice retries
serialize on the invoice. Different invoices on one GRN serialize on the GRN; READ COMMITTED
ensures the waiting transaction sees previously committed billings. Locks end at commit or rollback.

For each allocated GRN line:

remaining = receivedQuantity - sum(quantity of recognized, non-cancelled supplier invoices)

Recognized states include FINALIZED, PARTIALLY_PAID and PAID, plus non-cancelled rows with
finalizedAt for fail-closed handling of inconsistent legacy statuses. Drafts do not reserve
or consume quantities. Current quantity must be positive and not exceed the remaining amount.
No mutable billedQuantity counter or duplicate payable row is introduced.

Line taxes and invoice totals are persisted with FINALIZED/finalizedAt, paidAmount=0 and
balanceAmount=tax-inclusive totalAmount. This is recognition in the existing supplier invoice
subledger; it is not GL posting, expense categorization or an input-tax recovery calculation.
SUPPLIER_INVOICE_FINALIZED is a mandatory audit in the same transaction. Audit failure rolls
back line recalculation, header status, financial amounts and allocation recognition.
No stock balance, receipt, movement, PO status, receiving valuation or supplier payment is written.

There are no supplier invoice edit/cancel/payment endpoints in this increment. Finalized
retries cannot edit values. Any future editing, cancellation, credit-note or payment writer
must enforce immutable finalized values and coordinate the same invoice/GRN locks. Administrative
SQL is outside API guarantees. Do not add a cancellation path that casually frees billed quantities.
AP dashboard figures and supplier payment functionality remain unavailable.

## Verification and rollout

Integration tests use newly created jaazex_erp_test_* databases through test-isolated.cjs.
The administrator URL is explicitly retargeted to postgres before connecting, and migration
and test writes are directed only to the new disposable database. Existing databases are
never reset or dropped. Failure injection uses temporary audit constraints only in disposable
fixtures to prove real PostgreSQL rollback.

No populated migration, runtime grant or schema change is necessary. A future controlled rollout
still requires separate approval to create/resolve the permission definition and provision it to an explicitly authorized tenant user, restart the
backend, and perform browser/API acceptance. Existing read/create grants remain unchanged.
Do not seed global roles or adjust fictional tenant tax settings to make a real draft pass.

On Windows, a running backend can lock the shared Prisma engine DLL. Generation is verified
into a separate ignored node_modules/.cache directory without stopping/restarting that backend.
The schema is unchanged; the shared client already has every model required for this increment.
