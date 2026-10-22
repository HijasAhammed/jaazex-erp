# Supplier invoice draft foundations — Phase 4D-3B1

This increment creates DRAFT supplier invoices only. There is no update, finalization,
cancellation or supplier payment endpoint. Accounts Payable remains unavailable. Creating
a draft never updates a PO, GRN, received quantity, inventory balance, reservation or ledger.

## API

All endpoints use authenticated company identity, the `purchases` module entitlement and
the existing shared response envelope. GET requires `supplier_invoices.read`; POST requires
both `supplier_invoices.read` and `supplier_invoices.create`. Customer invoice permissions
do not grant supplier invoice access. Reference-data definitions grant these permissions to
COMPANY_ADMIN only; no populated database permissions are changed by this implementation.

- `POST /api/v1/supplier-invoices`: 201 new draft, 200 identical idempotent replay.
- `GET /api/v1/supplier-invoices`: paginated list; supplierId, purchaseOrderId, goodsReceiptId,
  status, page (default 1) and limit (default 20, maximum 100) filters. Unknown filters rejected.
- `GET /api/v1/supplier-invoices/:id`: tenant-scoped details; foreign/missing IDs return 404.

Example POST (identifiers must be replaced with authorized tenant-owned UUIDs):

```json
{
  "requestId": "10000000-0000-4000-8000-000000000001",
  "supplierInvoiceNumber": "Vendor Bill 001",
  "supplierId": "10000000-0000-4000-8000-000000000002",
  "purchaseOrderId": "10000000-0000-4000-8000-000000000003",
  "goodsReceiptId": "10000000-0000-4000-8000-000000000004",
  "invoiceDate": "2026-10-13",
  "dueDate": "2026-11-12",
  "currency": "INR",
  "taxMode": "STANDARD_DOMESTIC",
  "pricingMode": "TAX_EXCLUSIVE",
  "notes": null,
  "lines": [{
    "goodsReceiptLineId": "10000000-0000-4000-8000-000000000005",
    "productId": "10000000-0000-4000-8000-000000000006",
    "quantity": "0.5000",
    "unitPrice": "9.13",
    "discountAmount": "0.01"
  }]
}
```

POST response is `{success:true,data:{invoice:{...},replayed:false}}`. Details return the
persisted invoice and lines, related supplier/PO/GRN identifiers and display references,
allocation line identifiers, four-decimal receiving cost/quantities, and two-decimal
monetary amounts and rates as strings. Payload hashes are never returned. List uses
`data:[...]` and `meta:{page,limit,totalCount,totalPages}`.

Dates are real YYYY-MM-DD business dates, stored at UTC midnight, with dueDate >= invoiceDate.
No host-timezone interpretation or automatic payment-term calculation is performed. Consumers
must preserve the calendar-date portion rather than shift it into another timezone.

## References, numbering and idempotency

New references accept ASCII printable characters plus spaces/tabs/CR/LF, maximum 100 input
characters. Trim those surrounding whitespace characters, collapse internal runs to one
space, uppercase ASCII, and persist that canonical reference. The database also enforces
the normalized key. Uniqueness is `(companyId,supplierId,normalizedReference)`, including
cancelled invoices; retries cannot reuse a reference to create another bill.

Internal references use the existing transaction-safe tenant sequence: JZX-SINV-000001.
Only tenant/internal-reference uniqueness is retained; two companies can have the same number.
Supplier payment numbering is unchanged and remains a later-phase concern.

Creation requires a client UUID. The server hashes canonical validated input (normalized
references/UUIDs, fixed-scale decimals, sorted GRN lines, normalized defaults/notes), excluding
the requestId. Per-tenant request locks and a database unique key serialize retries. Same ID
and canonical payload replay the persisted draft without recalculation, renumbering or another
audit. Conflicting reuse returns 409. An omitted unitPrice means server-derived pricing and
is intentionally different from an explicitly supplied price, even if the values coincide.

## GRN allocations and precision

One invoice references one COMPLETED GRN and its matching non-cancelled PO/supplier.
Each invoice line references one distinct GRN line and matching tenant-owned active goods
product/PO line. Its quantity must be positive, at most the GRN line's received quantity,
and have at most four decimals. The line itself is the allocation: its quantity is the
allocated quantity, and `(supplierInvoiceId,goodsReceiptLineId)` is unique.

There is deliberately no global uniqueness on goodsReceiptLineId and no quantity reservation.
Multiple drafts may each reference the same fully received quantities. Phase 4D-3B2 MUST lock
and recheck cumulative eligible finalized allocations atomically before finalization.

ReceivingUnitCost snapshots the persisted GRN cost to four decimals. Explicit billing
unitPrice accepts at most two decimals; additional decimals are rejected. If omitted,
the GRN cost is rounded HALF_UP to two decimals (9.1250 -> 9.13). This is a bill-pricing
policy, not inventory revaluation. Explicit bill prices may differ from receipt costs.
No variance posting, supplier liabilities or general-ledger expense recognition is performed.

Use Decimal arithmetic. Round each quantity × billing price to two decimals HALF_UP;
subtotal is the sum before line discounts. Discounts must not exceed the unrounded line
value. Taxable totals subtract persisted two-decimal discounts; the existing pure tax engine
calculates per-line taxes and deterministic GST splits. Total = taxable amount + tax;
paidAmount = 0 and balanceAmount = total, with DRAFT status excluding recognition as payable.
Numeric overflow is rejected. API quantities/costs/money are fixed-scale decimal strings.

## Restricted purchase-tax support

`STANDARD_DOMESTIC` explicitly means a regular registered domestic purchase, goods delivered
under the company's registered-address tax context, tax-exclusive pricing and company-base
currency (India/INR or UAE/AED). Supplier, PO and product currencies must also match.
Existing company tax configuration and supplier registration are required; the API does not
initialize missing tax configuration or infer registration status.

The pure TaxEngine is used with supplier as seller and company as buyer. GST registered state
codes from GSTIN determine intra/inter-state classification, avoiding free-text spelling errors.
Supported product category/rate pairs: GST_STANDARD/18, GST_REDUCED_12/12, GST_REDUCED_5/5,
GST_HIGH_28/28, GST_ZERO_RATED/0, GST_EXEMPT/0, VAT_STANDARD/5, VAT_ZERO_RATED/0, VAT_EXEMPT/0.
Mismatched rates/categories are rejected. Registration identifiers are format-validated only.

Imports/exports, reverse charge, composition/unregistered/inactive registration, services,
tax-inclusive bills, alternate place-of-supply scenarios and unsupported tax treatments are
outside this contract. Do not declare STANDARD_DOMESTIC for these scenarios. Draft tax
snapshots still require business review before any later approved finalization workflow.

## Migration and deployment review

Migration `20261013160000_supplier_invoice_drafts` runs in one transaction:

- Adds requestId/payloadHash pair constraints and tenant request uniqueness.
- Derives normalized supplier reference keys for historical headers without changing their
  supplier-provided reference text; adds supplier-scoped uniqueness and normalization checks.
- Removes global invoice internal-reference uniqueness, retaining tenant uniqueness.
- Adds nullable GRN-line/cost snapshots for historical lines, allocation foreign key, pair
  constraint and per-invoice line uniqueness; adds tenant lookup indexes.

Historical duplicate normalized references abort migration. No records are merged or deleted;
resolve blockers only under separate approval. Historical allocations/request hashes are not
invented or backfilled. Legacy unallocated bills need an explicit Phase 4D-3B2 policy before
their quantities can participate in finalization checks. Reversing tenant-local numbering can
fail after different tenants reuse numbers. Prefer reviewed forward repairs or approved backup
recovery; there is no automatic rollback command.

Before populated-development API/browser testing: separately approve read-only migration
preflight, protected backup/recovery checks, writer coordination, migration deployment, client
generation and targeted provisioning of the two permissions/COMPANY_ADMIN mappings. Do not
run a blanket seed or modify existing roles/accounts automatically. No UI exists in this phase.

Integration tests use the guarded disposable jaazex_erp_test_* database workflow. Administrator
creation connects to the postgres maintenance database, never the original application database.
All fixtures, reference seeding, rollback fault injection and migrations occur only in the new
test database, which is retained for inspection.
