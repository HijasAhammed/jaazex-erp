import { describe, it, expect } from 'vitest';
import { InvoicePdfGenerator, InvoicePdfData } from '../../src/utils/invoice-pdf-generator';

describe('InvoicePdfGenerator Unit Tests', () => {
  const sampleData: InvoicePdfData = {
    company: {
      name: 'Jaazex Technologies Ltd',
      country: 'INDIA',
      currency: 'INR',
      address: '100 Tech Park',
      city: 'Kochi',
      state: 'Kerala',
      postalCode: '682001',
      gstin: '32AABCJ1234D1Z5',
      email: 'billing@jaazex.com',
      phone: '+91 9876543210',
    },
    invoice: {
      id: 'inv-uuid-1234-5678',
      invoiceNumber: 'JZX-INV-000042',
      invoiceDate: '2026-10-21',
      dueDate: '2026-11-20',
      status: 'FINALIZED',
      currency: 'INR',
      subtotal: '2500.00',
      discountAmount: '100.00',
      totalTax: '432.00',
      cgstTotal: '216.00',
      sgstTotal: '216.00',
      totalAmount: '2832.00',
      paidAmount: '1000.00',
      balanceAmount: '1832.00',
      notes: 'Thank you for your business. Payment terms net 30 days.',
      customer: {
        name: 'Alpha Solutions & Trade (Pvt) Ltd',
        customerCode: 'CUST-007',
        billingAddress: '42 Commercial Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'INDIA',
        taxNumber: '29ABCDE1234F1Z5',
      },
      lines: [
        {
          productId: 'prod-1',
          productName: 'ERP Subscription Enterprise (1 Year)',
          quantity: 1,
          unitPrice: '2000.00',
          discountAmount: '0.00',
          taxRate: 18,
          lineTotal: '2000.00',
        },
        {
          productId: 'prod-2',
          productName: 'Implementation & Training Support',
          quantity: 5,
          unitPrice: '100.00',
          discountAmount: '100.00',
          taxRate: 18,
          lineTotal: '400.00',
        },
      ],
    },
  };

  it('generates a valid RFC-compliant PDF-1.4 binary buffer', () => {
    const pdfBuffer = InvoicePdfGenerator.generate(sampleData);

    expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
    expect(pdfBuffer.length).toBeGreaterThan(500);

    // Verify PDF header magic bytes (%PDF-1.4)
    const header = pdfBuffer.subarray(0, 8).toString('latin1');
    expect(header).toBe('%PDF-1.4');

    // Verify PDF EOF marker
    const tail = pdfBuffer.subarray(pdfBuffer.length - 10).toString('latin1');
    expect(tail).toContain('%%EOF');
  });

  it('escapes special characters and parenthesis safely', () => {
    expect(InvoicePdfGenerator.escapeText('Company (India) Ltd')).toBe('Company \\(India\\) Ltd');
    expect(InvoicePdfGenerator.escapeText('Path\\To\\Folder')).toBe('Path\\\\To\\\\Folder');
    expect(InvoicePdfGenerator.escapeText('Price ₹100')).toBe('Price INR 100');
  });

  it('formats amounts with 2 decimal precision', () => {
    expect(InvoicePdfGenerator.formatAmount(100)).toBe('100.00');
    expect(InvoicePdfGenerator.formatAmount('250.5', 'INR')).toBe('INR 250.50');
    expect(InvoicePdfGenerator.formatAmount(null)).toBe('0.00');
  });

  it('includes invoice number, customer name and monetary totals in PDF content', () => {
    const pdfBuffer = InvoicePdfGenerator.generate(sampleData);
    const pdfString = pdfBuffer.toString('latin1');

    expect(pdfString).toContain('JZX-INV-000042');
    expect(pdfString).toContain('Alpha Solutions & Trade \\(Pvt\\) Ltd');
    expect(pdfString).toContain('2832.00');
    expect(pdfString).toContain('32AABCJ1234D1Z5');
  });
});

