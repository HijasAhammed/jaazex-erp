import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';

export class SupplierService {
  /**
   * Creates a new supplier record within company context.
   */
  static async createSupplier(params: {
    companyId: string;
    companyCountry?: string;
    companyCurrency?: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, companyCountry = 'INDIA', companyCurrency = 'INR', actorUserId, ipAddress, data } = params;

    if (data.email) {
      const existingEmail = await prisma.supplier.findFirst({
        where: { companyId, email: data.email },
      });
      if (existingEmail) {
        throw AppError.conflict(`Supplier with email "${data.email}" already exists in this company.`, 'DUPLICATE_SUPPLIER_EMAIL');
      }
    }

    let supplierCode = data.supplierCode?.trim();
    if (!supplierCode) {
      supplierCode = await TenantSequenceService.generateCode(companyId, 'SUPPLIER');
    } else {
      const existingCode = await prisma.supplier.findUnique({
        where: { companyId_supplierCode: { companyId, supplierCode } },
      });
      if (existingCode) {
        throw AppError.conflict(`Supplier code "${supplierCode}" is already in use.`, 'DUPLICATE_SUPPLIER_CODE');
      }
    }

    const supplier = await prisma.supplier.create({
      data: {
        companyId,
        supplierCode,
        name: data.name,
        legalName: data.legalName || null,
        supplierType: data.supplierType || 'BUSINESS',
        email: data.email || null,
        phone: data.phone || null,
        alternatePhone: data.alternatePhone || null,
        website: data.website || null,
        billingAddress: data.billingAddress || null,
        shippingAddress: data.shippingAddress || null,
        city: data.city || null,
        state: data.state || null,
        postalCode: data.postalCode || null,
        country: data.country || companyCountry,
        taxRegistrationNumber: data.taxRegistrationNumber || null,
        taxRegistrationType: data.taxRegistrationType || null,
        currency: data.currency || companyCurrency,
        paymentTermsDays: data.paymentTermsDays !== undefined ? data.paymentTermsDays : 30,
        notes: data.notes || null,
        isActive: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.SUPPLIER_CREATED,
      details: { supplierId: supplier.id, supplierCode: supplier.supplierCode, name: supplier.name },
      ipAddress,
    });

    return supplier;
  }

  /**
   * Lists suppliers for a company with search, active status filter, and pagination.
   */
  static async listSuppliers(params: {
    companyId: string;
    q?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const { companyId, q, status, page = 1, limit = 50 } = params;
    const skip = (Math.max(1, page) - 1) * Math.min(100, Math.max(1, limit));
    const take = Math.min(100, Math.max(1, limit));

    const where: Prisma.SupplierWhereInput = { companyId };

    if (status && status !== 'all') {
      where.isActive = status.toUpperCase() === 'ACTIVE';
    }

    if (q && q.trim()) {
      const query = q.trim();
      where.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { supplierCode: { contains: query, mode: 'insensitive' } },
        { email: { contains: query, mode: 'insensitive' } },
        { phone: { contains: query, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.supplier.count({ where }),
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
   * Retrieves single supplier by ID within tenant context.
   */
  static async getSupplierById(companyId: string, id: string) {
    const supplier = await prisma.supplier.findFirst({
      where: { id, companyId },
    });

    if (!supplier) {
      throw AppError.notFound('Supplier record not found.', 'SUPPLIER_NOT_FOUND');
    }

    return supplier;
  }

  /**
   * Updates an existing supplier record.
   */
  static async updateSupplier(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, id, actorUserId, ipAddress, data } = params;

    const existing = await prisma.supplier.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Supplier record not found.', 'SUPPLIER_NOT_FOUND');
    }

    if (data.email && data.email !== existing.email) {
      const dup = await prisma.supplier.findFirst({
        where: { companyId, email: data.email, id: { not: id } },
      });
      if (dup) {
        throw AppError.conflict(`Email "${data.email}" is already used by another supplier.`, 'DUPLICATE_SUPPLIER_EMAIL');
      }
    }

    const updated = await prisma.supplier.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.legalName !== undefined ? { legalName: data.legalName } : {}),
        ...(data.supplierType ? { supplierType: data.supplierType } : {}),
        ...(data.email !== undefined ? { email: data.email || null } : {}),
        ...(data.phone !== undefined ? { phone: data.phone || null } : {}),
        ...(data.alternatePhone !== undefined ? { alternatePhone: data.alternatePhone || null } : {}),
        ...(data.website !== undefined ? { website: data.website || null } : {}),
        ...(data.billingAddress !== undefined ? { billingAddress: data.billingAddress || null } : {}),
        ...(data.shippingAddress !== undefined ? { shippingAddress: data.shippingAddress || null } : {}),
        ...(data.city !== undefined ? { city: data.city || null } : {}),
        ...(data.state !== undefined ? { state: data.state || null } : {}),
        ...(data.postalCode !== undefined ? { postalCode: data.postalCode || null } : {}),
        ...(data.country ? { country: data.country } : {}),
        ...(data.taxRegistrationNumber !== undefined ? { taxRegistrationNumber: data.taxRegistrationNumber || null } : {}),
        ...(data.taxRegistrationType !== undefined ? { taxRegistrationType: data.taxRegistrationType || null } : {}),
        ...(data.currency ? { currency: data.currency } : {}),
        ...(data.paymentTermsDays !== undefined ? { paymentTermsDays: data.paymentTermsDays } : {}),
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
        ...(typeof data.isActive === 'boolean' ? { isActive: data.isActive } : {}),
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.SUPPLIER_UPDATED,
      details: { supplierId: updated.id, supplierCode: updated.supplierCode, name: updated.name },
      ipAddress,
    });

    return updated;
  }

  /**
   * Deactivates a supplier (soft delete / isActive = false).
   */
  static async deactivateSupplier(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const { companyId, id, actorUserId, ipAddress } = params;

    const existing = await prisma.supplier.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Supplier record not found.', 'SUPPLIER_NOT_FOUND');
    }

    const deactivated = await prisma.supplier.update({
      where: { id },
      data: { isActive: false },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.SUPPLIER_DEACTIVATED,
      details: { supplierId: deactivated.id, supplierCode: deactivated.supplierCode, name: deactivated.name },
      ipAddress,
    });

    return deactivated;
  }
}

