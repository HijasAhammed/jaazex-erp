import type { PurchaseOrderStatus } from './purchases';

export interface ReceiptRequest {
  requestId: string;
  warehouseId: string;
  notes: string | null;
  lines: { purchaseOrderLineId: string; productId: string; quantity: string; unitCost: string }[];
}
export interface GoodsReceipt {
  id: string; companyId: string; purchaseOrderId: string; requestId: string | null;
  grnNumber: string; warehouseId: string | null; receiptDate: string;
  status: 'DRAFT' | 'COMPLETED' | 'CANCELLED'; notes: string | null;
  warehouse?: { id: string; name: string; warehouseCode: string } | null;
  lines: { purchaseOrderLineId: string; productId: string; receivedQuantity: string;
    unitCost: string; lineTotal: string; product?: { id: string; name: string; sku: string } }[];
}
export interface PurchaseOrderReceipts {
  purchaseOrderId: string; poNumber: string; status: PurchaseOrderStatus; currency: string;
  receipts: GoodsReceipt[];
  lines: { purchaseOrderLineId: string; productId: string;
    product: { id: string; name: string; sku: string };
    orderedQuantity: string; receivedQuantity: string; remainingQuantity: string; unitCost: string | null }[];
}
