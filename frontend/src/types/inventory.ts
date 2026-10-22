export interface WarehouseLocation {
  id: string;
  warehouseId: string;
  code: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Warehouse {
  id: string;
  companyId: string;
  warehouseCode: string;
  name: string;
  description?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country: string;
  isPrimary: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  locations?: WarehouseLocation[];
  _count?: {
    locations: number;
    stocks: number;
  };
}

export interface InventoryStockItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  categoryName: string;
  unitSymbol: string;
  warehouseId: string;
  warehouseName: string;
  warehouseCode: string;
  locationId?: string | null;
  locationCode?: string | null;
  locationName?: string | null;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  reorderLevel: number;
  stockStatus: 'HEALTHY' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  averageCost: number;
  inventoryValue: number;
  currency: string;
  lastMovementAt?: string | null;
  createdAt: string;
}

export interface InventoryMetrics {
  totalItems: number;
  healthyCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalInventoryValue: number;
  warehouseCount: number;
}

export interface StockMovement {
  id: string;
  companyId: string;
  productId: string;
  warehouseId: string;
  locationId?: string | null;
  movementType:
    | 'OPENING'
    | 'RECEIPT'
    | 'ISSUE'
    | 'TRANSFER_OUT'
    | 'TRANSFER_IN'
    | 'ADJUSTMENT_IN'
    | 'ADJUSTMENT_OUT'
    | 'RETURN_IN'
    | 'RETURN_OUT';
  quantity: number;
  unitCost: number;
  referenceType?: string | null;
  referenceId?: string | null;
  reason?: string | null;
  balanceBefore: number;
  balanceAfter: number;
  performedByUserId: string;
  createdAt: string;
  product?: { id: string; name: string; sku: string };
  warehouse?: { id: string; name: string; warehouseCode: string };
  location?: { id: string; name: string; code: string } | null;
  performedBy?: { id: string; fullName: string; email: string };
}

export interface StockTransfer {
  id: string;
  companyId: string;
  transferCode: string;
  productId: string;
  sourceWarehouseId: string;
  sourceLocationId?: string | null;
  destinationWarehouseId: string;
  destinationLocationId?: string | null;
  quantity: number;
  status: 'COMPLETED' | 'CANCELLED';
  reason?: string | null;
  createdByUserId: string;
  createdAt: string;
  completedAt?: string | null;
  product?: { id: string; name: string; sku: string };
  sourceWarehouse?: { id: string; name: string; warehouseCode: string };
  sourceLocation?: { id: string; name: string; code: string } | null;
  destinationWarehouse?: { id: string; name: string; warehouseCode: string };
  destinationLocation?: { id: string; name: string; code: string } | null;
  createdBy?: { id: string; fullName: string; email: string };
}

