import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PurchaseOrderService } from '../services/purchase-order.service';
import { InventoryService } from '../services/inventory.service';
import type { PurchaseOrder } from '../types/purchases';
import type { Warehouse } from '../types/inventory';
import type { GoodsReceipt, PurchaseOrderReceipts } from '../types/goods-receipts';
import { decimal4, loadReceipt, PendingReceipt, receiptLock, receiptStorageKey, sameReceipt, validateReceiptSummary } from '../utils/receipt-operation';

interface Props { order: PurchaseOrder; onReceived: () => Promise<void> }
export const PurchaseOrderReceiving: React.FC<Props> = props => {
  const { company, user, isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <p role="status">Loading goods receiving...</p>;
  if (!isAuthenticated || !company || !user || props.order.companyId !== company.id
    || (user.companyId !== undefined && user.companyId !== company.id)) return null;
  if (!['purchase_orders.read', 'inventory.read'].every(permission => user.permissions.includes(permission))) {
    return <p className="text-xs text-slate-400">Goods receipt history is unavailable for your permissions.</p>;
  }
  const canWrite = ['purchase_orders.update', 'inventory.create', 'warehouses.read'].every(permission => user.permissions.includes(permission));
  const scope = JSON.stringify([company.id, user.id, [...user.permissions].sort(), props.order.id]);
  return <ReceivingWorkspace key={scope} {...props} companyId={company.id} userId={user.id} canWrite={canWrite} />;
};

const ReceivingWorkspace: React.FC<Props & { companyId: string; userId: string; canWrite: boolean }> = ({ order, companyId, userId, canWrite, onReceived }) => {
  const key = receiptStorageKey(companyId, userId, order.id);
  const [summary, setSummary] = useState<PurchaseOrderReceipts | null>(null);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseError, setWarehouseError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(false);
  const [warehouseId, setWarehouseId] = useState(order.warehouseId || '');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<PendingReceipt | null>(null);
  const [canDiscard, setCanDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const active = useRef(false); const submitting = useRef(false);
  const readRequest = useRef<AbortController | null>(null); const writeRequest = useRef<AbortController | null>(null);
  const callback = useRef(onReceived); callback.current = onReceived;
  const eligible = canWrite && ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(order.status)
    && !!summary && ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(summary.status);

  async function notify() {
    if (!active.current) return;
    try { await callback.current(); if (active.current) setRefreshFailed(false); }
    catch { if (active.current) setRefreshFailed(true); }
  }
  async function refresh() {
    readRequest.current?.abort(); const controller = new AbortController(); readRequest.current = controller;
    setLoading(true); setError(null); setCanDiscard(false);
    try {
      const data = await PurchaseOrderService.getGoodsReceipts(order.id, controller.signal);
      validateReceiptSummary(data, order.id, companyId, order.currency);
      if (!active.current || controller.signal.aborted) return;
      setSummary(data);
      const operation = loadReceipt(key, companyId, userId, order.id); setPending(operation);
      if (operation) {
        const receipt = data.receipts.find(row => row.requestId === operation.payload.requestId);
        if (receipt) {
          if (!sameReceipt(receipt, operation)) throw new Error('Stored receipt conflicts with recorded data.');
          await receiptLock(key, async () => {
            const current = loadReceipt(key, companyId, userId, order.id);
            if (current?.payload.requestId === operation.payload.requestId) localStorage.removeItem(key);
          });
          if (!active.current || controller.signal.aborted) return;
          setPending(null); setOpen(false); setNotice(`Receipt ${receipt.grnNumber} was already recorded. No additional stock was received.`);
          await notify();
        } else setCanDiscard(operation.phase === 'rejected' && !operation.uncertainEver);
      }
      if (canWrite && ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(data.status)) {
        try {
          const rows = await InventoryService.listWarehouses({ isActive: true }, controller.signal);
          if (!Array.isArray(rows)) throw new Error('Invalid warehouses');
          if (active.current && !controller.signal.aborted) {
            setWarehouses(rows.filter(row => row.companyId === companyId && row.isActive)); setWarehouseError(false);
          }
        } catch { if (active.current && !controller.signal.aborted) { setWarehouseError(true); setWarehouses([]); } }
      }
    } catch (err) {
      if (!active.current || controller.signal.aborted) return;
      const status = (err as { response?: { status?: number } }).response?.status;
      setError(status === 403 ? 'Goods receiving is unavailable for your permissions or subscription.'
        : 'Goods receipt data could not be verified. Retry loading; any pending request reference is preserved.');
    } finally { if (active.current && !controller.signal.aborted) setLoading(false); }
  }
  useEffect(() => {
    active.current = true; void refresh();
    const changed = (event: StorageEvent) => { if (event.key === key && !submitting.current) void refresh(); };
    window.addEventListener('storage', changed);
    return () => { active.current = false; readRequest.current?.abort(); writeRequest.current?.abort(); window.removeEventListener('storage', changed); };
  }, []);

  async function prepare() {
    if (!eligible || !summary || submitting.current) return;
    try {
      if (!warehouses.some(row => row.id === warehouseId)) throw new Error('Choose an active receiving warehouse.');
      const lines = summary.lines.flatMap(line => {
        const value = quantities[line.purchaseOrderLineId]?.trim() || '';
        if (!value || decimal4(value) === 0n) return [];
        if (!/^\d{1,11}(\.\d{1,4})?$/.test(value)) throw new Error('Use quantities with at most four decimal places.');
        if (decimal4(value) > decimal4(line.remainingQuantity)) throw new Error('Receipt quantity exceeds the remaining quantity.');
        if (line.unitCost === null || !/^\d{1,11}(\.\d{1,4})?$/.test(line.unitCost)) throw new Error('Server unit cost is unavailable for this line.');
        return [{ purchaseOrderLineId: line.purchaseOrderLineId, productId: line.productId, quantity: value, unitCost: line.unitCost }];
      });
      if (!lines.length) throw new Error('Enter a positive receipt quantity for at least one line.');
      await receiptLock(key, async () => {
        if (!active.current) return;
        const existing = loadReceipt(key, companyId, userId, order.id);
        if (existing) { setPending(existing); return; }
        const operation: PendingReceipt = { version: 1, companyId, userId, purchaseOrderId: order.id,
          phase: 'prepared', uncertainEver: false, payload: { requestId: crypto.randomUUID(), warehouseId, notes: notes.trim() || null, lines } };
        localStorage.setItem(key, JSON.stringify(operation)); setPending(operation);
      }); setNotice('Review the receipt below. Nothing is submitted until you confirm.');
    } catch (err) { setNotice(err instanceof Error ? err.message : 'Receipt could not be prepared. Nothing was submitted.'); }
  }
  async function discard() {
    if (!pending || submitting.current) return;
    try { await receiptLock(key, async () => {
      const current = loadReceipt(key, companyId, userId, order.id);
      if (!current || current.payload.requestId !== pending.payload.requestId
        || !(current.phase === 'prepared' || (canDiscard && current.phase === 'rejected' && !current.uncertainEver))) throw new Error('Receipt outcome must be resolved first.');
      localStorage.removeItem(key);
      if (active.current) { setPending(null); setCanDiscard(false); setOpen(true); setNotice('You can edit this unrecorded receipt.'); }
    }); } catch { setNotice('Receipt outcome must be resolved before starting another receipt.'); }
  }
  async function submit(retry = false) {
    if (!pending || !canWrite || submitting.current || (!retry && !eligible)) return;
    submitting.current = true; setBusy(true);
    let successful: { receipt: GoodsReceipt; replayed: boolean } | undefined;
    try {
      await receiptLock(key, async () => {
        if (!active.current) return;
        const current = loadReceipt(key, companyId, userId, order.id);
        if (!current || JSON.stringify(current.payload) !== JSON.stringify(pending.payload)
          || (!retry && current.phase !== 'prepared')) throw new Error('Receipt request changed. Check its outcome.');
        const submitted: PendingReceipt = { ...current, phase: 'uncertain', uncertainEver: true };
        localStorage.setItem(key, JSON.stringify(submitted)); setPending(submitted);
        const controller = new AbortController(); writeRequest.current = controller;
        try {
          const result = await PurchaseOrderService.receiveGoods(order.id, current.payload, controller.signal);
          if (!sameReceipt(result.receipt, current) || typeof result.replayed !== 'boolean') throw new Error('Unverified receipt response.');
          localStorage.removeItem(key); successful = result;
        } catch (err) {
          if (!active.current || controller.signal.aborted) return;
          const status = (err as { response?: { status?: number } }).response?.status;
          const rejected = !current.uncertainEver && [400, 403, 404, 422].includes(status || 0);
          const failed: PendingReceipt = { ...current, phase: rejected ? 'rejected' : 'uncertain', uncertainEver: !rejected };
          localStorage.setItem(key, JSON.stringify(failed)); setPending(failed);
          setNotice(status === 403 ? 'Receiving was denied. The request reference is preserved.'
            : status === 409 ? 'Request ID conflict. Check the recorded outcome before doing anything else.'
            : rejected ? 'Receipt was rejected. Check the outcome before editing quantities or warehouse.'
            : 'Receipt outcome is uncertain. Check the outcome or retry exactly the same receipt. Do not start another receipt.');
        }
      });
      if (!active.current) return;
      if (successful) {
        setPending(null); setOpen(false); setQuantities({}); setNotes('');
        setNotice(successful.replayed ? `Receipt ${successful.receipt.grnNumber} was already recorded. No duplicate stock movement was created.`
          : `Receipt ${successful.receipt.grnNumber} recorded successfully.`);
        await refresh(); await notify();
      } else await refresh();
    } catch { if (active.current) setNotice('Receipt retry reference could not be verified. Keep the existing request; reload its outcome before continuing.'); }
    finally { submitting.current = false; if (active.current) setBusy(false); }
  }

  return <section aria-label="Purchase order goods receiving" className="space-y-3 border-t border-slate-800 pt-4 text-xs">
    <h4 className="font-semibold text-white">Goods Receiving &amp; GRN History</h4>
    <p className="text-slate-400">{order.poNumber} · Supplier: {order.supplier?.name || 'Unavailable'}</p>
    {notice && <p role="status" className="text-blue-300 break-words">{notice}</p>}
    {refreshFailed && <div role="alert">Receipt is recorded, but some views could not refresh. <button type="button" onClick={() => { void refresh(); void notify(); }}>Retry view refresh</button></div>}
    {loading && <p role="status">Loading receiving quantities and history...</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" disabled={busy} onClick={() => { void refresh(); }} className="mt-2 px-3 py-2 rounded bg-slate-800">Retry receiving data</button></div>}
    {!loading && !error && summary && <>
      <p className="text-slate-400">PO status: {summary.status}. Unit costs use the server-defined net PO cost basis ({summary.currency}).</p>
      <div className="overflow-x-auto"><table className="w-full text-left whitespace-nowrap">
        <thead className="bg-slate-950 text-slate-400"><tr>{['Product / SKU', 'Ordered', 'Previously received', 'Remaining', 'Unit cost'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
        <tbody>{summary.lines.map(line => <tr key={line.purchaseOrderLineId} className="border-b border-slate-800"><td className="p-2">{line.product.name} / {line.product.sku}</td>
          <td className="p-2">{line.orderedQuantity}</td><td className="p-2">{line.receivedQuantity}</td><td className="p-2">{line.remainingQuantity}</td><td className="p-2">{summary.currency} {line.unitCost ?? 'Unavailable'}</td></tr>)}</tbody>
      </table></div>
      {summary.receipts.length === 0 ? <p className="text-slate-400">No goods receipts recorded yet.</p> : <ul className="space-y-2">{summary.receipts.map(receipt => <li key={receipt.id} className="bg-slate-950/60 rounded p-3 space-y-1">
        <p className="text-white font-mono">{receipt.grnNumber} · {receipt.status}</p><p>Receiving warehouse: {receipt.warehouse?.warehouseCode || 'Unavailable'} {receipt.warehouse?.name}</p>
        <p>Received: {Number.isFinite(Date.parse(receipt.receiptDate)) ? new Date(receipt.receiptDate).toLocaleDateString() : 'Unavailable'}</p>
        {receipt.lines.map((line, index) => <p key={index}>{line.product?.name || line.productId}: {line.receivedQuantity} · {summary.currency} {line.unitCost} / unit · Total {summary.currency} {line.lineTotal}</p>)}
        {receipt.notes && <p className="whitespace-pre-wrap break-words">{receipt.notes}</p>}
      </li>)}</ul>}
      {eligible && !pending && !open && <button type="button" onClick={() => setOpen(true)} className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold">Receive Goods</button>}
      {eligible && open && !pending && <div className="space-y-3 p-3 bg-slate-950 rounded-lg border border-slate-800">
        {warehouseError ? <p role="alert">Active warehouses unavailable. Check warehouse read access and retry receiving data.</p> : warehouses.length === 0 ? <p>No active receiving warehouses available.</p> : <>
          <label className="block">Receiving warehouse<select aria-label="Receiving warehouse" value={warehouseId} onChange={event => setWarehouseId(event.target.value)} className="block w-full mt-1 p-2 rounded bg-slate-900 border border-slate-700">
            <option value="">Choose an active warehouse</option>{warehouses.map(row => <option key={row.id} value={row.id}>{row.warehouseCode} — {row.name}</option>)}
          </select></label>
          {summary.lines.filter(line => decimal4(line.remainingQuantity) > 0n).map(line => <label key={line.purchaseOrderLineId} className="block">Receive {line.product.name} (remaining {line.remainingQuantity})
            <input type="text" inputMode="decimal" aria-label={`Receive quantity for ${line.product.sku}`} value={quantities[line.purchaseOrderLineId] || ''}
              onChange={event => setQuantities(current => ({ ...current, [line.purchaseOrderLineId]: event.target.value }))} className="block w-full mt-1 p-2 rounded bg-slate-900 border border-slate-700" /></label>)}
          <button type="button" onClick={() => setQuantities(Object.fromEntries(summary.lines.map(line => [line.purchaseOrderLineId, line.remainingQuantity])))} className="px-3 py-2 rounded bg-slate-800">Fill remaining quantities</button>
          <label className="block">Receipt notes<textarea aria-label="Receipt notes" value={notes} onChange={event => setNotes(event.target.value)} maxLength={1000} className="block w-full mt-1 p-2 rounded bg-slate-900 border border-slate-700" /></label>
          <button type="button" onClick={() => { void prepare(); }} className="px-3 py-2 rounded bg-blue-600 text-white">Review receipt</button>
        </>}
      </div>}
    </>}
    {pending && <div aria-label="Receipt confirmation" className="space-y-2 p-3 rounded-lg border border-amber-600/40 bg-amber-950/20">
      <p className="font-semibold text-white">{pending.phase === 'prepared' ? 'Confirm goods receiving' : 'Pending receipt outcome'}</p>
      <p className="break-all font-mono">Request reference: {pending.payload.requestId}</p>
      <p>Receiving warehouse: {warehouses.find(row => row.id === pending.payload.warehouseId)?.warehouseCode || pending.payload.warehouseId}</p>
      {pending.payload.lines.map(line => <p key={line.purchaseOrderLineId}>{summary?.lines.find(row => row.purchaseOrderLineId === line.purchaseOrderLineId)?.product.name || line.productId}: {line.quantity} at {order.currency} {line.unitCost}</p>)}
      {pending.payload.notes && <p className="whitespace-pre-wrap break-words">{pending.payload.notes}</p>}
      <p>This records a completed GRN, increases stock for tracked products and updates PO status. Supplier invoices and payments are not created.</p>
      <div className="flex flex-wrap gap-2">
        {canWrite && pending.phase === 'prepared' && <button type="button" disabled={busy || loading || !!error || !eligible} onClick={() => { void submit(); }} className="px-3 py-2 rounded bg-emerald-600 text-white disabled:opacity-50">{busy ? 'Receiving...' : 'Confirm Receive Goods'}</button>}
        {canWrite && pending.phase !== 'prepared' && <button type="button" disabled={busy} onClick={() => { void submit(true); }} className="px-3 py-2 rounded bg-blue-600 text-white disabled:opacity-50">{busy ? 'Receiving...' : 'Retry same receipt'}</button>}
        <button type="button" disabled={busy} onClick={() => { void refresh(); }} className="px-3 py-2 rounded bg-slate-800">Check receipt outcome</button>
        {(pending.phase === 'prepared' || canDiscard) && <button type="button" disabled={busy} onClick={() => { void discard(); }} className="px-3 py-2 rounded bg-slate-800">{pending.phase === 'prepared' ? 'Back to edit' : 'Edit rejected receipt'}</button>}
      </div>
    </div>}
  </section>;
};
