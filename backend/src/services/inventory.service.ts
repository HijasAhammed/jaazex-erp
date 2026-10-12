import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';

export interface OpeningStockInput {
  productId: string;
  warehouseId: string;
  locationId?: string | null;
  quantity: number;
  unitCost: number;
}

export interface StockReceiptInput {
  productId: string;
  warehouseId: string;
  locationId?: string | null;
  quantity: number;
  unitCost: number;
  referenceType?: string | null;
  referenceId?: string | null;
  reason?: string | null;
}

export interface StockIssueInput {
  productId: string;
  warehouseId: string;
  locationId?: string | null;
  quantity: number;
  reason?: string | null;
}

export interface StockAdjustmentInput {
  productId: string;
  warehouseId: string;
  locationId?: string | null;
  adjustmentType: 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT';
  quantity: number;
  unitCost?: number;
  reason: string;
}

export interface StockTransferInput {
  productId: string;
  sourceWarehouseId: string;
  sourceLocationId?: string | null;
  destinationWarehouseId: string;
  destinationLocationId?: string | null;
  quantity: number;
  reason?: string | null;
}

export interface InventorySummaryFilter {
  search?: string;
  warehouseId?: string;
  categoryId?: string;
  lowStockOnly?: boolean;
  outOfStockOnly?: boolean;
  isActive?: boolean;
  page?: number;
  limit?: number;
}

export class InventoryService {
  /**
   * Validates product and warehouse belong to tenant
   */
  private static async validateTenantEntities(
    companyId: string,
    productId: string,
    warehouseId: string,
    locationId?: string | null
  ) {
    const product = await prisma.product.findFirst({
      where: { id: productId, companyId },
    });

    if (!product) {
      throw AppError.notFound('Product not found or does not belong to tenant', 'PRODUCT_NOT_FOUND');
    }

    const warehouse = await prisma.warehouse.findFirst({
      where: { id: warehouseId, companyId },
    });

    if (!warehouse) {
      throw AppError.notFound('Warehouse not found or does not belong to tenant', 'WAREHOUSE_NOT_FOUND');
    }

    if (locationId) {
      const location = await prisma.warehouseLocation.findFirst({
        where: { id: locationId, warehouseId },
      });
      if (!location) {
        throw AppError.notFound('Warehouse location not found', 'LOCATION_NOT_FOUND');
      }
    }

    return { product, warehouse };
  }

  /**
   * Helper to find stock balance by company, product, warehouse, location
   */
  private static async findStock(
    tx: any,
    companyId: string,
    productId: string,
    warehouseId: string,
    locationId?: string | null
  ) {
    return tx.inventoryStock.findFirst({
      where: {
        companyId,
        productId,
        warehouseId,
        locationId: locationId || null,
      },
    });
  }

  /**
   * Create Opening Stock
   */
  static async createOpeningStock(companyId: string, userId: string, input: OpeningStockInput) {
    await this.validateTenantEntities(companyId, input.productId, input.warehouseId, input.locationId);

    // Prevent duplicate opening stock if stock balance or movements exist
    const existingMovement = await prisma.stockMovement.findFirst({
      where: {
        companyId,
        productId: input.productId,
        warehouseId: input.warehouseId,
        locationId: input.locationId || null,
      },
    });

    if (existingMovement) {
      throw AppError.badRequest(
        'Opening stock or inventory movement already recorded for this product/warehouse/location',
        'OPENING_STOCK_ALREADY_SET'
      );
    }

    return prisma.$transaction(async (tx) => {
      const existingStock = await this.findStock(tx, companyId, input.productId, input.warehouseId, input.locationId);

      let stock;
      if (existingStock) {
        stock = await tx.inventoryStock.update({
          where: { id: existingStock.id },
          data: {
            quantity: input.quantity,
            averageCost: input.unitCost,
            lastMovementAt: new Date(),
          },
        });
      } else {
        stock = await tx.inventoryStock.create({
          data: {
            companyId,
            productId: input.productId,
            warehouseId: input.warehouseId,
            locationId: input.locationId || null,
            quantity: input.quantity,
            reservedQuantity: 0,
            averageCost: input.unitCost,
            lastMovementAt: new Date(),
          },
        });
      }

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          productId: input.productId,
          warehouseId: input.warehouseId,
          locationId: input.locationId || null,
          movementType: 'OPENING',
          quantity: input.quantity,
          unitCost: input.unitCost,
          balanceBefore: 0,
          balanceAfter: input.quantity,
          performedByUserId: userId,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.OPENING_STOCK_CREATED,
        details: { productId: input.productId, warehouseId: input.warehouseId, quantity: input.quantity },
      });

      return { stock, movement };
    });
  }

  /**
   * Create Stock Receipt
   */
  static async createStockReceipt(companyId: string, userId: string, input: StockReceiptInput) {
    await this.validateTenantEntities(companyId, input.productId, input.warehouseId, input.locationId);

    return prisma.$transaction(async (tx) => {
      const existingStock = await this.findStock(tx, companyId, input.productId, input.warehouseId, input.locationId);

      const oldQty = Number(existingStock?.quantity || 0);
      const oldAvgCost = Number(existingStock?.averageCost || 0);
      const newQty = oldQty + input.quantity;

      // Moving average cost
      const newAvgCost = newQty > 0 ? (oldQty * oldAvgCost + input.quantity * input.unitCost) / newQty : 0;

      let stock;
      if (existingStock) {
        stock = await tx.inventoryStock.update({
          where: { id: existingStock.id },
          data: {
            quantity: newQty,
            averageCost: newAvgCost,
            lastMovementAt: new Date(),
          },
        });
      } else {
        stock = await tx.inventoryStock.create({
          data: {
            companyId,
            productId: input.productId,
            warehouseId: input.warehouseId,
            locationId: input.locationId || null,
            quantity: newQty,
            reservedQuantity: 0,
            averageCost: newAvgCost,
            lastMovementAt: new Date(),
          },
        });
      }

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          productId: input.productId,
          warehouseId: input.warehouseId,
          locationId: input.locationId || null,
          movementType: 'RECEIPT',
          quantity: input.quantity,
          unitCost: input.unitCost,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          reason: input.reason,
          balanceBefore: oldQty,
          balanceAfter: newQty,
          performedByUserId: userId,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.STOCK_RECEIPT_CREATED,
        details: { productId: input.productId, warehouseId: input.warehouseId, quantity: input.quantity },
      });

      return { stock, movement };
    });
  }

  /**
   * Create Stock Issue
   */
  static async createStockIssue(companyId: string, userId: string, input: StockIssueInput) {
    await this.validateTenantEntities(companyId, input.productId, input.warehouseId, input.locationId);

    return prisma.$transaction(async (tx) => {
      const existingStock = await this.findStock(tx, companyId, input.productId, input.warehouseId, input.locationId);

      const oldQty = Number(existingStock?.quantity || 0);
      const avgCost = Number(existingStock?.averageCost || 0);

      if (oldQty < input.quantity) {
        throw AppError.badRequest(
          `Insufficient stock. Available: ${oldQty}, requested: ${input.quantity}`,
          'INSUFFICIENT_STOCK'
        );
      }

      const newQty = oldQty - input.quantity;

      const stock = await tx.inventoryStock.update({
        where: { id: existingStock!.id },
        data: {
          quantity: newQty,
          lastMovementAt: new Date(),
        },
      });

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          productId: input.productId,
          warehouseId: input.warehouseId,
          locationId: input.locationId || null,
          movementType: 'ISSUE',
          quantity: input.quantity,
          unitCost: avgCost,
          reason: input.reason,
          balanceBefore: oldQty,
          balanceAfter: newQty,
          performedByUserId: userId,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.STOCK_ISSUE_CREATED,
        details: { productId: input.productId, warehouseId: input.warehouseId, quantity: input.quantity },
      });

      return { stock, movement };
    });
  }

  /**
   * Create Stock Adjustment (Requires reason!)
   */
  static async createStockAdjustment(companyId: string, userId: string, input: StockAdjustmentInput) {
    if (!input.reason || input.reason.trim().length === 0) {
      throw AppError.badRequest('Reason is required for stock adjustments', 'REASON_REQUIRED');
    }

    await this.validateTenantEntities(companyId, input.productId, input.warehouseId, input.locationId);

    return prisma.$transaction(async (tx) => {
      const existingStock = await this.findStock(tx, companyId, input.productId, input.warehouseId, input.locationId);

      const oldQty = Number(existingStock?.quantity || 0);
      let avgCost = Number(existingStock?.averageCost || 0);
      let newQty = oldQty;

      if (input.adjustmentType === 'ADJUSTMENT_OUT') {
        if (oldQty < input.quantity) {
          throw AppError.badRequest(
            `Insufficient stock for adjustment out. Available: ${oldQty}, requested: ${input.quantity}`,
            'INSUFFICIENT_STOCK'
          );
        }
        newQty = oldQty - input.quantity;
      } else {
        // ADJUSTMENT_IN
        newQty = oldQty + input.quantity;
        if (input.unitCost !== undefined && input.unitCost >= 0) {
          avgCost = newQty > 0 ? (oldQty * avgCost + input.quantity * input.unitCost) / newQty : input.unitCost;
        }
      }

      let stock;
      if (existingStock) {
        stock = await tx.inventoryStock.update({
          where: { id: existingStock.id },
          data: {
            quantity: newQty,
            averageCost: avgCost,
            lastMovementAt: new Date(),
          },
        });
      } else {
        if (input.adjustmentType === 'ADJUSTMENT_OUT') {
          throw AppError.badRequest('Cannot perform adjustment out on non-existent stock', 'INSUFFICIENT_STOCK');
        }
        stock = await tx.inventoryStock.create({
          data: {
            companyId,
            productId: input.productId,
            warehouseId: input.warehouseId,
            locationId: input.locationId || null,
            quantity: newQty,
            reservedQuantity: 0,
            averageCost: input.unitCost || 0,
            lastMovementAt: new Date(),
          },
        });
      }

      const movement = await tx.stockMovement.create({
        data: {
          companyId,
          productId: input.productId,
          warehouseId: input.warehouseId,
          locationId: input.locationId || null,
          movementType: input.adjustmentType,
          quantity: input.quantity,
          unitCost: input.unitCost ?? avgCost,
          reason: input.reason.trim(),
          balanceBefore: oldQty,
          balanceAfter: newQty,
          performedByUserId: userId,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.STOCK_ADJUSTMENT_CREATED,
        details: { productId: input.productId, warehouseId: input.warehouseId, adjustmentType: input.adjustmentType, quantity: input.quantity },
      });

      return { stock, movement };
    });
  }

  /**
   * Create Inter-Warehouse Stock Transfer
   */
  static async createStockTransfer(companyId: string, userId: string, input: StockTransferInput) {
    if (input.sourceWarehouseId === input.destinationWarehouseId) {
      throw AppError.badRequest('Source and destination warehouses must be different', 'SAME_WAREHOUSE_TRANSFER');
    }

    await this.validateTenantEntities(companyId, input.productId, input.sourceWarehouseId, input.sourceLocationId);
    await this.validateTenantEntities(companyId, input.productId, input.destinationWarehouseId, input.destinationLocationId);

    return prisma.$transaction(async (tx) => {
      // 1. Check source stock
      const srcStock = await this.findStock(tx, companyId, input.productId, input.sourceWarehouseId, input.sourceLocationId);
      const srcQty = Number(srcStock?.quantity || 0);
      const srcAvgCost = Number(srcStock?.averageCost || 0);

      if (srcQty < input.quantity) {
        throw AppError.badRequest(
          `Insufficient stock in source warehouse. Available: ${srcQty}, requested: ${input.quantity}`,
          'INSUFFICIENT_STOCK'
        );
      }

      // 2. Generate Transfer Code
      const transferCode = await TenantSequenceService.generateCode(companyId, 'STOCK_TRANSFER', tx);

      // 3. Update source stock balance
      const newSrcQty = srcQty - input.quantity;
      await tx.inventoryStock.update({
        where: { id: srcStock!.id },
        data: {
          quantity: newSrcQty,
          lastMovementAt: new Date(),
        },
      });

      // 4. Update destination stock balance
      const destStock = await this.findStock(tx, companyId, input.productId, input.destinationWarehouseId, input.destinationLocationId);
      const destQty = Number(destStock?.quantity || 0);
      const destAvgCost = Number(destStock?.averageCost || 0);
      const newDestQty = destQty + input.quantity;
      const newDestAvgCost = newDestQty > 0 ? (destQty * destAvgCost + input.quantity * srcAvgCost) / newDestQty : srcAvgCost;

      if (destStock) {
        await tx.inventoryStock.update({
          where: { id: destStock.id },
          data: {
            quantity: newDestQty,
            averageCost: newDestAvgCost,
            lastMovementAt: new Date(),
          },
        });
      } else {
        await tx.inventoryStock.create({
          data: {
            companyId,
            productId: input.productId,
            warehouseId: input.destinationWarehouseId,
            locationId: input.destinationLocationId || null,
            quantity: newDestQty,
            reservedQuantity: 0,
            averageCost: newDestAvgCost,
            lastMovementAt: new Date(),
          },
        });
      }

      // 5. Create Transfer Record
      const transfer = await tx.stockTransfer.create({
        data: {
          companyId,
          transferCode,
          productId: input.productId,
          sourceWarehouseId: input.sourceWarehouseId,
          sourceLocationId: input.sourceLocationId || null,
          destinationWarehouseId: input.destinationWarehouseId,
          destinationLocationId: input.destinationLocationId || null,
          quantity: input.quantity,
          status: 'COMPLETED',
          reason: input.reason,
          createdByUserId: userId,
          completedAt: new Date(),
        },
      });

      // 6. Create atomic StockMovements (TRANSFER_OUT & TRANSFER_IN)
      const movementOut = await tx.stockMovement.create({
        data: {
          companyId,
          productId: input.productId,
          warehouseId: input.sourceWarehouseId,
          locationId: input.sourceLocationId || null,
          movementType: 'TRANSFER_OUT',
          quantity: input.quantity,
          unitCost: srcAvgCost,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transfer.id,
          reason: input.reason,
          balanceBefore: srcQty,
          balanceAfter: newSrcQty,
          performedByUserId: userId,
        },
      });

      const movementIn = await tx.stockMovement.create({
        data: {
          companyId,
          productId: input.productId,
          warehouseId: input.destinationWarehouseId,
          locationId: input.destinationLocationId || null,
          movementType: 'TRANSFER_IN',
          quantity: input.quantity,
          unitCost: srcAvgCost,
          referenceType: 'STOCK_TRANSFER',
          referenceId: transfer.id,
          reason: input.reason,
          balanceBefore: destQty,
          balanceAfter: newDestQty,
          performedByUserId: userId,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.STOCK_TRANSFER_CREATED,
        details: { transferCode, productId: input.productId, sourceWarehouseId: input.sourceWarehouseId, destinationWarehouseId: input.destinationWarehouseId, quantity: input.quantity },
      });

      return { transfer, movementOut, movementIn };
    });
  }

  /**
   * Get Inventory Summary & Stock Balances
   */
  static async getInventorySummary(companyId: string, filter: InventorySummaryFilter = {}) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId };

    if (filter.warehouseId) {
      where.warehouseId = filter.warehouseId;
    }

    if (filter.categoryId) {
      where.product = { categoryId: filter.categoryId };
    }

    if (filter.isActive !== undefined) {
      where.product = { ...where.product, isActive: filter.isActive };
    }

    if (filter.search) {
      const q = filter.search.trim();
      where.OR = [
        { product: { name: { contains: q, mode: 'insensitive' } } },
        { product: { sku: { contains: q, mode: 'insensitive' } } },
        { warehouse: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [stocks, totalCount] = await Promise.all([
      prisma.inventoryStock.findMany({
        where,
        include: {
          product: {
            include: {
              category: true,
              unit: true,
            },
          },
          warehouse: true,
          location: true,
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.inventoryStock.count({ where }),
    ]);

    // Format & calculate stock statuses
    const formatted = stocks.map((s) => {
      const qty = Number(s.quantity);
      const reserved = Number(s.reservedQuantity);
      const avail = Math.max(0, qty - reserved);
      const effectiveReorder = s.reorderLevel ?? s.product.reorderLevel;
      const avgCost = Number(s.averageCost);
      const invValue = qty * avgCost;

      let stockStatus = 'HEALTHY';
      if (qty === 0) {
        stockStatus = 'OUT_OF_STOCK';
      } else if (qty <= effectiveReorder) {
        stockStatus = 'LOW_STOCK';
      }

      return {
        id: s.id,
        productId: s.productId,
        productName: s.product.name,
        sku: s.product.sku,
        categoryName: s.product.category.name,
        unitSymbol: s.product.unit.symbol,
        warehouseId: s.warehouseId,
        warehouseName: s.warehouse.name,
        warehouseCode: s.warehouse.warehouseCode,
        locationId: s.locationId,
        locationCode: s.location?.code || null,
        locationName: s.location?.name || null,
        quantity: qty,
        reservedQuantity: reserved,
        availableQuantity: avail,
        reorderLevel: effectiveReorder,
        stockStatus,
        averageCost: avgCost,
        inventoryValue: invValue,
        currency: s.product.currency,
        lastMovementAt: s.lastMovementAt,
        createdAt: s.createdAt,
      };
    });

    // Apply low stock / out of stock filters in-memory if requested
    let resultData = formatted;
    if (filter.lowStockOnly) {
      resultData = resultData.filter((i) => i.stockStatus === 'LOW_STOCK' || i.stockStatus === 'OUT_OF_STOCK');
    } else if (filter.outOfStockOnly) {
      resultData = resultData.filter((i) => i.stockStatus === 'OUT_OF_STOCK');
    }

    // Compute overall KPI metrics
    const allCompanyStocks = await prisma.inventoryStock.findMany({
      where: { companyId },
      include: { product: true },
    });

    const warehouseCount = await prisma.warehouse.count({ where: { companyId, isActive: true } });

    let totalItems = allCompanyStocks.length;
    let healthyCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalInventoryValue = 0;

    for (const s of allCompanyStocks) {
      const q = Number(s.quantity);
      const reorder = s.reorderLevel ?? s.product.reorderLevel;
      const cost = Number(s.averageCost);
      totalInventoryValue += q * cost;

      if (q === 0) {
        outOfStockCount++;
      } else if (q <= reorder) {
        lowStockCount++;
      } else {
        healthyCount++;
      }
    }

    return {
      metrics: {
        totalItems,
        healthyCount,
        lowStockCount,
        outOfStockCount,
        totalInventoryValue,
        warehouseCount,
      },
      data: resultData,
      meta: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    };
  }

  /**
   * Get Immutable Stock Ledger / Movements
   */
  static async getStockMovements(
    companyId: string,
    filter: {
      productId?: string;
      warehouseId?: string;
      movementType?: string;
      referenceId?: string;
      performedByUserId?: string;
      page?: number;
      limit?: number;
    } = {}
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId };

    if (filter.productId) where.productId = filter.productId;
    if (filter.warehouseId) where.warehouseId = filter.warehouseId;
    if (filter.movementType) where.movementType = filter.movementType;
    if (filter.referenceId) where.referenceId = filter.referenceId;
    if (filter.performedByUserId) where.performedByUserId = filter.performedByUserId;

    const [movements, totalCount] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true } },
          warehouse: { select: { id: true, name: true, warehouseCode: true } },
          location: { select: { id: true, name: true, code: true } },
          performedBy: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.stockMovement.count({ where }),
    ]);

    return {
      data: movements,
      meta: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    };
  }

  /**
   * Get Stock Transfers List
   */
  static async getStockTransfers(
    companyId: string,
    filter: {
      productId?: string;
      sourceWarehouseId?: string;
      destinationWarehouseId?: string;
      status?: string;
      page?: number;
      limit?: number;
    } = {}
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId };

    if (filter.productId) where.productId = filter.productId;
    if (filter.sourceWarehouseId) where.sourceWarehouseId = filter.sourceWarehouseId;
    if (filter.destinationWarehouseId) where.destinationWarehouseId = filter.destinationWarehouseId;
    if (filter.status) where.status = filter.status;

    const [transfers, totalCount] = await Promise.all([
      prisma.stockTransfer.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true } },
          sourceWarehouse: { select: { id: true, name: true, warehouseCode: true } },
          sourceLocation: { select: { id: true, name: true, code: true } },
          destinationWarehouse: { select: { id: true, name: true, warehouseCode: true } },
          destinationLocation: { select: { id: true, name: true, code: true } },
          createdBy: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.stockTransfer.count({ where }),
    ]);

    return {
      data: transfers,
      meta: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    };
  }

  /**
   * Get single Stock Transfer by ID
   */
  static async getStockTransferById(companyId: string, id: string) {
    const transfer = await prisma.stockTransfer.findFirst({
      where: { id, companyId },
      include: {
        product: true,
        sourceWarehouse: true,
        sourceLocation: true,
        destinationWarehouse: true,
        destinationLocation: true,
        createdBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    if (!transfer) {
      throw AppError.notFound('Stock transfer record not found', 'TRANSFER_NOT_FOUND');
    }

    return transfer;
  }
}

