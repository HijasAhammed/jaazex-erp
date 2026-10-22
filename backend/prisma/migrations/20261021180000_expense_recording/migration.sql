-- Offline artifact only. No existing financial rows, grants or role mappings changed.
CREATE UNIQUE INDEX "suppliers_id_companyId_key" ON "suppliers"("id", "companyId");

CREATE TABLE "expense_categories" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "code" VARCHAR(30) NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expense_categories_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expense_categories_code_check" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,29}$'),
  CONSTRAINT "expense_categories_name_check" CHECK (length(btrim("name")) >= 2)
);
CREATE UNIQUE INDEX "expense_categories_id_companyId_key" ON "expense_categories"("id", "companyId");
CREATE UNIQUE INDEX "expense_categories_companyId_code_key" ON "expense_categories"("companyId", "code");

CREATE TABLE "expenses" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "expenseNumber" TEXT NOT NULL,
  "categoryId" TEXT NOT NULL,
  "supplierId" TEXT,
  "createdById" TEXT NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "expenseDate" DATE NOT NULL,
  "description" VARCHAR(1000) NOT NULL,
  "reference" VARCHAR(100),
  "version" INTEGER NOT NULL DEFAULT 1,
  "requestId" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenses_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "expenses_currency_check" CHECK ("currency" IN ('INR','AED')),
  CONSTRAINT "expenses_version_check" CHECK ("version" > 0),
  CONSTRAINT "expenses_date_check" CHECK ("expenseDate" BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
  CONSTRAINT "expenses_description_check" CHECK (length(btrim("description")) >= 2),
  CONSTRAINT "expenses_payload_hash_check" CHECK ("payloadHash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "expenses_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "expenses_categoryId_companyId_fkey" FOREIGN KEY ("categoryId", "companyId") REFERENCES "expense_categories"("id", "companyId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "expenses_supplierId_companyId_fkey" FOREIGN KEY ("supplierId", "companyId") REFERENCES "suppliers"("id", "companyId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "expenses_createdById_companyId_fkey" FOREIGN KEY ("createdById", "companyId") REFERENCES "users"("id", "companyId") ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX "expenses_id_companyId_key" ON "expenses"("id", "companyId");
CREATE UNIQUE INDEX "expenses_companyId_expenseNumber_key" ON "expenses"("companyId", "expenseNumber");
CREATE UNIQUE INDEX "expenses_companyId_requestId_key" ON "expenses"("companyId", "requestId");
CREATE INDEX "expenses_companyId_expenseDate_id_idx" ON "expenses"("companyId", "expenseDate", "id");
CREATE INDEX "expenses_companyId_categoryId_idx" ON "expenses"("companyId", "categoryId");
CREATE INDEX "expenses_companyId_supplierId_idx" ON "expenses"("companyId", "supplierId");
