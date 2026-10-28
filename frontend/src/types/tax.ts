export interface GstReview {
  applicable: boolean;
  alert: boolean;
  isRegistered: boolean;
  recordedNetSales: string;
  checkpoint: string;
  fiscalYearStart: string;
  fiscalYearEnd: string;
  message: string;
}

export type TaxRegime = 'GST' | 'VAT' | 'NONE';

export type TaxTreatment =
  | 'INTRA_STATE'
  | 'INTER_STATE'
  | 'EXPORT'
  | 'STANDARD_VAT'
  | 'ZERO_RATED'
  | 'EXEMPT'
  | 'UNREGISTERED';

export type PricingMode = 'TAX_EXCLUSIVE' | 'TAX_INCLUSIVE';

export interface CompanyTaxConfig {
  id: string;
  companyId: string;
  taxRegime: TaxRegime;
  state?: string | null;
  gstin?: string | null;
  trn?: string | null;
  taxRegistrationType?: string | null;
  taxRegistrationStatus: string;
  taxInclusivePricing: boolean;
  defaultTaxCategory?: string | null;
  isRegistered: boolean;
}

// Editable fields accepted by updateTaxConfigSchema; tenant identity is never submitted.
export type UpdateTaxConfigInput = Partial<Pick<CompanyTaxConfig,
  'taxRegime' | 'state' | 'gstin' | 'trn' | 'taxRegistrationType' |
  'taxInclusivePricing' | 'defaultTaxCategory' | 'isRegistered'
>> & { taxRegistrationStatus?: 'ACTIVE' | 'INACTIVE' | 'PENDING' };

export interface TaxCategory {
  id: string;
  companyId: string;
  code: string;
  name: string;
  taxRegime: TaxRegime;
  rate: number;
  description?: string | null;
  isSystem: boolean;
  isActive: boolean;
}

export interface CalculatedTaxLine {
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  hsnSac: string | null;
  taxCategory: string;
  taxRate: number;
  taxableAmount: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  vatRate: number;
  vatAmount: number;
  totalTax: number;
  lineTotal: number;
}

export interface TaxCalculationResult {
  taxRegime: TaxRegime;
  taxTreatment: TaxTreatment;
  pricingMode: PricingMode;
  sellerGstin: string | null;
  sellerTrn: string | null;
  customerGstin: string | null;
  customerTrn: string | null;
  subtotal: number;
  taxableAmount: number;
  discountAmount: number;
  totalTax: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  vatTotal: number;
  totalAmount: number;
  lines: CalculatedTaxLine[];
}

