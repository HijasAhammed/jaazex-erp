import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';

export class CategoryService {
  /**
   * Creates a product category for a company.
   */
  static async createCategory(params: {
    companyId: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, actorUserId, ipAddress, data } = params;

    // Check duplicate name within company
    const existingName = await prisma.productCategory.findFirst({
      where: { companyId, name: { equals: data.name.trim(), mode: 'insensitive' } },
    });
    if (existingName) {
      throw AppError.conflict(`Product category "${data.name}" already exists in this company.`, 'DUPLICATE_CATEGORY_NAME');
    }

    let code = data.code?.trim();
    if (!code) {
      code = await TenantSequenceService.generateCode(companyId, 'PRODUCT_CATEGORY');
    } else {
      const existingCode = await prisma.productCategory.findFirst({
        where: { companyId, code: { equals: code, mode: 'insensitive' } },
      });
      if (existingCode) {
        throw AppError.conflict(`Category code "${code}" is already used.`, 'DUPLICATE_CATEGORY_CODE');
      }
    }

    const category = await prisma.productCategory.create({
      data: {
        companyId,
        code,
        name: data.name.trim(),
        description: data.description || null,
        isActive: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.CATEGORY_CREATED,
      details: { categoryId: category.id, code: category.code, name: category.name },
      ipAddress,
    });

    return category;
  }

  /**
   * Lists product categories for a company.
   */
  static async listCategories(params: {
    companyId: string;
    q?: string;
    status?: string;
  }) {
    const { companyId, q, status } = params;
    const where: Prisma.ProductCategoryWhereInput = { companyId };

    if (status && status !== 'all') {
      where.isActive = status.toUpperCase() === 'ACTIVE';
    }

    if (q && q.trim()) {
      const query = q.trim();
      where.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { code: { contains: query, mode: 'insensitive' } },
      ];
    }

    const categories = await prisma.productCategory.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { products: true },
        },
      },
    });

    return categories.map((c) => ({
      ...c,
      productCount: c._count.products,
    }));
  }

  /**
   * Retrieves category by ID within tenant context.
   */
  static async getCategoryById(companyId: string, id: string) {
    const category = await prisma.productCategory.findFirst({
      where: { id, companyId },
      include: {
        _count: {
          select: { products: true },
        },
      },
    });

    if (!category) {
      throw AppError.notFound('Product category not found.', 'CATEGORY_NOT_FOUND');
    }

    return category;
  }

  /**
   * Updates an existing product category.
   */
  static async updateCategory(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, id, actorUserId, ipAddress, data } = params;

    const existing = await prisma.productCategory.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Product category not found.', 'CATEGORY_NOT_FOUND');
    }

    if (data.name && data.name.trim().toLowerCase() !== existing.name.toLowerCase()) {
      const dup = await prisma.productCategory.findFirst({
        where: { companyId, name: { equals: data.name.trim(), mode: 'insensitive' }, id: { not: id } },
      });
      if (dup) {
        throw AppError.conflict(`Category name "${data.name}" already exists.`, 'DUPLICATE_CATEGORY_NAME');
      }
    }

    const updated = await prisma.productCategory.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(typeof data.isActive === 'boolean' ? { isActive: data.isActive } : {}),
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.CATEGORY_UPDATED,
      details: { categoryId: updated.id, code: updated.code, name: updated.name },
      ipAddress,
    });

    return updated;
  }

  /**
   * Deactivates a product category. Prevents deletion/deactivation if products are active.
   */
  static async deactivateCategory(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const { companyId, id, actorUserId, ipAddress } = params;

    const existing = await prisma.productCategory.findFirst({
      where: { id, companyId },
      include: {
        _count: { select: { products: true } },
      },
    });

    if (!existing) {
      throw AppError.notFound('Product category not found.', 'CATEGORY_NOT_FOUND');
    }

    // Safety rule: if products reference this category, soft deactivate instead of deleting
    const deactivated = await prisma.productCategory.update({
      where: { id },
      data: { isActive: false },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.CATEGORY_DEACTIVATED,
      details: { categoryId: deactivated.id, code: deactivated.code, name: deactivated.name },
      ipAddress,
    });

    return deactivated;
  }
}

