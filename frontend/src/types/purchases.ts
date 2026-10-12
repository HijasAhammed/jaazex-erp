export type PurchaseOrderStatus =
  | 'DRAFT'
  | 'CONFIRMED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CLOSED'
  | 'CANCELLED';

export interface PurchaseOrderProductRef {
  id: string;
  name: string;
  sku: string;
  purchasePrice?: number | string;
}

export interface PurchaseOrderSupplierRef {
  id: string;
  name: string;
  supplierCode: string;
  paymentTermsDays?: number;
}

export interface PurchaseOrderWarehouseRef {
  id: string;
  name: string;
  warehouseCode?: string;
}

export interface PurchaseOrderUserRef {
  id: string;
  fullName: string;
}

export interface PurchaseOrderLine {
  id?: string;
  purchaseOrderId?: string;
  productId: string;
  product?: PurchaseOrderProductRef;
  description?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  lineTotal?: number;
}

export interface PurchaseOrder {
  id: string;
  companyId?: string;
  poNumber: string;
  supplierId: string;
  supplier?: PurchaseOrderSupplierRef;
  warehouseId?: string | null;
  warehouse?: PurchaseOrderWarehouseRef | null;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  status: PurchaseOrderStatus;
  currency: string;
  subtotal: number | string;
  discountAmount: number | string;
  totalAmount: number | string;
  notes?: string | null;
  lines?: PurchaseOrderLine[];
  createdBy?: PurchaseOrderUserRef | null;
  _count?: {
    lines: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CreatePurchaseOrderLinePayload {
  productId: string;
  description?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
}

export interface CreatePurchaseOrderPayload {
  supplierId: string;
  warehouseId?: string | null;
  orderDate?: string;
  expectedDeliveryDate?: string | null;
  currency?: string;
  notes?: string | null;
  lines: CreatePurchaseOrderLinePayload[];
}

export interface UpdatePurchaseOrderPayload {
  supplierId?: string;
  warehouseId?: string | null;
  orderDate?: string;
  expectedDeliveryDate?: string | null;
  currency?: string;
  notes?: string | null;
  lines?: CreatePurchaseOrderLinePayload[];
}

