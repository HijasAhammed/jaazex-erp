-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "gstin" TEXT,
ADD COLUMN     "state" TEXT,
ADD COLUMN     "taxRegistrationType" TEXT,
ADD COLUMN     "trn" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "gstin" TEXT,
ADD COLUMN     "trn" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "defaultTaxRate" DECIMAL(5,2) NOT NULL DEFAULT 18,
ADD COLUMN     "hsnSac" TEXT,
ADD COLUMN     "taxCategory" TEXT DEFAULT 'GST_STANDARD';

-- AlterTable
ALTER TABLE "sales_invoice_lines" ADD COLUMN     "cgstAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "cgstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "hsnSac" TEXT,
ADD COLUMN     "igstAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "igstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "sgstAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "sgstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxCategory" TEXT,
ADD COLUMN     "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxableAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "totalTax" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "vatAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sales_invoices" ADD COLUMN     "cgstTotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "customerGstin" TEXT,
ADD COLUMN     "customerTrn" TEXT,
ADD COLUMN     "igstTotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "pricingMode" TEXT NOT NULL DEFAULT 'TAX_EXCLUSIVE',
ADD COLUMN     "sellerGstin" TEXT,
ADD COLUMN     "sellerTrn" TEXT,
ADD COLUMN     "sgstTotal" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxRegime" TEXT DEFAULT 'GST',
ADD COLUMN     "taxTreatment" TEXT DEFAULT 'INTRA_STATE',
ADD COLUMN     "taxableAmount" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "totalTax" DECIMAL(15,2) NOT NULL DEFAULT 0,
ADD COLUMN     "vatTotal" DECIMAL(15,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "company_tax_configs" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "taxRegime" TEXT NOT NULL DEFAULT 'GST',
    "state" TEXT,
    "gstin" TEXT,
    "trn" TEXT,
    "taxRegistrationType" TEXT,
    "taxRegistrationStatus" TEXT NOT NULL DEFAULT 'ACTIVE',
    "taxInclusivePricing" BOOLEAN NOT NULL DEFAULT false,
    "defaultTaxCategory" TEXT DEFAULT 'GST_STANDARD',
    "isRegistered" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_tax_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_categories" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "taxRegime" TEXT NOT NULL,
    "rate" DECIMAL(5,2) NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_tax_configs_companyId_key" ON "company_tax_configs"("companyId");

-- CreateIndex
CREATE INDEX "company_tax_configs_companyId_idx" ON "company_tax_configs"("companyId");

-- CreateIndex
CREATE INDEX "tax_categories_companyId_idx" ON "tax_categories"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "tax_categories_companyId_code_key" ON "tax_categories"("companyId", "code");

-- AddForeignKey
ALTER TABLE "company_tax_configs" ADD CONSTRAINT "company_tax_configs_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_categories" ADD CONSTRAINT "tax_categories_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
