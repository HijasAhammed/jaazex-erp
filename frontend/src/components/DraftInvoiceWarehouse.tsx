import React, { useEffect, useRef, useState } from 'react';
import { InventoryService } from '../services/inventory.service';
import { SalesService } from '../services/sales.service';
import type { Warehouse } from '../types/inventory';

export const DraftInvoiceWarehouse: React.FC<{
  invoiceId: string; companyId: string; warehouseId?: string | null; onSaved: () => void;
}> = ({ invoiceId, companyId, warehouseId, onSaved }) => {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selected, setSelected] = useState(warehouseId || '');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const saveRequest = useRef<AbortController | null>(null);
  useEffect(() => () => { saveRequest.current?.abort(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError(false);
    void InventoryService.listWarehouses({ isActive: true }, controller.signal).then(rows => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(rows)) throw new Error('Invalid warehouse response');
      setWarehouses(rows.filter(row => row.companyId === companyId && row.isActive === true));
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [companyId, attempt]);

  const save = async () => {
    if (saving || !warehouses.some(row => row.id === selected)) return;
    const controller = new AbortController(); saveRequest.current = controller;
    setSaving(true); setSaveError(false);
    try {
      const result = await SalesService.assignInvoiceWarehouse(invoiceId, selected, controller.signal);
      if (controller.signal.aborted) return;
      if (result?.success !== true || result.data?.id !== invoiceId || result.data?.companyId !== companyId
        || result.data?.status !== 'DRAFT' || result.data?.warehouseId !== selected) throw new Error('Invalid save response');
      onSaved();
    } catch {
      if (!controller.signal.aborted) setSaveError(true);
    } finally { if (!controller.signal.aborted) setSaving(false); }
  };

  return <section aria-label="Draft dispatch warehouse" className="p-4 border border-slate-800 rounded-lg bg-slate-950/60 space-y-3">
    <h3 className="font-semibold text-white">Draft dispatch warehouse</h3>
    <p className="text-slate-400">Save a warehouse before finalizing. Saving does not finalize this invoice or move stock.</p>
    {loading ? <p role="status">Loading active warehouses...</p> : loadError ? <div role="alert">
      <p>Active warehouses could not be loaded. Check warehouse read access and try again.</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)} className="mt-2 px-3 py-2 rounded bg-slate-800">Retry warehouses</button>
    </div> : warehouses.length === 0 ? <p>No active warehouses available for this company.</p> : <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
      <div className="flex-1"><label htmlFor="draft-warehouse" className="block mb-1">Dispatch warehouse</label>
        <select id="draft-warehouse" value={selected} disabled={saving} onChange={event => setSelected(event.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white">
          <option value="">Choose an active warehouse</option>
          {warehouses.map(row => <option key={row.id} value={row.id}>{row.warehouseCode} — {row.name}</option>)}
        </select>
      </div>
      <button type="button" onClick={() => { void save(); }} disabled={saving || selected === warehouseId || !warehouses.some(row => row.id === selected)}
        className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50">{saving ? 'Saving warehouse...' : 'Save warehouse'}</button>
    </div>}
    {saveError && <p role="alert">Warehouse could not be saved. The invoice must still be DRAFT and the warehouse active and accessible. Review or retry your selection.</p>}
  </section>;
};
