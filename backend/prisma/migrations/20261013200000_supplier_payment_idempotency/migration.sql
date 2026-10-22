BEGIN;
-- Additive: historical payments remain untouched; new API writes always supply both fields.
ALTER TABLE "SupplierPayment" ADD COLUMN "requestId" TEXT, ADD COLUMN "payloadHash" TEXT;
ALTER TABLE "SupplierPayment" ADD CONSTRAINT "SupplierPayment_request_pair_check" CHECK (
  ("requestId" IS NULL AND "payloadHash" IS NULL) OR
  ("requestId" IS NOT NULL AND "payloadHash" IS NOT NULL AND "payloadHash" ~ '^[0-9a-f]{64}$'));
CREATE UNIQUE INDEX "SupplierPayment_companyId_requestId_key" ON "SupplierPayment"("companyId","requestId");
CREATE INDEX "SupplierPayment_companyId_supplierInvoiceId_paymentDate_idx" ON "SupplierPayment"("companyId","supplierInvoiceId","paymentDate");
COMMIT;
