-- Migration: 20261021235000_supplier_finance_and_expense_posting
-- Description: Extend company_account_mappings for Accounts Payable, Input Tax, Inventory Clearing, and Expense Category mappings
-- Prepared offline for Task 6B-2 review. NOT applied to any database.

-- AlterTable: company_account_mappings
ALTER TABLE "company_account_mappings"
    ADD COLUMN "accountsPayableId" TEXT,
    ADD COLUMN "inputTaxCreditId" TEXT,
    ADD COLUMN "inventoryClearingAccountId" TEXT;

-- Foreign Keys for added accounts
ALTER TABLE "company_account_mappings"
    ADD CONSTRAINT "company_account_mappings_ap_fkey" FOREIGN KEY ("accountsPayableId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "company_account_mappings_input_tax_fkey" FOREIGN KEY ("inputTaxCreditId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "company_account_mappings_inv_clear_fkey" FOREIGN KEY ("inventoryClearingAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- CreateTable: expense_category_account_mappings
CREATE TABLE "expense_category_account_mappings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "expenseAccountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_category_account_mappings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expense_category_account_mappings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "expense_category_account_mappings_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "expense_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "expense_category_account_mappings_expenseAccountId_fkey" FOREIGN KEY ("expenseAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- Unique index to prevent multiple GL accounts per category within tenant
CREATE UNIQUE INDEX "expense_category_account_mappings_companyId_categoryId_key" ON "expense_category_account_mappings"("companyId", "categoryId");
CREATE INDEX "expense_category_account_mappings_companyId_idx" ON "expense_category_account_mappings"("companyId");

