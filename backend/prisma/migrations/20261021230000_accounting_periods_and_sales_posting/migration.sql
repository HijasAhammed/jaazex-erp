-- Migration: 20261021230000_accounting_periods_and_sales_posting
-- Description: Accounting Periods, Account Mappings, and Subledger Source Document Linkage
-- Prepared offline for Task 6B-1 review. NOT applied to any database.

-- CreateTable: accounting_periods
CREATE TABLE "accounting_periods" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL, -- e.g. "October 2026", "Q3 2026"
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'OPEN', -- OPEN, CLOSED
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounting_periods_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounting_periods_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_periods_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_periods_status_check" CHECK ("status" IN ('OPEN', 'CLOSED')),
    CONSTRAINT "accounting_periods_dates_check" CHECK ("startDate" <= "endDate")
);

-- CreateTable: company_account_mappings
CREATE TABLE "company_account_mappings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "accountsReceivableId" TEXT NOT NULL,
    "salesRevenueId" TEXT NOT NULL,
    "outputTaxLiabilityId" TEXT NOT NULL,
    "defaultBankAccountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_account_mappings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "company_account_mappings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "company_account_mappings_ar_fkey" FOREIGN KEY ("accountsReceivableId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "company_account_mappings_rev_fkey" FOREIGN KEY ("salesRevenueId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "company_account_mappings_tax_fkey" FOREIGN KEY ("outputTaxLiabilityId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "company_account_mappings_bank_fkey" FOREIGN KEY ("defaultBankAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- AlterTable: journal_entries (Add source document traceability)
ALTER TABLE "journal_entries"
    ADD COLUMN "sourceType" VARCHAR(50), -- SALES_INVOICE, CUSTOMER_PAYMENT, MANUAL
    ADD COLUMN "sourceId" TEXT;

-- Indexes
CREATE INDEX "accounting_periods_companyId_idx" ON "accounting_periods"("companyId");
CREATE INDEX "accounting_periods_dates_idx" ON "accounting_periods"("companyId", "startDate", "endDate");
CREATE INDEX "accounting_periods_status_idx" ON "accounting_periods"("companyId", "status");

CREATE UNIQUE INDEX "company_account_mappings_companyId_key" ON "company_account_mappings"("companyId");

CREATE UNIQUE INDEX "journal_entries_companyId_sourceType_sourceId_key" ON "journal_entries"("companyId", "sourceType", "sourceId") WHERE "sourceType" IS NOT NULL AND "sourceId" IS NOT NULL;
CREATE INDEX "journal_entries_source_idx" ON "journal_entries"("companyId", "sourceType", "sourceId");

