import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';

export class UnitService {
  /**
   * Creates a unit of measure for a company.
   */
  static async createUnit(params: {
    companyId: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, actorUserId, ipAddress, data } = params;

    const code = data.code.trim().toUpperCase();

    // Check duplicate code within company
    const existingCode = await prisma.unitOfMeasure.findFirst({
      where: { companyId, code },
    });
    if (existingCode) {
      throw AppError.conflict(`Unit code "${code}" already exists in this company.`, 'DUPLICATE_UNIT_CODE');
    }

    const unit = await prisma.unitOfMeasure.create({
      data: {
        companyId,
        code,
        name: data.name.trim(),
        symbol: data.symbol.trim(),
        description: data.description || null,
        isActive: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.UNIT_CREATED,
      details: { unitId: unit.id, code: unit.code, name: unit.name },
      ipAddress,
    });

    return unit;
  }

  /**
   * Lists units of measure for a company.
   */
  static async listUnits(params: {
    companyId: string;
    q?: string;
    status?: string;
  }) {
    const { companyId, q, status } = params;
    const where: Prisma.UnitOfMeasureWhereInput = { companyId };

    if (status && status !== 'all') {
      where.isActive = status.toUpperCase() === 'ACTIVE';
    }

    if (q && q.trim()) {
      const query = q.trim();
      where.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { code: { contains: query, mode: 'insensitive' } },
        { symbol: { contains: query, mode: 'insensitive' } },
      ];
    }

    const units = await prisma.unitOfMeasure.findMany({
      where,
      orderBy: { code: 'asc' },
      include: {
        _count: {
          select: { products: true },
        },
      },
    });

    return units.map((u) => ({
      ...u,
      productCount: u._count.products,
    }));
  }

  /**
   * Retrieves unit of measure by ID within tenant context.
   */
  static async getUnitById(companyId: string, id: string) {
    const unit = await prisma.unitOfMeasure.findFirst({
      where: { id, companyId },
      include: {
        _count: {
          select: { products: true },
        },
      },
    });

    if (!unit) {
      throw AppError.notFound('Unit of measure not found.', 'UNIT_NOT_FOUND');
    }

    return unit;
  }

  /**
   * Updates an existing unit of measure.
   */
  static async updateUnit(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, id, actorUserId, ipAddress, data } = params;

    const existing = await prisma.unitOfMeasure.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Unit of measure not found.', 'UNIT_NOT_FOUND');
    }

    if (data.code && data.code.trim().toUpperCase() !== existing.code) {
      const code = data.code.trim().toUpperCase();
      const dup = await prisma.unitOfMeasure.findFirst({
        where: { companyId, code, id: { not: id } },
      });
      if (dup) {
        throw AppError.conflict(`Unit code "${code}" already exists.`, 'DUPLICATE_UNIT_CODE');
      }
    }

    const updated = await prisma.unitOfMeasure.update({
      where: { id },
      data: {
        ...(data.code ? { code: data.code.trim().toUpperCase() } : {}),
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.symbol ? { symbol: data.symbol.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(typeof data.isActive === 'boolean' ? { isActive: data.isActive } : {}),
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.UNIT_UPDATED,
      details: { unitId: updated.id, code: updated.code, name: updated.name },
      ipAddress,
    });

    return updated;
  }

  /**
   * Deactivates a unit of measure.
   */
  static async deactivateUnit(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const { companyId, id, actorUserId, ipAddress } = params;

    const existing = await prisma.unitOfMeasure.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Unit of measure not found.', 'UNIT_NOT_FOUND');
    }

    const deactivated = await prisma.unitOfMeasure.update({
      where: { id },
      data: { isActive: false },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.UNIT_DEACTIVATED,
      details: { unitId: deactivated.id, code: deactivated.code, name: deactivated.name },
      ipAddress,
    });

    return deactivated;
  }
}

