import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';

export class CustomerService {
  /**
   * Creates a new customer account tied to the company context.
   */
  static async createCustomer(params: {
    companyId: string;
    companyCountry?: string;
    companyCurrency?: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, companyCountry = 'INDIA', companyCurrency = 'INR', actorUserId, ipAddress, data } = params;

    // Check duplicate email if provided
    if (data.email) {
      const existingEmail = await prisma.customer.findFirst({
        where: { companyId, email: data.email },
      });
      if (existingEmail) {
        throw AppError.conflict(`Customer with email "${data.email}" already exists in this company.`, 'DUPLICATE_CUSTOMER_EMAIL');
      }
    }

    // Determine or generate customerCode
    let customerCode = data.customerCode?.trim();
    if (!customerCode) {
      customerCode = await TenantSequenceService.generateCode(companyId, 'CUSTOMER');
    } else {
      const existingCode = await prisma.customer.findUnique({
        where: { companyId_customerCode: { companyId, customerCode } },
      });
      if (existingCode) {
        throw AppError.conflict(`Customer code "${customerCode}" is already in use.`, 'DUPLICATE_CUSTOMER_CODE');
      }
    }

    const customer = await prisma.customer.create({
      data: {
        companyId,
        customerCode,
        name: data.name,
        legalName: data.legalName || null,
        customerType: data.customerType || 'BUSINESS',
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
        creditLimit: data.creditLimit !== undefined && data.creditLimit !== null ? new Prisma.Decimal(data.creditLimit) : null,
        paymentTermsDays: data.paymentTermsDays !== undefined ? data.paymentTermsDays : 30,
        notes: data.notes || null,
        isActive: true,
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.CUSTOMER_CREATED,
      details: { customerId: customer.id, customerCode: customer.customerCode, name: customer.name },
      ipAddress,
    });

    return customer;
  }

  /**
   * Lists customers for a company with search, active status filter, and pagination.
   */
  static async listCustomers(params: {
    companyId: string;
    q?: string;
    status?: string; // 'all', 'ACTIVE', 'INACTIVE'
    page?: number;
    limit?: number;
  }) {
    const { companyId, q, status, page = 1, limit = 50 } = params;
    const skip = (Math.max(1, page) - 1) * Math.min(100, Math.max(1, limit));
    const take = Math.min(100, Math.max(1, limit));

    const where: Prisma.CustomerWhereInput = { companyId };

    if (status && status !== 'all') {
      where.isActive = status.toUpperCase() === 'ACTIVE';
    }

    if (q && q.trim()) {
      const query = q.trim();
      where.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { customerCode: { contains: query, mode: 'insensitive' } },
        { email: { contains: query, mode: 'insensitive' } },
        { phone: { contains: query, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.customer.count({ where }),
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
   * Retrieves single customer by ID within tenant context.
   */
  static async getCustomerById(companyId: string, id: string) {
    const customer = await prisma.customer.findFirst({
      where: { id, companyId },
    });

    if (!customer) {
      throw AppError.notFound('Customer account not found.', 'CUSTOMER_NOT_FOUND');
    }

    return customer;
  }

  /**
   * Updates an existing customer record within tenant context.
   */
  static async updateCustomer(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
    data: any;
  }) {
    const { companyId, id, actorUserId, ipAddress, data } = params;

    const existing = await prisma.customer.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Customer record not found.', 'CUSTOMER_NOT_FOUND');
    }

    // Check duplicate email if changed
    if (data.email && data.email !== existing.email) {
      const dup = await prisma.customer.findFirst({
        where: { companyId, email: data.email, id: { not: id } },
      });
      if (dup) {
        throw AppError.conflict(`Email "${data.email}" is already used by another customer.`, 'DUPLICATE_CUSTOMER_EMAIL');
      }
    }

    const updated = await prisma.customer.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.legalName !== undefined ? { legalName: data.legalName } : {}),
        ...(data.customerType ? { customerType: data.customerType } : {}),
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
        ...(data.creditLimit !== undefined ? { creditLimit: data.creditLimit !== null ? new Prisma.Decimal(data.creditLimit) : null } : {}),
        ...(data.paymentTermsDays !== undefined ? { paymentTermsDays: data.paymentTermsDays } : {}),
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
        ...(typeof data.isActive === 'boolean' ? { isActive: data.isActive } : {}),
      },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.CUSTOMER_UPDATED,
      details: { customerId: updated.id, customerCode: updated.customerCode, name: updated.name },
      ipAddress,
    });

    return updated;
  }

  /**
   * Deactivates a customer (soft delete / isActive = false).
   */
  static async deactivateCustomer(params: {
    companyId: string;
    id: string;
    actorUserId?: string;
    ipAddress?: string;
  }) {
    const { companyId, id, actorUserId, ipAddress } = params;

    const existing = await prisma.customer.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      throw AppError.notFound('Customer record not found.', 'CUSTOMER_NOT_FOUND');
    }

    const deactivated = await prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });

    await AuditService.log({
      companyId,
      userId: actorUserId,
      event: AuditEvents.CUSTOMER_DEACTIVATED,
      details: { customerId: deactivated.id, customerCode: deactivated.customerCode, name: deactivated.name },
      ipAddress,
    });

    return deactivated;
  }
}

