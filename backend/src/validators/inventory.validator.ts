import { z } from 'zod';

export const createWarehouseSchema = z.object({
  name: z.string().trim().min(1, 'Warehouse name is required').max(100),
  description: z.string().trim().max(500).optional().nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  postalCode: z.string().trim().max(20).optional().nullable(),
  country: z.string().trim().default('INDIA'),
  isPrimary: z.boolean().optional().default(false),
});

export const updateWarehouseSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  address: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  state: z.string().trim().max(100).optional().nullable(),
  postalCode: z.string().trim().max(20).optional().nullable(),
  country: z.string().trim().optional(),
  isPrimary: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const createLocationSchema = z.object({
  code: z.string().trim().min(1, 'Location code is required').max(50),
  name: z.string().trim().min(1, 'Location name is required').max(100),
  description: z.string().trim().max(500).optional().nullable(),
});

export const updateLocationSchema = z.object({
  code: z.string().trim().min(1).max(50).optional(),
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const openingStockSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  warehouseId: z.string().uuid('Invalid warehouse ID'),
  locationId: z.string().uuid('Invalid location ID').optional().nullable(),
  quantity: z.number().gte(0, 'Quantity cannot be negative'),
  unitCost: z.number().gte(0, 'Unit cost cannot be negative'),
});

export const stockReceiptSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  warehouseId: z.string().uuid('Invalid warehouse ID'),
  locationId: z.string().uuid('Invalid location ID').optional().nullable(),
  quantity: z.number().gt(0, 'Quantity must be greater than zero'),
  unitCost: z.number().gte(0, 'Unit cost cannot be negative'),
  referenceType: z.string().trim().max(50).optional().nullable(),
  referenceId: z.string().trim().max(100).optional().nullable(),
  reason: z.string().trim().max(255).optional().nullable(),
});

export const stockIssueSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  warehouseId: z.string().uuid('Invalid warehouse ID'),
  locationId: z.string().uuid('Invalid location ID').optional().nullable(),
  quantity: z.number().gt(0, 'Quantity must be greater than zero'),
  reason: z.string().trim().max(255).optional().nullable(),
});

export const stockAdjustmentSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  warehouseId: z.string().uuid('Invalid warehouse ID'),
  locationId: z.string().uuid('Invalid location ID').optional().nullable(),
  adjustmentType: z.enum(['ADJUSTMENT_IN', 'ADJUSTMENT_OUT'], {
    errorMap: () => ({ message: 'Adjustment type must be ADJUSTMENT_IN or ADJUSTMENT_OUT' }),
  }),
  quantity: z.number().gt(0, 'Quantity must be greater than zero'),
  unitCost: z.number().gte(0, 'Unit cost cannot be negative').optional(),
  reason: z.string().trim().min(1, 'Reason is required for stock adjustments').max(255),
});

export const stockTransferSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  sourceWarehouseId: z.string().uuid('Invalid source warehouse ID'),
  sourceLocationId: z.string().uuid('Invalid source location ID').optional().nullable(),
  destinationWarehouseId: z.string().uuid('Invalid destination warehouse ID'),
  destinationLocationId: z.string().uuid('Invalid destination location ID').optional().nullable(),
  quantity: z.number().gt(0, 'Quantity must be greater than zero'),
  reason: z.string().trim().max(255).optional().nullable(),
});

