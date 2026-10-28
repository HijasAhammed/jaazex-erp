/**
 * High-performance, zero-dependency RFC-compliant PDF-1.4 Generator
 * Specifically designed for professional, print-friendly B2B invoices.
 */

export interface InvoicePdfCompany {
  name: string;
  country?: string | null;
  currency?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  email?: string | null;
  phone?: string | null;
  gstin?: string | null;
  trn?: string | null;
}

export interface InvoicePdfCustomer {
  name: string;
  customerCode?: string | null;
  email?: string | null;
  phone?: string | null;
  billingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  taxNumber?: string | null;
}

export interface InvoicePdfLine {
  productId: string;
  productName?: string;
  description?: string | null;
  quantity: number | string;
  unitPrice: number | string;
  discountAmount?: number | string;
  taxRate?: number | string;
  taxAmount?: number | string;
  lineTotal: number | string;
}

export interface InvoicePdfPayment {
  paymentNumber: string;
  paymentDate: string;
  amount: number | string;
  paymentMethod: string;
}

export interface InvoicePdfInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string | Date;
  dueDate: string | Date;
  status: string;
  taxRegime?: string | null;
  /** Immutable issuer registration identifiers saved when the invoice was calculated. */
  sellerGstin?: string | null;
  sellerTrn?: string | null;
  currency: string;
  subtotal: number | string;
  discountAmount?: number | string;
  taxableAmount?: number | string;
  totalTax: number | string;
  cgstTotal?: number | string;
  sgstTotal?: number | string;
  igstTotal?: number | string;
  vatTotal?: number | string;
  totalAmount: number | string;
  paidAmount?: number | string;
  balanceAmount?: number | string;
  notes?: string | null;
  customer: InvoicePdfCustomer;
  lines: InvoicePdfLine[];
  payments?: InvoicePdfPayment[];
}

export interface InvoicePdfData {
  company: InvoicePdfCompany;
  invoice: InvoicePdfInvoice;
  generatedAt?: string;
}

export class InvoicePdfGenerator {
  /**
   * Escape text for PDF string literals
   */
  static escapeText(text: unknown): string {
    if (text === null || text === undefined) return '';
    // Replace non-ASCII characters with safe ASCII equivalents
    return String(text)
      .replace(/₹/g, 'INR ')
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  /**
   * Format numbers to 2 decimal places
   */
  static formatAmount(amount: number | string | undefined | null, currency: string = ''): string {
    if (amount === null || amount === undefined) return '0.00';
    const num = Number(amount);
    const formatted = isNaN(num) ? '0.00' : num.toFixed(2);
    return currency ? `${currency} ${formatted}` : formatted;
  }

  /**
   * Format dates to YYYY-MM-DD
   */
  static formatDate(d: string | Date | undefined | null): string {
    if (!d) return '';
    if (d instanceof Date) return d.toISOString().slice(0, 10);
    return String(d).slice(0, 10);
  }

  /**
   * Generates a complete binary PDF buffer for a sales invoice
   */
  static generate(data: InvoicePdfData): Buffer {
    const { company, invoice } = data;
    const currency = invoice.currency || company.currency || 'INR';

    // Standard A4: 595.28 x 841.89 points
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const margin = 40;
    const printableWidth = pageWidth - margin * 2;

    const pages: string[][] = [[]];
    let streamLines: string[] = pages[0];

    // Helper: Draw text
    const drawText = (
      text: string,
      x: number,
      y: number,
      font: 'F1' | 'F2' = 'F1',
      size: number = 10,
      r = 0.1,
      g = 0.1,
      b = 0.1
    ) => {
      streamLines.push(`${r} ${g} ${b} rg`);
      streamLines.push(`BT /${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${InvoicePdfGenerator.escapeText(text)}) Tj ET`);
    };

    // Helper: Draw right-aligned text
    const drawRightText = (
      text: string,
      rightX: number,
      y: number,
      font: 'F1' | 'F2' = 'F1',
      size: number = 10,
      r = 0.1,
      g = 0.1,
      b = 0.1,
      approxCharWidth = 5.5
    ) => {
      const estimatedWidth = text.length * approxCharWidth * (size / 10);
      drawText(text, rightX - estimatedWidth, y, font, size, r, g, b);
    };

    // Helper: Draw horizontal line
    const drawLine = (x1: number, y1: number, x2: number, y2: number, lineWidth = 0.5, r = 0.8, g = 0.8, b = 0.8) => {
      streamLines.push(`${r} ${g} ${b} RG ${lineWidth} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    };

    // Helper: Draw rectangle
    const drawRect = (x: number, y: number, w: number, h: number, r = 0.95, g = 0.95, b = 0.95) => {
      streamLines.push(`${r} ${g} ${b} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    };

    let curY = pageHeight - margin - 20;
    const newPage = () => {
      streamLines = [];
      pages.push(streamLines);
      curY = pageHeight - margin - 25;
      drawText(`${invoice.invoiceNumber} — continued`, margin, curY, 'F2', 11, 0.1, 0.2, 0.4);
      curY -= 34;
    };

    // Header Background Accent Bar
    drawRect(margin, curY - 5, printableWidth, 3, 0.15, 0.38, 0.92);

    // Company & Document Header
    drawText((company.name || 'JAAZEX ERP TENANT').slice(0, 39), margin, curY, 'F2', 13, 0.08, 0.15, 0.35);
    drawRightText(invoice.taxRegime === 'NONE' ? 'COMMERCIAL INVOICE' : 'TAX INVOICE', margin + printableWidth, curY, 'F2', invoice.taxRegime === 'NONE' ? 12 : 16, 0.15, 0.38, 0.92, 7.5);

    curY -= 20;

    // Company info (Left) vs Invoice Meta (Right)
    const companyAddress = [
      company.address,
      [company.city, company.state, company.postalCode].filter(Boolean).join(', '),
      company.country,
      // Never fill a historical invoice with a GSTIN/TRN added to company settings later.
      invoice.taxRegime === 'GST' && invoice.sellerGstin
        ? `GSTIN: ${invoice.sellerGstin}`
        : invoice.taxRegime === 'VAT' && invoice.sellerTrn
          ? `TRN: ${invoice.sellerTrn}` : null,
      company.email ? `Email: ${company.email}` : null,
      company.phone ? `Phone: ${company.phone}` : null,
    ].filter(Boolean) as string[];

    let compY = curY;
    for (const line of companyAddress) {
      drawText(line, margin, compY, 'F1', 9, 0.3, 0.3, 0.3);
      compY -= 13;
    }

    let metaY = curY;
    drawRightText(`Invoice #: ${invoice.invoiceNumber}`, margin + printableWidth, metaY, 'F2', 10, 0.1, 0.1, 0.1, 6);
    metaY -= 14;
    drawRightText(`Invoice Date: ${InvoicePdfGenerator.formatDate(invoice.invoiceDate)}`, margin + printableWidth, metaY, 'F1', 9, 0.3, 0.3, 0.3, 5.2);
    metaY -= 13;
    drawRightText(`Due Date: ${InvoicePdfGenerator.formatDate(invoice.dueDate)}`, margin + printableWidth, metaY, 'F1', 9, 0.3, 0.3, 0.3, 5.2);
    metaY -= 13;
    drawRightText(`Status: ${invoice.status}`, margin + printableWidth, metaY, 'F2', 9, 0.15, 0.38, 0.92, 5.5);

    curY = Math.min(compY, metaY) - 15;

    drawLine(margin, curY, margin + printableWidth, curY, 0.5, 0.85, 0.85, 0.85);
    curY -= 15;

    // Customer Billing Box
    drawRect(margin, curY - 69, printableWidth, 80, 0.97, 0.98, 1.0);
    drawText('BILL TO:', margin + 10, curY, 'F2', 9, 0.2, 0.4, 0.8);
    curY -= 16;
    drawText(invoice.customer.name.slice(0, 78), margin + 10, curY, 'F2', 10, 0.1, 0.1, 0.1);
    curY -= 14;
    if (invoice.customer.customerCode) {
      drawText(invoice.customer.customerCode, margin + 10, curY, 'F1', 8, 0.5, 0.5, 0.5);
    }
    curY -= 13;

    const custAddr = [
      invoice.customer.billingAddress,
      [invoice.customer.city, invoice.customer.state, invoice.customer.postalCode].filter(Boolean).join(', '),
      invoice.customer.taxNumber ? `Tax Reg: ${invoice.customer.taxNumber}` : null,
    ].filter(Boolean).join(' | ');

    if (custAddr) {
      drawText(custAddr, margin + 10, curY, 'F1', 8.5, 0.3, 0.3, 0.3);
    }

    curY -= 32;

    // Line Items Table Header
    const colDescX = margin + 5;
    const colQtyX = margin + 260;
    const colPriceX = margin + 340;
    const colTaxX = margin + 420;
    const colTotalX = margin + printableWidth - 5;

    drawRect(margin, curY - 5, printableWidth, 18, 0.92, 0.94, 0.98);
    drawText('ITEM DESCRIPTION', colDescX, curY, 'F2', 8.5, 0.1, 0.2, 0.4);
    drawRightText('QTY', colQtyX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
    drawRightText('UNIT PRICE', colPriceX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
    drawRightText('TAX', colTaxX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
    drawRightText('TOTAL', colTotalX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);

    curY -= 18;

    // Line Items Rows
    for (const line of invoice.lines) {
      if (curY < margin + 195) {
        newPage();
        drawRect(margin, curY - 5, printableWidth, 18, 0.92, 0.94, 0.98);
        drawText('ITEM DESCRIPTION', colDescX, curY, 'F2', 8.5, 0.1, 0.2, 0.4);
        drawRightText('QTY', colQtyX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
        drawRightText('UNIT PRICE', colPriceX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
        drawRightText('TAX', colTaxX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
        drawRightText('TOTAL', colTotalX, curY, 'F2', 8.5, 0.1, 0.2, 0.4, 5.5);
        curY -= 20;
      }

      const itemTitle = line.productName || line.description || 'Product';
      const taxStr = line.taxRate ? `${line.taxRate}%` : '0%';

      drawText(itemTitle.slice(0, 45), colDescX, curY, 'F1', 8.5, 0.1, 0.1, 0.1);
      drawRightText(String(line.quantity), colQtyX, curY, 'F1', 8.5, 0.2, 0.2, 0.2, 5);
      drawRightText(InvoicePdfGenerator.formatAmount(line.unitPrice), colPriceX, curY, 'F1', 8.5, 0.2, 0.2, 0.2, 5);
      drawRightText(taxStr, colTaxX, curY, 'F1', 8.5, 0.3, 0.3, 0.3, 5);
      drawRightText(InvoicePdfGenerator.formatAmount(line.lineTotal), colTotalX, curY, 'F2', 8.5, 0.1, 0.1, 0.1, 5.2);

      curY -= 8;
      drawLine(margin, curY, margin + printableWidth, curY, 0.2, 0.9, 0.9, 0.9);
      curY -= 10;
    }

    curY -= 5;
    if (curY < margin + 180) {
      newPage();
      drawText('Invoice totals', margin, curY, 'F2', 11, 0.1, 0.2, 0.4);
      curY -= 35;
    }

    // Totals Section (Right side)
    const totalsLabelX = margin + printableWidth - 180;
    const totalsValueX = margin + printableWidth - 5;

    const subtotal = InvoicePdfGenerator.formatAmount(invoice.subtotal, currency);
    drawText('Subtotal:', totalsLabelX, curY, 'F1', 9, 0.3, 0.3, 0.3);
    drawRightText(subtotal, totalsValueX, curY, 'F1', 9, 0.2, 0.2, 0.2, 5.2);
    curY -= 13;

    if (Number(invoice.discountAmount || 0) > 0) {
      drawText('Discount:', totalsLabelX, curY, 'F1', 9, 0.3, 0.3, 0.3);
      drawRightText(`-${InvoicePdfGenerator.formatAmount(invoice.discountAmount, currency)}`, totalsValueX, curY, 'F1', 9, 0.8, 0.2, 0.2, 5.2);
      curY -= 13;
    }

    if (Number(invoice.cgstTotal || 0) > 0) {
      drawText('CGST Total:', totalsLabelX, curY, 'F1', 8.5, 0.4, 0.4, 0.4);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.cgstTotal, currency), totalsValueX, curY, 'F1', 8.5, 0.3, 0.3, 0.3, 5.2);
      curY -= 12;
    }

    if (Number(invoice.sgstTotal || 0) > 0) {
      drawText('SGST Total:', totalsLabelX, curY, 'F1', 8.5, 0.4, 0.4, 0.4);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.sgstTotal, currency), totalsValueX, curY, 'F1', 8.5, 0.3, 0.3, 0.3, 5.2);
      curY -= 12;
    }

    if (Number(invoice.igstTotal || 0) > 0) {
      drawText('IGST Total:', totalsLabelX, curY, 'F1', 8.5, 0.4, 0.4, 0.4);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.igstTotal, currency), totalsValueX, curY, 'F1', 8.5, 0.3, 0.3, 0.3, 5.2);
      curY -= 12;
    }

    if (Number(invoice.vatTotal || 0) > 0) {
      drawText('VAT Total:', totalsLabelX, curY, 'F1', 8.5, 0.4, 0.4, 0.4);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.vatTotal, currency), totalsValueX, curY, 'F1', 8.5, 0.3, 0.3, 0.3, 5.2);
      curY -= 12;
    }

    // No second tax-total line when IGST (or any other component) is already shown.
    const hasComponentTax = ['cgstTotal', 'sgstTotal', 'igstTotal', 'vatTotal']
      .some(key => Number(invoice[key as keyof InvoicePdfInvoice] || 0) > 0);
    if (!hasComponentTax && Number(invoice.totalTax || 0) > 0) {
      drawText('Total Tax:', totalsLabelX, curY, 'F1', 9, 0.3, 0.3, 0.3);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.totalTax, currency), totalsValueX, curY, 'F1', 9, 0.2, 0.2, 0.2, 5.2);
      curY -= 13;
    }

    drawLine(totalsLabelX, curY + 2, totalsValueX, curY + 2, 0.5, 0.7, 0.7, 0.7);
    curY -= 3;

    // Total Amount highlight box
    drawRect(totalsLabelX - 5, curY - 39, 190, 45, 0.94, 0.97, 0.94);
    drawText('TOTAL AMOUNT:', totalsLabelX, curY - 4, 'F2', 10, 0.05, 0.4, 0.15);
    drawRightText(InvoicePdfGenerator.formatAmount(invoice.totalAmount, currency), totalsValueX, curY - 25, 'F2', 11, 0.05, 0.4, 0.15, 6.2);
    curY -= 51;

    // Paid & Balance info
    if (invoice.paidAmount !== undefined || invoice.balanceAmount !== undefined) {
      drawText('Paid Amount:', totalsLabelX, curY, 'F1', 8.5, 0.3, 0.3, 0.3);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.paidAmount || 0, currency), totalsValueX, curY, 'F1', 8.5, 0.2, 0.5, 0.2, 5.2);
      curY -= 12;

      drawText('Balance Due:', totalsLabelX, curY, 'F2', 9, 0.7, 0.2, 0.1);
      drawRightText(InvoicePdfGenerator.formatAmount(invoice.balanceAmount || 0, currency), totalsValueX, curY, 'F2', 9, 0.7, 0.2, 0.1, 5.5);
      curY -= 15;
    }

    // Notes
    if (invoice.notes) {
      const notesY = Math.max(curY, margin + 45);
      drawText('Notes & Terms:', margin, notesY, 'F2', 8.5, 0.3, 0.3, 0.3);
      drawText(invoice.notes.slice(0, 90), margin, notesY - 12, 'F1', 8, 0.4, 0.4, 0.4);
    }

    // Repeat footer on each PDF page, including continuation pages.
    for (let i = 0; i < pages.length; i++) {
      streamLines = pages[i];
      drawLine(margin, margin + 25, margin + printableWidth, margin + 25, 0.5, 0.85, 0.85, 0.85);
      drawText('Generated by Jaazex ERP SaaS', margin, margin + 12, 'F1', 7.5, 0.5, 0.5, 0.5);
      drawRightText(`Page ${i + 1} of ${pages.length}`, margin + printableWidth, margin + 12, 'F1', 8, 0.5, 0.5, 0.5, 4.5);
    }

    // Create a PDF page and matching content stream for every page of invoice items.
    const fontRegular = 3 + 2 * pages.length;
    const fontBold = fontRegular + 1;
    const kids = pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ');
    const objects: string[] = [
      '1 0 obj\r\n<< /Type /Catalog /Pages 2 0 R >>\r\nendobj',
      `2 0 obj\r\n<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\r\nendobj`,
    ];
    pages.forEach((lines, i) => {
      const pageId = 3 + 2 * i;
      const contentId = pageId + 1;
      const content = lines.join('\r\n');
      const length = Buffer.byteLength(content, 'latin1');
      objects.push(`${pageId} 0 obj\r\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentId} 0 R >>\r\nendobj`);
      objects.push(`${contentId} 0 obj\r\n<< /Length ${length} >>\r\nstream\r\n${content}\r\nendstream\r\nendobj`);
    });
    objects.push(`${fontRegular} 0 obj\r\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\r\nendobj`);
    objects.push(`${fontBold} 0 obj\r\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\r\nendobj`);

    let pdf = '%PDF-1.4\r\n';
    const xrefs: number[] = [0];

    for (const obj of objects) {
      xrefs.push(Buffer.byteLength(pdf, 'latin1'));
      pdf += obj + '\r\n';
    }

    const startxref = Buffer.byteLength(pdf, 'latin1');
    pdf += 'xref\r\n';
    pdf += `0 ${objects.length + 1}\r\n`;
    pdf += '0000000000 65535 f\r\n';

    for (let i = 1; i <= objects.length; i++) {
      pdf += String(xrefs[i]).padStart(10, '0') + ' 00000 n\r\n';
    }

    pdf += `trailer\r\n<< /Size ${objects.length + 1} /Root 1 0 R >>\r\n`;
    pdf += `startxref\r\n${startxref}\r\n%%EOF\r\n`;

    return Buffer.from(pdf, 'latin1');
  }
}

