BEGIN;
-- Existing GRNs retain null request identity; no historical rows are rewritten.
ALTER TABLE "GoodsReceipt" ADD COLUMN "requestId" TEXT, ADD COLUMN "payloadHash" TEXT;
CREATE UNIQUE INDEX "GoodsReceipt_companyId_requestId_key" ON "GoodsReceipt"("companyId", "requestId");
DROP INDEX "GoodsReceipt_grnNumber_key";
ALTER TABLE "GoodsReceiptLine" ALTER COLUMN "unitCost" TYPE DECIMAL(17,4);
-- Abort on pre-existing duplicate stock balances; never merge or delete them.
CREATE UNIQUE INDEX "inventory_stocks_balance_key" ON "inventory_stocks"
("companyId", "productId", "warehouseId", COALESCE("locationId", ''));
COMMIT;
