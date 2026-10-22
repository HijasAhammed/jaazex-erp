import { prisma } from '../config/database';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import { AuditService } from './audit.service';
import { AppError } from '../utils/app-error';
import { Decimal } from '@prisma/client/runtime/library';
import type { CreateCustomerPaymentInput } from '../validators/sales.validator';

export class CustomerPaymentService {
  /**
   * Record a payment against an invoice. Full transactional atomicity.
   */
  static async recordPayment(companyId: string, userId: string, input: CreateCustomerPaymentInput) {
    const paymentAmount = new Decimal(input.amount);
    if (paymentAmount.lessThanOrEqualTo(0)) {
      throw AppError.badRequest('Payment amount must be positive', 'INVALID_AMOUNT');
    }

    // Execute within a single safe transaction protected by PostgreSQL row-level locking
    return prisma.$transaction(async (tx) => {
      // 1. Lock invoice row exclusively with FOR UPDATE to prevent race conditions & overpayments
      const invoices = await tx.$queryRaw<Array<{
        id: string;
        companyId: string;
        customerId: string;
        status: string;
        currency: string;
        totalAmount: any;
        paidAmount: any;
        balanceAmount: any;
      }>>`
        SELECT id, "companyId", "customerId", status, currency, "totalAmount", "paidAmount", "balanceAmount"
        FROM "sales_invoices"
        WHERE id = ${input.salesInvoiceId} AND "companyId" = ${companyId}
        FOR UPDATE
      `;

      const invoice = invoices[0];
      if (!invoice) {
        throw AppError.notFound('Sales invoice not found', 'INVOICE_NOT_FOUND');
      }

      if (!['FINALIZED', 'PARTIALLY_PAID'].includes(invoice.status)) {
        throw AppError.badRequest(
          'Payments can only be recorded against FINALIZED or PARTIALLY_PAID invoices',
          'INVOICE_NOT_PAYABLE'
        );
      }

      // 2. Validate customer belongs to tenant and matches invoice
      if (invoice.customerId !== input.customerId) {
        throw AppError.badRequest('Customer does not match invoice customer', 'CUSTOMER_MISMATCH');
      }

      const customer = await tx.customer.findFirst({ where: { id: input.customerId, companyId } });
      if (!customer) {
        throw AppError.notFound('Customer not found', 'CUSTOMER_NOT_FOUND');
      }

      // 3. Currency validation: verify company, invoice, and payment currency consistency
      const company = await tx.company.findUnique({ where: { id: companyId } });
      if (!company) {
        throw AppError.notFound('Company not found', 'COMPANY_NOT_FOUND');
      }

      if (invoice.currency !== company.currency) {
        throw AppError.badRequest('Invoice currency does not match company base currency', 'CURRENCY_MISMATCH');
      }

      if ((input as any).currency && (input as any).currency !== invoice.currency) {
        throw AppError.badRequest('Payment currency must match invoice currency', 'CURRENCY_MISMATCH');
      }

      const currency = invoice.currency;

      // 4. Validate payment amount against the protected current balance
      const balanceAmount = new Decimal(invoice.balanceAmount);

      if (paymentAmount.greaterThan(balanceAmount)) {
        throw AppError.badRequest(
          `Payment amount (${paymentAmount}) exceeds outstanding balance (${balanceAmount}). Overpayment is not allowed.`,
          'OVERPAYMENT_NOT_ALLOWED'
        );
      }

      // 5. Generate sequential code and insert payment record
      const paymentNumber = await TenantSequenceService.generateCode(companyId, 'CUSTOMER_PAYMENT', tx);

      const payment = await tx.customerPayment.create({
        data: {
          companyId,
          paymentNumber,
          customerId: input.customerId,
          salesInvoiceId: input.salesInvoiceId,
          paymentDate: input.paymentDate || new Date(),
          amount: paymentAmount,
          currency,
          paymentMethod: input.paymentMethod || 'BANK_TRANSFER',
          referenceNumber: input.referenceNumber || null,
          notes: input.notes || null,
          createdByUserId: userId,
        },
        include: {
          customer: { select: { id: true, name: true } },
          createdBy: { select: { id: true, fullName: true } },
        },
      });

      // 6. Recalculate paidAmount, balanceAmount and status from the protected current state
      const currentPaidAmount = new Decimal(invoice.paidAmount);
      const totalAmount = new Decimal(invoice.totalAmount);
      const newPaidAmount = currentPaidAmount.add(paymentAmount);
      const newBalanceAmount = totalAmount.sub(newPaidAmount);

      let newStatus: string;
      if (newBalanceAmount.lessThanOrEqualTo(0)) {
        newStatus = 'PAID';
      } else {
        newStatus = 'PARTIALLY_PAID';
      }

      await tx.salesInvoice.update({
        where: { id: input.salesInvoiceId },
        data: {
          paidAmount: newPaidAmount,
          balanceAmount: newBalanceAmount.lessThan(0) ? new Decimal(0) : newBalanceAmount,
          status: newStatus,
        },
      });

      await AuditService.log(
        {
          companyId,
          userId,
          event: AuditEvents.CUSTOMER_PAYMENT_RECORDED,
          details: {
            paymentNumber,
            invoiceId: input.salesInvoiceId,
            customerId: input.customerId,
            amount: paymentAmount.toString(),
            newStatus,
          },
        },
        tx
      );

      return payment;
    });
  }

  /**
   * List payments for tenant (optionally filtered by customer or invoice)
   */
  static async listPayments(
    companyId: string,
    filter: {
      customerId?: string;
      salesInvoiceId?: string;
      page?: number;
      limit?: number;
    } = {}
  ) {
    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId };
    if (filter.customerId) where.customerId = filter.customerId;
    if (filter.salesInvoiceId) where.salesInvoiceId = filter.salesInvoiceId;

    const [payments, totalCount] = await Promise.all([
      prisma.customerPayment.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          salesInvoice: { select: { id: true, invoiceNumber: true, totalAmount: true, status: true } },
          createdBy: { select: { id: true, fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.customerPayment.count({ where }),
    ]);

    return {
      data: payments,
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Get payment by ID (tenant-scoped)
   */
  static async getPaymentById(companyId: string, id: string) {
    const payment = await prisma.customerPayment.findFirst({
      where: { id, companyId },
      include: {
        customer: { select: { id: true, name: true, customerCode: true } },
        salesInvoice: { select: { id: true, invoiceNumber: true, totalAmount: true, status: true, dueDate: true } },
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    if (!payment) {
      throw AppError.notFound('Payment not found', 'PAYMENT_NOT_FOUND');
    }

    return payment;
  }

  /**
   * Get customer transaction history: invoices + payments + balance summary
   */
  static async getCustomerTransactionHistory(companyId: string, customerId: string) {
    // Validate customer belongs to tenant
    const customer = await prisma.customer.findFirst({
      where: { id: customerId, companyId },
    });
    if (!customer) {
      throw AppError.notFound('Customer not found', 'CUSTOMER_NOT_FOUND');
    }

    // Fetch all invoices and payments for this customer
    const [invoices, payments] = await Promise.all([
      prisma.salesInvoice.findMany({
        where: { customerId, companyId },
        include: {
          lines: { include: { product: { select: { id: true, name: true, sku: true } } } },
          _count: { select: { payments: true } },
        },
        orderBy: { invoiceDate: 'desc' },
      }),
      prisma.customerPayment.findMany({
        where: { customerId, companyId },
        include: {
          salesInvoice: { select: { id: true, invoiceNumber: true } },
        },
        orderBy: { paymentDate: 'desc' },
      }),
    ]);

    // Calculate balances
    const totalInvoiced = invoices
      .filter((inv) => !['DRAFT', 'CANCELLED'].includes(inv.status))
      .reduce((sum, inv) => sum.add(new Decimal(inv.totalAmount)), new Decimal(0));

    const totalPaid = payments.reduce((sum, pay) => sum.add(new Decimal(pay.amount)), new Decimal(0));

    const outstandingBalance = invoices
      .filter((inv) => !['DRAFT', 'PAID', 'CANCELLED'].includes(inv.status))
      .reduce((sum, inv) => sum.add(new Decimal(inv.balanceAmount)), new Decimal(0));

    const overdueBalance = invoices
      .filter((inv) => {
        const bal = new Decimal(inv.balanceAmount);
        return (
          !['DRAFT', 'PAID', 'CANCELLED'].includes(inv.status) &&
          bal.greaterThan(0) &&
          new Date() > new Date(inv.dueDate)
        );
      })
      .reduce((sum, inv) => sum.add(new Decimal(inv.balanceAmount)), new Decimal(0));

    return {
      customer: {
        id: customer.id,
        customerCode: customer.customerCode,
        name: customer.name,
        currency: customer.currency,
        creditLimit: customer.creditLimit,
        paymentTermsDays: customer.paymentTermsDays,
      },
      summary: {
        totalInvoiced: totalInvoiced.toString(),
        totalPaid: totalPaid.toString(),
        outstandingBalance: outstandingBalance.toString(),
        overdueBalance: overdueBalance.toString(),
        invoiceCount: invoices.length,
        paymentCount: payments.length,
      },
      invoices: invoices.map((inv) => ({
        ...inv,
        computedStatus: CustomerPaymentService.computeOverdueStatus(inv),
      })),
      payments,
    };
  }

  /**
   * Helper: compute overdue status (same logic as invoice service)
   */
  private static computeOverdueStatus(invoice: { status: string; dueDate: Date; balanceAmount: Decimal | number }) {
    const bal = new Decimal(invoice.balanceAmount);
    if (invoice.status === 'PAID') return 'PAID';
    if (invoice.status === 'CANCELLED') return 'CANCELLED';
    if (bal.greaterThan(0) && new Date() > new Date(invoice.dueDate)) return 'OVERDUE';
    return invoice.status;
  }
}

