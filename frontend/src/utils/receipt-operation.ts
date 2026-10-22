import type { GoodsReceipt, PurchaseOrderReceipts, ReceiptRequest } from '../types/goods-receipts';

export interface PendingReceipt {
  version: 1; companyId: string; userId: string; purchaseOrderId: string;
  phase: 'prepared' | 'uncertain' | 'rejected'; uncertainEver: boolean; payload: ReceiptRequest;
}
export function decimal4(value: string): bigint {
  if (typeof value !== 'string' || !/^\d{1,13}(\.\d{1,4})?$/.test(value)) throw new Error('Invalid decimal value.');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
}
export function receiptStorageKey(companyId: string, userId: string, orderId: string) {
  return `jaazex:pending-grn:${companyId}:${userId}:${orderId}`;
}
export function loadReceipt(key: string, companyId: string, userId: string, orderId: string): PendingReceipt | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const operation = JSON.parse(raw) as PendingReceipt;
  if (operation.version !== 1 || operation.companyId !== companyId || operation.userId !== userId
    || operation.purchaseOrderId !== orderId || !['prepared', 'uncertain', 'rejected'].includes(operation.phase)
    || typeof operation.uncertainEver !== 'boolean' || !operation.payload?.requestId
    || !operation.payload.warehouseId || !Array.isArray(operation.payload.lines) || !operation.payload.lines.length) {
    throw new Error('Stored receipt requires review.');
  }
  operation.payload.lines.forEach(line => { decimal4(line.quantity); decimal4(line.unitCost); });
  return operation;
}
export async function receiptLock<T>(key: string, action: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks?.request) throw new Error('Secure receipt coordination is unavailable.');
  return navigator.locks.request(key, action);
}
export function sameReceipt(receipt: GoodsReceipt, operation: PendingReceipt): boolean {
  const expected = operation.payload;
  return receipt.status === 'COMPLETED' && receipt.companyId === operation.companyId
    && receipt.purchaseOrderId === operation.purchaseOrderId && receipt.requestId === expected.requestId
    && receipt.warehouseId === expected.warehouseId && (receipt.notes || null) === expected.notes
    && receipt.lines.length === expected.lines.length && expected.lines.every(line => receipt.lines.some(row =>
      row.purchaseOrderLineId === line.purchaseOrderLineId && row.productId === line.productId
      && decimal4(row.receivedQuantity) === decimal4(line.quantity) && decimal4(row.unitCost) === decimal4(line.unitCost)));
}
export function validateReceiptSummary(data: PurchaseOrderReceipts, orderId: string, companyId: string, currency: string) {
  if (!data || data.purchaseOrderId !== orderId || data.currency !== currency
    || !['DRAFT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED'].includes(data.status)
    || !Array.isArray(data.lines) || !Array.isArray(data.receipts)
    || data.receipts.some(row => row.companyId !== companyId || row.purchaseOrderId !== orderId || !Array.isArray(row.lines))) {
    throw new Error('Goods receipt tenant response is invalid.');
  }
  const ids = new Set<string>();
  for (const line of data.lines) {
    if (!line.purchaseOrderLineId || !line.productId || !line.product || typeof line.product.name !== 'string'
      || typeof line.product.sku !== 'string' || ids.has(line.purchaseOrderLineId)) throw new Error('Invalid receipt line.');
    ids.add(line.purchaseOrderLineId);
    if (decimal4(line.orderedQuantity) !== decimal4(line.receivedQuantity) + decimal4(line.remainingQuantity)) throw new Error('Inconsistent remaining quantity.');
    if (line.unitCost !== null) decimal4(line.unitCost);
  }
}
