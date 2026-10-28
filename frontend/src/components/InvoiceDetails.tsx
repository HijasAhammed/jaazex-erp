import React, { useEffect, useRef, useState } from 'react';
import { SalesService } from '../services/sales.service';
import { StatusBadge } from './ui/StatusBadge';
import { formatFinancialCurrency } from '../utils/financial-format';
import type { InvoiceDetailsData } from '../types/invoice-details';
import { DraftInvoiceWarehouse } from './DraftInvoiceWarehouse';

function money(value: unknown, currency: string): string {
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return 'Unavailable';
  const [integer, fraction = ''] = raw.split('.');
  return formatFinancialCurrency(`${integer}.${fraction.padEnd(2, '0')}`, currency);
}

function date(value: string, timezone: string): string {
  return Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString('en-GB', { timeZone: timezone }) : 'Unavailable';
}

export const InvoiceDetails: React.FC<{
  invoiceId: string; companyId: string; country: string; onClose: () => void; canUpdateWarehouse?: boolean;
}> = ({ invoiceId, companyId, country, onClose, canUpdateWarehouse = false }) => {
  const [invoice, setInvoice] = useState<InvoiceDetailsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [warehouseSaved, setWarehouseSaved] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = typeof document === 'undefined' ? null : document.activeElement;
    closeRef.current?.focus();
    return () => { if (typeof HTMLElement !== 'undefined' && previous instanceof HTMLElement) previous.focus(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setInvoice(null); setError(null);
    void SalesService.getSalesInvoice(invoiceId, controller.signal).then(response => {
      if (controller.signal.aborted) return;
      const data = response?.data;
      if (response?.success !== true || data?.id !== invoiceId || data?.companyId !== companyId
        || !Array.isArray(data?.lines) || !['INR', 'AED'].includes(data?.currency)) {
        throw new Error('Invalid invoice response');
      }
      setInvoice(data);
    }).catch((err: { response?: { status?: number } }) => {
      if (controller.signal.aborted) return;
      const status = err.response?.status;
      setError(status === 403 ? 'Invoice details are unavailable for your permissions or subscription.'
        : status === 404 ? 'Invoice not found or unavailable for this company.'
        : 'Invoice details could not be loaded. Please try again.');
    });
    return () => controller.abort();
  }, [invoiceId, companyId, attempt]);

  const timezone = country === 'UAE' ? 'Asia/Dubai' : 'Asia/Kolkata';
  const taxFields = country === 'UAE' ? (['vat'] as const) : (['cgst', 'sgst', 'igst'] as const);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    if (event.key === 'Tab') {
      const buttons = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), select:not([disabled])');
      if (!buttons?.length) return;
      const first = buttons[0]; const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  };

  return <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby="invoice-details-title" onKeyDown={onKeyDown}
      className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl">
      <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
        <h2 id="invoice-details-title" className="text-sm font-semibold text-white">Invoice Details{invoice ? `: ${invoice.invoiceNumber}` : ''}</h2>
        <button ref={closeRef} type="button" onClick={onClose} className="text-xs text-slate-300 hover:text-white">Close invoice details</button>
      </div>
      <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs text-slate-300">
        {!invoice && !error && <p role="status">Loading invoice details...</p>}
        {error && <div role="alert" className="space-y-3"><p>{error}</p>
          <button type="button" onClick={() => setAttempt(value => value + 1)} className="px-3 py-2 bg-slate-800 rounded-lg">Retry invoice details</button>
        </div>}
        {invoice && <>
          <p className="text-slate-400">Opening this view does not finalize the invoice or deduct stock.</p>
          {warehouseSaved && <p role="status" className="text-emerald-400">Warehouse saved. Invoice remains DRAFT; no stock moved.</p>}
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div><dt>Invoice number</dt><dd className="text-white font-mono">{invoice.invoiceNumber}</dd></div>
            <div><dt>Status</dt><dd><StatusBadge status={invoice.status} /></dd></div>
            <div><dt>Customer</dt><dd className="text-white">{invoice.customer?.name || 'Unavailable'}</dd></div>
            <div><dt>Invoice date</dt><dd>{date(invoice.invoiceDate, timezone)}</dd></div>
            <div><dt>Due date</dt><dd>{date(invoice.dueDate, timezone)}</dd></div>
            <div><dt>Dispatch warehouse</dt><dd>{invoice.warehouse?.name || 'Not assigned'}{invoice.warehouse?.warehouseCode ? ` (${invoice.warehouse.warehouseCode})` : ''}</dd></div>
            <div><dt>Currency</dt><dd>{invoice.currency}</dd></div>
            <div><dt>Tax regime / pricing</dt><dd>{invoice.taxRegime || 'Unavailable'} / {invoice.pricingMode || 'Unavailable'}</dd></div>
          </dl>
          {invoice.status === 'DRAFT' && canUpdateWarehouse && <DraftInvoiceWarehouse
            invoiceId={invoiceId} companyId={companyId} warehouseId={invoice.warehouseId}
            onSaved={() => { setWarehouseSaved(true); setAttempt(value => value + 1); }} />}
          {invoice.taxRegime === 'NONE' && country === 'INDIA' && (
            <p className="text-amber-300">Commercial invoice without GST, based on the registration status saved when this invoice was created. Changing company tax settings will not recalculate an existing invoice.</p>
          )}
          {invoice.taxRegime && invoice.taxRegime !== 'NONE' && invoice.taxRegime !== (country === 'UAE' ? 'VAT' : 'GST') &&
            <p role="alert" className="text-amber-300">Invoice tax regime differs from company region. Review the tax configuration before finalizing.</p>}
          <div className="overflow-x-auto">
            {invoice.lines.length === 0 ? <p>No line items available.</p> : <table className="w-full text-left text-xs whitespace-nowrap">
              <caption className="text-left text-sm text-white font-semibold mb-3">Invoice line items</caption>
              <thead className="bg-slate-950 text-slate-400"><tr>{['Product / SKU', 'Quantity', 'Unit price', 'Discount', 'Tax rate', 'Taxable amount', 'Tax amount', 'Line total'].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-800">{invoice.lines.map((line, index) => <tr key={line.id || index}>
                <td className="p-3"><p className="text-white">{line.product?.name || line.description || 'Unavailable product'}</p><p>{line.product?.sku || 'SKU unavailable'}</p>{line.description && <p className="whitespace-normal max-w-xs">{line.description}</p>}</td>
                <td className="p-3">{line.quantity ?? 'Unavailable'}</td>
                <td className="p-3">{money(line.unitPrice, invoice.currency)}</td>
                <td className="p-3">{money(line.discountAmount, invoice.currency)}</td>
                <td className="p-3">{line.taxRate == null ? 'Unavailable' : `${line.taxRate}%`}</td>
                <td className="p-3">{money(line.taxableAmount, invoice.currency)}</td>
                <td className="p-3"><p>{money(line.totalTax, invoice.currency)}</p>
                  {taxFields.map(tax => line[`${tax}Amount`] == null || Number(line[`${tax}Amount`]) === 0 ? null : <p key={tax} className="text-slate-400">{tax.toUpperCase()} {line[`${tax}Rate`] == null ? '' : `${line[`${tax}Rate`]}%`}: {money(line[`${tax}Amount`], invoice.currency)}</p>)}
                </td>
                <td className="p-3 font-semibold text-white">{money(line.lineTotal, invoice.currency)}</td>
              </tr>)}</tbody>
            </table>}
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {([
              ['Subtotal', invoice.subtotal], ['Discounts (recorded)', invoice.discountAmount],
              ['Taxable amount', invoice.taxableAmount], ['Total tax', invoice.totalTax],
              ['Final amount', invoice.totalAmount], ['Paid amount', invoice.paidAmount],
              ['Outstanding balance', invoice.balanceAmount],
            ] as const).map(([label, value]) => <div key={label} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800"><dt>{label}</dt><dd className="text-white font-semibold mt-1">{money(value, invoice.currency)}</dd></div>)}
          </dl>
          <div><h3 className="font-semibold text-white mb-2">Invoice notes</h3><p className="whitespace-pre-wrap break-words">{invoice.notes || 'No notes provided.'}</p></div>
        </>}
      </div>
    </div>
  </div>;
};
