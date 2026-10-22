BEGIN;
-- Derive a matching key without rewriting supplier-provided references.
-- Existing duplicate references cause this transaction to fail; never merge/delete bills.
ALTER TABLE "SupplierInvoice" ADD COLUMN "supplierInvoiceReferenceNormalized" TEXT,
  ADD COLUMN "requestId" TEXT, ADD COLUMN "payloadHash" TEXT;
UPDATE "SupplierInvoice" SET "supplierInvoiceReferenceNormalized" =
  upper(regexp_replace(btrim("supplierInvoiceNumber", E' \t\r\n'), E'[ \t\r\n]+', ' ', 'g') COLLATE "C");
ALTER TABLE "SupplierInvoice" ALTER COLUMN "supplierInvoiceReferenceNormalized" SET NOT NULL;
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_reference_normalized_check" CHECK (
  "supplierInvoiceReferenceNormalized" = upper(regexp_replace(btrim("supplierInvoiceNumber", E' \t\r\n'), E'[ \t\r\n]+', ' ', 'g') COLLATE "C"));
ALTER TABLE "SupplierInvoice" ADD CONSTRAINT "SupplierInvoice_request_pair_check" CHECK (
  ("requestId" IS NULL AND "payloadHash" IS NULL) OR ("requestId" IS NOT NULL AND "payloadHash" IS NOT NULL AND "payloadHash" ~ '^[0-9a-f]{64}$'));
CREATE UNIQUE INDEX "SupplierInvoice_supplier_reference_key" ON "SupplierInvoice"
  ("companyId", "supplierId", "supplierInvoiceReferenceNormalized");
CREATE UNIQUE INDEX "SupplierInvoice_companyId_requestId_key" ON "SupplierInvoice"("companyId", "requestId");
DROP INDEX "SupplierInvoice_internalRefNumber_key";
CREATE INDEX "SupplierInvoice_companyId_supplierId_status_idx" ON "SupplierInvoice"("companyId", "supplierId", "status");
CREATE INDEX "SupplierInvoice_companyId_goodsReceiptId_status_idx" ON "SupplierInvoice"("companyId", "goodsReceiptId", "status");
-- Nullable only for historical lines; new draft APIs always populate both fields.
ALTER TABLE "SupplierInvoiceLine" ADD COLUMN "goodsReceiptLineId" TEXT,
  ADD COLUMN "receivingUnitCost" DECIMAL(17,4);
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_goodsReceiptLineId_fkey"
  FOREIGN KEY ("goodsReceiptLineId") REFERENCES "GoodsReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupplierInvoiceLine" ADD CONSTRAINT "SupplierInvoiceLine_receiving_pair_check" CHECK (
  ("goodsReceiptLineId" IS NULL AND "receivingUnitCost" IS NULL) OR
  ("goodsReceiptLineId" IS NOT NULL AND "receivingUnitCost" IS NOT NULL AND "receivingUnitCost" >= 0));
CREATE UNIQUE INDEX "SupplierInvoiceLine_supplierInvoiceId_goodsReceiptLineId_key"
  ON "SupplierInvoiceLine"("supplierInvoiceId", "goodsReceiptLineId");
CREATE INDEX "SupplierInvoiceLine_goodsReceiptLineId_idx" ON "SupplierInvoiceLine"("goodsReceiptLineId");
COMMIT;
