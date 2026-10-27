import { AppError } from './app-error';

/** Explicit product tax metadata is authoritative; never silently rewrite historical prices. */
export function resolveProductTax(
  country: string,
  category?: string | null,
  rawRate?: number | string | { toString(): string } | null
): { category: string; rate: number } {
  const isUae = country === 'UAE';
  const isIndia = country === 'INDIA';
  if (!isUae && !isIndia) {
    throw AppError.badRequest('Unsupported company tax jurisdiction.', 'UNSUPPORTED_TAX_JURISDICTION');
  }
  const normalized = (category || (isUae ? 'VAT_STANDARD' : 'GST_STANDARD')).trim().toUpperCase();
  const defaults: Record<string, number> = isUae
    ? { VAT_STANDARD: 5, VAT_ZERO_RATED: 0, VAT_EXEMPT: 0 }
    : { GST_STANDARD: 18, GST_REDUCED_5: 5, GST_HIGH_40: 40,
        GST_REDUCED_12: 12, GST_HIGH_28: 28, GST_ZERO_RATED: 0, GST_EXEMPT: 0 };
  if (!Object.prototype.hasOwnProperty.call(defaults, normalized)) {
    throw AppError.badRequest(
      'Product tax category does not match the company jurisdiction. Edit the product tax settings.',
      'INVALID_PRODUCT_TAX_CATEGORY'
    );
  }
  const rate = rawRate == null ? defaults[normalized] : Number(rawRate);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100
      || rate !== defaults[normalized]) {
    throw AppError.badRequest(
      'Product tax rate does not match its jurisdiction and tax category. Edit the product tax settings.',
      'INVALID_PRODUCT_TAX_RATE'
    );
  }
  return { category: normalized, rate };
}
