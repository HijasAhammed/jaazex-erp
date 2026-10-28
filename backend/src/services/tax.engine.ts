import { Decimal } from '@prisma/client/runtime/library';
import { indianGstStateCode } from '../utils/indian-gst-state';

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

export interface TaxContextInput {
  sellerCountry: string; // 'INDIA', 'UAE'
  sellerState?: string | null;
  sellerGstin?: string | null;
  sellerTrn?: string | null;
  gstRegistered?: boolean;
  customerCountry: string;
  customerState?: string | null;
  customerGstin?: string | null;
  customerTrn?: string | null;
  pricingMode?: PricingMode;
}

export interface TaxLineInput {
  productId?: string;
  hsnSac?: string | null;
  quantity: number | Decimal;
  unitPrice: number | Decimal;
  discountAmount?: number | Decimal;
  taxCategory?: string | null; // GST_STANDARD, GST_ZERO_RATED, GST_EXEMPT, VAT_STANDARD, VAT_ZERO_RATED, VAT_EXEMPT
  taxRate?: number | Decimal;
}

export interface CalculatedTaxLine {
  quantity: Decimal;
  unitPrice: Decimal;
  discountAmount: Decimal;
  hsnSac: string | null;
  taxCategory: string;
  taxRate: Decimal;
  taxableAmount: Decimal;
  cgstRate: Decimal;
  cgstAmount: Decimal;
  sgstRate: Decimal;
  sgstAmount: Decimal;
  igstRate: Decimal;
  igstAmount: Decimal;
  vatRate: Decimal;
  vatAmount: Decimal;
  totalTax: Decimal;
  lineTotal: Decimal;
}

export interface TaxCalculationResult {
  taxRegime: TaxRegime;
  taxTreatment: TaxTreatment;
  pricingMode: PricingMode;
  sellerGstin: string | null;
  sellerTrn: string | null;
  customerGstin: string | null;
  customerTrn: string | null;
  subtotal: Decimal;
  taxableAmount: Decimal;
  discountAmount: Decimal;
  totalTax: Decimal;
  cgstTotal: Decimal;
  sgstTotal: Decimal;
  igstTotal: Decimal;
  vatTotal: Decimal;
  totalAmount: Decimal;
  lines: CalculatedTaxLine[];
}

export class TaxEngine {
  /**
   * Validate India GSTIN structure (15 characters)
   */
  static validateGSTIN(gstin?: string | null): boolean {
    if (!gstin) return false;
    const clean = gstin.trim().toUpperCase();
    const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    return gstinRegex.test(clean);
  }

  /**
   * Validate UAE TRN structure (15 digits)
   */
  static validateTRN(trn?: string | null): boolean {
    if (!trn) return false;
    const clean = trn.trim();
    const trnRegex = /^[0-9]{15}$/;
    return trnRegex.test(clean);
  }

  /**
   * Determine Tax Regime and Treatment based on Seller vs Customer context
   */
  static determineTaxTreatment(context: TaxContextInput): {
    regime: TaxRegime;
    treatment: TaxTreatment;
  } {
    const sellerCountry = (context.sellerCountry || 'INDIA').trim().toUpperCase();
    const customerCountry = (context.customerCountry || 'INDIA').trim().toUpperCase();
    if (sellerCountry === 'INDIA') {
      if (context.gstRegistered === false) {
        return { regime: 'NONE', treatment: 'UNREGISTERED' };
      }
      if (customerCountry === 'INDIA') {
        const sellerCode = indianGstStateCode(context.sellerState, 'seller');
        const placeOfSupplyCode = indianGstStateCode(context.customerState, 'customer/place-of-supply');
        // Standard domestic supply: same state => CGST + SGST; different => IGST.
        // Do not infer inter-state GST from missing state data.
        if (sellerCode === placeOfSupplyCode) {
          return { regime: 'GST', treatment: 'INTRA_STATE' };
        }
        return { regime: 'GST', treatment: 'INTER_STATE' };
      }
      // India seller selling to outside India is EXPORT (Zero-rated)
      return { regime: 'GST', treatment: 'EXPORT' };
    }

    if (sellerCountry === 'UAE') {
      if (customerCountry === 'UAE') {
        return { regime: 'VAT', treatment: 'STANDARD_VAT' };
      }
      // UAE seller selling to outside UAE is EXPORT (Zero-rated)
      return { regime: 'VAT', treatment: 'EXPORT' };
    }

    return { regime: 'NONE', treatment: 'EXEMPT' };
  }

  /**
   * Round Decimal to 2 decimal places deterministically
   */
  private static round(val: Decimal): Decimal {
    return val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  }

  /**
   * Calculate taxes for a full transaction context and list of lines
   */
  static calculate(context: TaxContextInput, lines: TaxLineInput[]): TaxCalculationResult {
    const { regime, treatment } = this.determineTaxTreatment(context);
    const pricingMode: PricingMode = context.pricingMode || 'TAX_EXCLUSIVE';

    let totalTaxable = new Decimal(0);
    let totalDiscount = new Decimal(0);
    let totalTax = new Decimal(0);
    let cgstTotal = new Decimal(0);
    let sgstTotal = new Decimal(0);
    let igstTotal = new Decimal(0);
    let vatTotal = new Decimal(0);
    let grandTotal = new Decimal(0);

    const calculatedLines: CalculatedTaxLine[] = lines.map((line) => {
      const qty = new Decimal(line.quantity || 0);
      const price = new Decimal(line.unitPrice || 0);
      const discount = this.round(new Decimal(line.discountAmount || 0));

      // Effective tax rate
      let rateNum = Number(line.taxRate ?? 0);

      // Handle category overrides
      const cat = (line.taxCategory || '').toUpperCase();
      if (regime === 'NONE' || cat.includes('ZERO_RATED') || cat.includes('EXEMPT') || treatment === 'EXPORT' || treatment === 'EXEMPT') {
        rateNum = 0;
      } else if (regime === 'VAT' && treatment === 'STANDARD_VAT' && !line.taxRate) {
        rateNum = 5;
      } else if (regime === 'GST' && !line.taxRate && !cat) {
        rateNum = 18;
      }

      const taxRate = new Decimal(rateNum);

      let taxableAmount = new Decimal(0);
      let lineTax = new Decimal(0);
      let lineTotal = new Decimal(0);

      if (pricingMode === 'TAX_INCLUSIVE' && taxRate.greaterThan(0)) {
        const gross = qty.mul(price).sub(discount);
        const divisor = new Decimal(1).add(taxRate.div(100));
        taxableAmount = this.round(gross.div(divisor));
        lineTax = this.round(gross.sub(taxableAmount));
        lineTotal = this.round(gross);
      } else {
        taxableAmount = this.round(qty.mul(price).sub(discount));
        if (taxableAmount.lessThan(0)) taxableAmount = new Decimal(0);
        lineTax = this.round(taxableAmount.mul(taxRate).div(100));
        lineTotal = this.round(taxableAmount.add(lineTax));
      }

      // Calculate component breakdown
      let cgstRate = new Decimal(0);
      let cgstAmount = new Decimal(0);
      let sgstRate = new Decimal(0);
      let sgstAmount = new Decimal(0);
      let igstRate = new Decimal(0);
      let igstAmount = new Decimal(0);
      let vatRate = new Decimal(0);
      let vatAmount = new Decimal(0);

      if (regime === 'GST') {
        if (treatment === 'INTRA_STATE') {
          cgstRate = this.round(taxRate.div(2));
          sgstRate = this.round(taxRate.div(2));
          cgstAmount = this.round(lineTax.div(2));
          sgstAmount = this.round(lineTax.sub(cgstAmount)); // avoid rounding drift
        } else if (treatment === 'INTER_STATE') {
          igstRate = taxRate;
          igstAmount = lineTax;
        } else {
          // EXPORT / ZERO_RATED / EXEMPT
          igstRate = new Decimal(0);
          igstAmount = new Decimal(0);
        }
      } else if (regime === 'VAT') {
        if (treatment === 'STANDARD_VAT') {
          vatRate = taxRate;
          vatAmount = lineTax;
        } else {
          vatRate = new Decimal(0);
          vatAmount = new Decimal(0);
        }
      }

      totalTaxable = totalTaxable.add(taxableAmount);
      totalDiscount = totalDiscount.add(discount);
      totalTax = totalTax.add(lineTax);
      cgstTotal = cgstTotal.add(cgstAmount);
      sgstTotal = sgstTotal.add(sgstAmount);
      igstTotal = igstTotal.add(igstAmount);
      vatTotal = vatTotal.add(vatAmount);
      grandTotal = grandTotal.add(lineTotal);

      return {
        quantity: qty,
        unitPrice: price,
        discountAmount: discount,
        hsnSac: line.hsnSac || null,
        taxCategory: cat || (regime === 'GST' ? 'GST_STANDARD' : 'VAT_STANDARD'),
        taxRate,
        taxableAmount,
        cgstRate,
        cgstAmount,
        sgstRate,
        sgstAmount,
        igstRate,
        igstAmount,
        vatRate,
        vatAmount,
        totalTax: lineTax,
        lineTotal,
      };
    });

    return {
      taxRegime: regime,
      taxTreatment: treatment,
      pricingMode,
      sellerGstin: context.sellerGstin || null,
      sellerTrn: context.sellerTrn || null,
      customerGstin: context.customerGstin || null,
      customerTrn: context.customerTrn || null,
      subtotal: totalTaxable,
      taxableAmount: totalTaxable,
      discountAmount: totalDiscount,
      totalTax,
      cgstTotal,
      sgstTotal,
      igstTotal,
      vatTotal,
      totalAmount: grandTotal,
      lines: calculatedLines,
    };
  }
}

