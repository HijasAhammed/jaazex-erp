import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';

export interface CreateWarehouseInput {
  name: string;
  description?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string;
  isPrimary?: boolean;
}

export interface UpdateWarehouseInput {
  name?: string;
  description?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string;
  isPrimary?: boolean;
  isActive?: boolean;
}

export interface LocationInput {
  code: string;
  name: string;
  description?: string | null;
}

export class WarehouseService {
  /**
   * Create a new warehouse for a company
   */
  static async createWarehouse(
    companyId: string,
    userId: string,
    input: CreateWarehouseInput
  ) {
    return prisma.$transaction(async (tx) => {
      const warehouseCode = await TenantSequenceService.generateCode(companyId, 'WAREHOUSE', tx);

      // If set as primary, unset existing primary warehouse for this company
      if (input.isPrimary) {
        await tx.warehouse.updateMany({
          where: { companyId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      // Check if this is the first warehouse for the company; if so, make it primary automatically
      const existingCount = await tx.warehouse.count({ where: { companyId } });
      const isPrimary = existingCount === 0 ? true : input.isPrimary ?? false;

      const warehouse = await tx.warehouse.create({
        data: {
          companyId,
          warehouseCode,
          name: input.name,
          description: input.description,
          address: input.address,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          country: input.country || 'INDIA',
          isPrimary,
          isActive: true,
        },
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.WAREHOUSE_CREATED,
        details: { warehouseId: warehouse.id, warehouseCode: warehouse.warehouseCode, name: warehouse.name },
      });

      return warehouse;
    });
  }

  /**
   * Get all warehouses for a company
   */
  static async getWarehouses(
    companyId: string,
    filters?: { search?: string; isActive?: boolean }
  ) {
    const where: any = { companyId };

    if (filters?.isActive !== undefined) {
      where.isActive = filters.isActive;
    }

    if (filters?.search) {
      const query = filters.search.trim();
      where.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { warehouseCode: { contains: query, mode: 'insensitive' } },
        { city: { contains: query, mode: 'insensitive' } },
      ];
    }

    const warehouses = await prisma.warehouse.findMany({
      where,
      include: {
        _count: {
          select: {
            locations: true,
            stocks: true,
          },
        },
      },
      orderBy: [{ isPrimary: 'desc' }, { warehouseCode: 'asc' }],
    });

    return warehouses;
  }

  /**
   * Get warehouse by ID
   */
  static async getWarehouseById(companyId: string, warehouseId: string) {
    const warehouse = await prisma.warehouse.findFirst({
      where: { id: warehouseId, companyId },
      include: {
        locations: {
          orderBy: { code: 'asc' },
        },
        _count: {
          select: { stocks: true },
        },
      },
    });

    if (!warehouse) {
      throw AppError.notFound('Warehouse not found', 'WAREHOUSE_NOT_FOUND');
    }

    return warehouse;
  }

  /**
   * Update warehouse details
   */
  static async updateWarehouse(
    companyId: string,
    userId: string,
    warehouseId: string,
    input: UpdateWarehouseInput
  ) {
    await this.getWarehouseById(companyId, warehouseId);

    return prisma.$transaction(async (tx) => {
      if (input.isPrimary) {
        await tx.warehouse.updateMany({
          where: { companyId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      const updated = await tx.warehouse.update({
        where: { id: warehouseId },
        data: input,
      });

      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.WAREHOUSE_UPDATED,
        details: { warehouseId, changes: input },
      });

      return updated;
    });
  }

  /**
   * Deactivate warehouse safely (reject if stock exists)
   */
  static async deactivateWarehouse(companyId: string, userId: string, warehouseId: string) {
    await this.getWarehouseById(companyId, warehouseId);

    // Check non-zero stock
    const activeStock = await prisma.inventoryStock.findFirst({
      where: {
        warehouseId,
        companyId,
        quantity: { gt: 0 },
      },
    });

    if (activeStock) {
      throw AppError.badRequest(
        'Cannot deactivate warehouse containing non-zero product stock. Transfer or adjust stock first.',
        'WAREHOUSE_HAS_STOCK'
      );
    }

    const updated = await prisma.warehouse.update({
      where: { id: warehouseId },
      data: { isActive: false },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.WAREHOUSE_DEACTIVATED,
      details: { warehouseId },
    });

    return updated;
  }

  /**
   * Create location inside a warehouse
   */
  static async createLocation(
    companyId: string,
    userId: string,
    warehouseId: string,
    input: LocationInput
  ) {
    const warehouse = await this.getWarehouseById(companyId, warehouseId);

    const existingCode = await prisma.warehouseLocation.findUnique({
      where: {
        warehouseId_code: {
          warehouseId: warehouse.id,
          code: input.code.trim().toUpperCase(),
        },
      },
    });

    if (existingCode) {
      throw AppError.conflict(
        `Location code '${input.code}' already exists in this warehouse`,
        'LOCATION_CODE_EXISTS'
      );
    }

    const location = await prisma.warehouseLocation.create({
      data: {
        warehouseId: warehouse.id,
        code: input.code.trim().toUpperCase(),
        name: input.name,
        description: input.description,
        isActive: true,
      },
    });

    await AuditService.log({
      companyId,
      userId,
      event: AuditEvents.LOCATION_CREATED,
      details: { warehouseId, locationId: location.id, code: location.code },
    });

    return location;
  }

  /**
   * Get warehouse locations
   */
  static async getLocations(companyId: string, warehouseId: string) {
    await this.getWarehouseById(companyId, warehouseId);

    return prisma.warehouseLocation.findMany({
      where: { warehouseId },
      orderBy: { code: 'asc' },
    });
  }
}

