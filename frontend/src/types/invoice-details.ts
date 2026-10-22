import type { SalesInvoice, SalesInvoiceLine } from './sales';

type LineDecimals = 'quantity' | 'unitPrice' | 'discountAmount' | 'taxRate' | 'taxableAmount'
  | 'cgstRate' | 'cgstAmount' | 'sgstRate' | 'sgstAmount' | 'igstRate' | 'igstAmount'
  | 'vatRate' | 'vatAmount' | 'totalTax' | 'lineTotal';
type InvoiceDecimals = 'subtotal' | 'discountAmount' | 'taxableAmount' | 'totalTax'
  | 'cgstTotal' | 'sgstTotal' | 'igstTotal' | 'vatTotal' | 'totalAmount' | 'paidAmount' | 'balanceAmount';

// Prisma Decimal values arrive as strings; retain them without Number conversion.
export type InvoiceDetailsLine = Omit<SalesInvoiceLine, LineDecimals>
  & { [K in LineDecimals]?: string | number | null };
export type InvoiceDetailsData = Omit<SalesInvoice, InvoiceDecimals | 'lines'>
  & { companyId: string; lines: InvoiceDetailsLine[] }
  & { [K in InvoiceDecimals]?: string | number | null };
