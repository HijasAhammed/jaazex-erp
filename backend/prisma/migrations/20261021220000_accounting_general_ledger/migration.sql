-- Migration: 20261021220000_accounting_general_ledger
-- Description: Core Accounting & General Ledger: Chart of Accounts and Journal Entries
-- Prepared offline for Task 6A review. NOT applied to any database.

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "type" VARCHAR(20) NOT NULL, -- ASSET, LIABILITY, EQUITY, INCOME, EXPENSE
    "parentId" TEXT,
    "isGroup" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "description" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounts_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounts_type_check" CHECK ("type" IN ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE')),
    CONSTRAINT "accounts_code_check" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._-]{0,29}$'),
    CONSTRAINT "accounts_name_check" CHECK (length(btrim("name")) >= 2)
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "entryNumber" TEXT NOT NULL, -- JZX-JRN-000001
    "entryDate" DATE NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'DRAFT', -- DRAFT, POSTED
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "description" VARCHAR(1000) NOT NULL,
    "reference" VARCHAR(100),
    "totalDebit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "totalCredit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "postedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "requestId" TEXT,
    "payloadHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "journal_entries_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_status_check" CHECK ("status" IN ('DRAFT', 'POSTED')),
    CONSTRAINT "journal_entries_currency_check" CHECK ("currency" IN ('INR', 'AED')),
    CONSTRAINT "journal_entries_balance_check" CHECK ("status" != 'POSTED' OR ("totalDebit" = "totalCredit" AND "totalDebit" > 0)),
    CONSTRAINT "journal_entries_description_check" CHECK (length(btrim("description")) >= 2)
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "debit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "description" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "journal_lines_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "journal_lines_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_lines_debit_check" CHECK ("debit" >= 0),
    CONSTRAINT "journal_lines_credit_check" CHECK ("credit" >= 0),
    CONSTRAINT "journal_lines_either_check" CHECK (("debit" > 0 AND "credit" = 0) OR ("credit" > 0 AND "debit" = 0))
);

-- Indexes
CREATE UNIQUE INDEX "accounts_companyId_code_key" ON "accounts"("companyId", "code");
CREATE INDEX "accounts_companyId_idx" ON "accounts"("companyId");
CREATE INDEX "accounts_parentId_idx" ON "accounts"("parentId");
CREATE INDEX "accounts_type_idx" ON "accounts"("type");
CREATE INDEX "accounts_isActive_idx" ON "accounts"("isActive");

CREATE UNIQUE INDEX "journal_entries_companyId_entryNumber_key" ON "journal_entries"("companyId", "entryNumber");
CREATE UNIQUE INDEX "journal_entries_companyId_requestId_key" ON "journal_entries"("companyId", "requestId") WHERE "requestId" IS NOT NULL;
CREATE INDEX "journal_entries_companyId_idx" ON "journal_entries"("companyId");
CREATE INDEX "journal_entries_entryDate_idx" ON "journal_entries"("entryDate");
CREATE INDEX "journal_entries_status_idx" ON "journal_entries"("status");

CREATE INDEX "journal_lines_journalEntryId_idx" ON "journal_lines"("journalEntryId");
CREATE INDEX "journal_lines_accountId_idx" ON "journal_lines"("accountId");

