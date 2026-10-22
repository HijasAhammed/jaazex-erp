# Phase 4D-2A: Purchase order goods receiving

Backend only. No supplier invoice, payment, payable or frontend workflow is created.

## API

`POST /api/v1/purchase-orders/:id/receipts` requires authentication, tenant access,
the `purchases` and `inventory` module entitlements, and all of
`purchase_orders.read`, `purchase_orders.update`, `inventory.create`.

```json
{
  "requestId": "4dca43fb-c923-4fc0-95c4-1258700cb664",
  "warehouseId": "58f53cc0-02cf-41e6-b513-1792e9f55d35",
  "notes": "Delivery checked",
  "lines": [{
    "purchaseOrderLineId": "403f3793-282c-42ba-a943-a53af6c7cbab",
    "productId": "59eeb5e0-ab02-4a63-bf8e-d14092fd135f",
    "quantity": "1.0000",
    "unitCost": "9.0000"
  }]
}
```

IDs above are examples, not development records. Do not submit them to a running tenant.
Quantities and unit costs must be non-negative decimal **strings**, at most 11 integer
digits and four fractional digits; quantities must be positive. Duplicate line IDs and
unknown payload fields are rejected. Each line must match the PO's active tenant-owned
product. Warehouse must be active and tenant-owned. PO currency must equal company currency.

New receipt: HTTP 201, existing successful request retry: HTTP 200.
Both use `{ "success": true, "data": { "receipt": { ... }, "replayed": false } }`.
Receipt includes its ID, tenant-local GRN number, PO/warehouse IDs, server receipt date,
COMPLETED status, receiver, notes, request ID, warehouse and persisted lines/products.
Prisma Decimal fields serialize as strings (trailing zeroes may be omitted).
The internal payload hash is not returned.

`GET /api/v1/purchase-orders/:id/receipts` requires both module entitlements and
`purchase_orders.read`, `inventory.read`. It returns:

```json
{
  "success": true,
  "data": {
    "purchaseOrderId": "<uuid>", "poNumber": "JZX-PO-000001",
    "status": "PARTIALLY_RECEIVED", "currency": "INR",
    "receipts": [{ "id": "<receipt-uuid>", "grnNumber": "JZX-GRN-000001", "status": "COMPLETED", "lines": [{ "purchaseOrderLineId": "<uuid>", "receivedQuantity": "1", "unitCost": "9" }] }],
    "lines": [{
      "purchaseOrderLineId": "<uuid>", "productId": "<uuid>",
      "product": { "id": "<uuid>", "name": "Example", "sku": "EXAMPLE" },
      "orderedQuantity": "2.0000", "receivedQuantity": "1.0000",
      "remainingQuantity": "1.0000", "unitCost": "9.0000"
    }]
  }
}
```

The example abbreviates receipt fields. The `receipts` array is empty before any receipts exist. Counts include only COMPLETED receipts. Read uses a repeatable-read
snapshot; PO lines, receipts and remaining quantities belong to the authenticated tenant.
No pagination is currently provided.

Errors follow the existing error envelope. 400: validation, invalid PO state/line/cost,
over-receipt/capacity; 401: authentication; 403: permission/module/tenant tampering;
404: tenant-inaccessible PO or inactive/inaccessible warehouse; 409: conflicting request ID.
Unexpected transactional failures return 500 and roll back; retry using the same request ID.

## Cost and quantity basis

Receipt unit cost is **persisted PO lineTotal / ordered quantity**, rounded half-up to four
decimals. It is net of the line discount already included by the PO service. PO models
currently have no tax or landed-cost components; no tax, freight, currency conversion,
supplier invoice or payment amounts are inferred. Submitted cost must match exactly.
Receipt lineTotal is receipt quantity times that rounded unit cost, rounded half-up to two
decimals. Partial receipt rounding can differ from the original PO line total by cents;
GRNs value inventory and are not supplier liabilities or an invoicing reconciliation ledger.

Moving-average cost uses Decimal arithmetic with local 40-digit intermediate precision,
then four decimal places to match InventoryStock. Receipt quantity and unitCost persist
at four places. Non-stock products receive GRN lines and update PO progress, without stock
balances or ledger movements. Receipts post to the default/null warehouse location;
bin/location allocation is outside this increment.

## Transaction and concurrency

Lock order is tenant/request advisory lock, PO row FOR UPDATE, receiving warehouse FOR SHARE,
tenant inventory advisory lock, document sequence. All validation of completed quantities,
GRN creation, stock valuation/balances, ledger inserts, PO status and audit writes share
one transaction. GRN audit writes fail the transaction if they fail (no swallowed audit errors).
Only CONFIRMED/PARTIALLY_RECEIVED POs accept new receipts. A valid idempotent replay succeeds
even after the original receipt fully received the PO. Cancellation uses a conditional status
update so it cannot cancel a PO that has since been received. Draft editing rechecks status
under a row lock; confirmation uses a conditional update.

The receipt request ID is unique per company across POs. SHA-256 fingerprints normalize
decimal formatting, line order and empty notes. Reordering lines or adding trailing decimal
zeroes does not conflict. Changing the PO, warehouse, quantities, costs, products or notes does.
Request IDs remain stored for the receipt lifetime, with no automatic expiry.

Existing standalone receipts reuse the transaction-aware Decimal stock writer. Opening
stock, issues, adjustments, transfers and sales finalization acquire the same tenant inventory
lock before reading balances. Opening-stock duplicate checks are inside the lock; sales
finalization also rechecks DRAFT under an invoice row lock. This coarse lock serializes stock
writes within a tenant, including absent rows and transfer destinations. Different tenants
remain independent. Direct SQL writers must adopt the same protocol; uniqueness alone does
not prevent stale read/overwrite operations outside the application.

## Migration and rollout

`20261013130000_po_goods_receiving`:

- Adds nullable GoodsReceipt requestId/payloadHash and tenant/request unique index.
- Removes global GRN-number uniqueness, retaining existing company/GRN uniqueness.
- Widens GoodsReceiptLine.unitCost from Decimal(15,2) to Decimal(17,4), preserving integer capacity.
- Adds expression uniqueness on stock company/product/warehouse/coalesced location, so null
  locations cannot create duplicate balance rows. This index is SQL-managed because Prisma
  cannot describe an expression index in the schema.

Migration DDL is wrapped in one transaction; a failed uniqueness check leaves the prior schema intact.
No historical receipt IDs/hashes are backfilled. No records are merged, deleted or reset.
Existing duplicate stock keys cause the migration to fail; resolve only after separately
approved inspection/correction. Do not use `prisma db push` to replace the reviewed migration.

Test this migration and workflows only on a disposable `jaazex_erp_test_*` database.
The populated development database and original database must not be migrated under this
implementation approval. Before an approved deployment: back up, check duplicates and cost
capacity read-only, stop stock-writing processes, apply migration with migration privileges,
generate the client and restart the backend. Rollback to old global GRN-number uniqueness
is unsafe once multiple tenants have overlapping numbers; widening reversal can lose precision.
Prefer a forward repair or protected database backup restoration under separate approval.

## Phase 4D-2F frontend integration

Purchasing > View PO Details now includes Goods Receiving & GRN History. Receive Goods is
available for CONFIRMED/PARTIALLY_RECEIVED orders with purchase_orders.read/update,
inventory.read/create and warehouses.read permissions. Backend module/subscription checks
remain authoritative. Read-only users with purchase_orders.read and inventory.read can view history.

Choose an active company warehouse, enter positive quantities up to the server's remaining
quantities (or Fill remaining quantities), then Review receipt. Costs are read-only decimal
strings from the server: persisted net PO line total / ordered quantity, rounded to four decimals.
Only Confirm Receive Goods submits a completed receipt; reviewing never changes stock.
After success the PO, GRN history, remaining quantities, inventory summary and dashboard cache refresh.

Each reviewed receipt gets a UUID and a frozen payload stored in localStorage under a
company/user/PO-specific key. Browser Web Locks serialize this operation across tabs.
If storage or Web Locks are unavailable, preparation fails closed. Use a secure browser
context (localhost/127.0.0.1 or HTTPS). Pending payloads contain business identifiers,
quantities, costs and optional receipt notes; use a trusted browser profile.

Network errors, aborted requests, conflicting IDs and unverified responses retain that exact
payload/reference. Check receipt outcome queries history without writing stock. Retry same receipt
reuses the exact ID and payload. A matching completed GRN resolves the operation without another POST.
An initial definite validation/permission rejection can be edited only after a successful GET
finds no matching receipt. Once any result is uncertain, later failures cannot unlock a new ID.
Do not clear browser storage or manually replace an unresolved request ID; investigate conflicts
with an authorized operator. Pending operations remain durable but are hidden on company/user changes.

Frontend regression tests use synthetic HTTP fixtures only. No real GRN or stock movement is
created by automated verification. Browser submission against any existing PO requires separate approval.
