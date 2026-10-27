import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';
import { resolveProductTax } from '../utils/product-tax-policy';

export class ProductService {
  /**
   * Creates a product in company catalog.
   */
  static async createProduct(params: {
    companyId: string;
    companyCurrency?: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, companyCurrency = 'INR', actorUserId, ipAddress, data } = params;

    // Validate category exists and is active for this tenant
    const category = await prisma.productCategory.findFirst({
      where: { id: data.categoryId, companyId },
    });
    if (!category) {
      throw AppError.badRequest('Invalid product category selected.', 'INVALID_CATEGORY');
    }
    if (!category.isActive) {
      throw AppError.badRequest('Cannot create a product under an inactive category.', 'CATEGORY_INACTIVE');
    }

    // Validate unit exists and is active for this tenant
    const unit = await prisma.unitOfMeasure.findFirst({
      where: { id: data.unitId, companyId },
    });
    if (!unit) {
      throw AppError.badRequest('Invalid unit of measure selected.', 'INVALID_UNIT');
    }
    if (!unit.isActive) {
      throw AppError.badRequest('Cannot create a product with an inactive unit of measure.', 'UNIT_INACTIVE');
    }

    let sku = data.sku?.trim();
    if (!sku) {
      sku = await TenantSequenceService.generateCode(companyId, 'PRODUCT');
    } else {
      const existingSku = await prisma.product.findUnique({
        where: { companyId_sku: { companyId, sku } },
      });
      if (existingSku) {
        throw AppError.conflict(`Product SKU "${sku}" is already in use.`, 'DUPLICATE_PRODUCT_SKU');
      }
    }

    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { country: true } });
    if (!company) throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    const tax = resolveProductTax(company.country, data.taxCategory, data.defaultTaxRate);

    const purchasePrice = new Prisma.Decimal(data.purchasePrice !== undefined ? data.purchasePrice : 0);
    const sellingPrice = new Prisma.Decimal(data.sellingPrice !== undefined ? data.sellingPrice : 0);

    const product = await prisma.product.create({
      data: {
        companyId,
        sku,
        name: data.name.trim(),
        description: data.description || null,
        categoryId: category.id,
        unitId: unit.id,
        productType: data.productType || 'GOODS',
        taxCategory: tax.category,
        defaultTaxRate: new Prisma.Decimal(tax.rate),
        barcode: data.barcode || null,
        brand: data.brand || null,
        purchasePrice,
        sellingPrice,
        currency: data.currency || companyCurrency,
        reorderLevel: data.reorderLevel !== undefined ? data.reorderLevel : 0,
        isStockTracked: typeof data.isStockTracked === 'boolean' ? data.isStockTracked : true,
        isActive: true,
      },
      include: {
        category: true,
        unit: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.PRODUCT_CREATED,
      details: { productId: product.id, sku: product.sku, name: product.name },
      ipAddress,
    });

    return product;
  }

  /**
   * Lists catalog products for a company with filters, category search, active status filter, and pagination.
   */
  static async listProducts(params: {
    companyId: string;
    q?: string;
    categoryId?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const { companyId, q, categoryId, status, page = 1, limit = 50 } = params;
    const skip = (Math.max(1, page) - 1) * Math.min(100, Math.max(1, limit));
    const take = Math.min(100, Math.max(1, limit));

    const where: Prisma.ProductWhereInput = { companyId };

    if (status && status !== 'all') {
      where.isActive = status.toUpperCase() === 'ACTIVE';
    }

    if (categoryId && categoryId !== 'all') {
      where.categoryId = categoryId;
    }

    if (q && q.trim()) {
      const query = q.trim();
      where.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { sku: { contains: query, mode: 'insensitive' } },
        { barcode: { contains: query, mode: 'insensitive' } },
        { brand: { contains: query, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: {
          category: true,
          unit: true,
        },
      }),
      prisma.product.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  /**
   * Retrieves product by ID within tenant context.
   */
  static async getProductById(companyId: string, id: string) {
    const product = await prisma.product.findFirst({
      where: { id, companyId },
      include: {
        category: true,
        unit: true,
      },
    });

    if (!product) {
      throw AppError.notFound('Product not found in catalog.', 'PRODUCT_NOT_FOUND');
    }

    return product;
  }

  /**
   * Updates an existing product.
   */
  static async updateProduct(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, id, actorUserId, ipAddress, data } = params;

    const existing = await prisma.product.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Product not found in catalog.', 'PRODUCT_NOT_FOUND');
    }

    if (data.categoryId && data.categoryId !== existing.categoryId) {
      const cat = await prisma.productCategory.findFirst({
        where: { id: data.categoryId, companyId },
      });
      if (!cat || !cat.isActive) {
        throw AppError.badRequest('Invalid or inactive product category selected.', 'INVALID_CATEGORY');
      }
    }

    if (data.unitId && data.unitId !== existing.unitId) {
      const u = await prisma.unitOfMeasure.findFirst({
        where: { id: data.unitId, companyId },
      });
      if (!u || !u.isActive) {
        throw AppError.badRequest('Invalid or inactive unit of measure selected.', 'INVALID_UNIT');
      }
    }

    if (data.sku && data.sku.trim() !== existing.sku) {
      const sku = data.sku.trim();
      const dup = await prisma.product.findUnique({
        where: { companyId_sku: { companyId, sku } },
      });
      if (dup) {
        throw AppError.conflict(`Product SKU "${sku}" is already in use.`, 'DUPLICATE_PRODUCT_SKU');
      }
    }

    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { country: true } });
    if (!company) throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');
    const tax = resolveProductTax(company.country, data.taxCategory ?? existing.taxCategory, data.defaultTaxRate ?? existing.defaultTaxRate);

    const updated = await prisma.product.update({
      where: { id },
      data: {
        ...(data.sku ? { sku: data.sku.trim() } : {}),
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(data.categoryId ? { categoryId: data.categoryId } : {}),
        ...(data.unitId ? { unitId: data.unitId } : {}),
        ...(data.productType ? { productType: data.productType } : {}),
        taxCategory: tax.category,
        defaultTaxRate: new Prisma.Decimal(tax.rate),
        ...(data.barcode !== undefined ? { barcode: data.barcode || null } : {}),
        ...(data.brand !== undefined ? { brand: data.brand || null } : {}),
        ...(data.purchasePrice !== undefined ? { purchasePrice: new Prisma.Decimal(data.purchasePrice) } : {}),
        ...(data.sellingPrice !== undefined ? { sellingPrice: new Prisma.Decimal(data.sellingPrice) } : {}),
        ...(data.currency ? { currency: data.currency } : {}),
        ...(data.reorderLevel !== undefined ? { reorderLevel: data.reorderLevel } : {}),
        ...(typeof data.isStockTracked === 'boolean' ? { isStockTracked: data.isStockTracked } : {}),
        ...(typeof data.isActive === 'boolean' ? { isActive: data.isActive } : {}),
      },
      include: {
        category: true,
        unit: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.PRODUCT_UPDATED,
      details: { productId: updated.id, sku: updated.sku, name: updated.name },
      ipAddress,
    });

    return updated;
  }

  /**
   * Deactivates a product (soft delete / isActive = false).
   */
  static async deactivateProduct(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const { companyId, id, actorUserId, ipAddress } = params;

    const existing = await prisma.product.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Product not found.', 'PRODUCT_NOT_FOUND');
    }

    const deactivated = await prisma.product.update({
      where: { id },
      data: { isActive: false },
      include: {
        category: true,
        unit: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.PRODUCT_DEACTIVATED,
      details: { productId: deactivated.id, sku: deactivated.sku, name: deactivated.name },
      ipAddress,
    });

    return deactivated;
  }
}

