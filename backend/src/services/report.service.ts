import { Prisma } from '@prisma/client';
import { reportSnapshot } from '../utils/report-snapshot';
import { MAX_EXPORT_ROWS, MAX_REPORT_SOURCE_ROWS, assertReportRows, nextReportDay } from '../utils/report-bounds';
import { AppError } from '../utils/app-error';
import { salesReportQuerySchema, purchasingReportQuerySchema, inventoryReportQuerySchema, taxSummaryReportQuerySchema } from '../validators/report.validator';
import { assertReportCompanyId } from '../utils/report-tenant';
import { prisma } from '../config/database';
import { Decimal } from '@prisma/client/runtime/library';
const InventoryDecimal = Decimal.clone({ precision: 40 });
import {
  SalesReportQuery,
  PurchasingReportQuery,
  InventoryReportQuery,
  TaxSummaryReportQuery,
} from '../validators/report.validator';

export class ReportService {
  /**
   * Sales Report: Sales Invoices with payments, customer and totals
   */
  static async getSalesReport(companyId: string, filter: SalesReportQuery) {
    assertReportCompanyId(companyId);
    const validated = salesReportQuerySchema.parse(filter);
    return reportSnapshot(tx => this.getSalesReportData(tx, companyId, validated));
  }
  private static async getSalesReportData(prisma: Prisma.TransactionClient, companyId: string, filter: SalesReportQuery) {
    assertReportCompanyId(companyId);
    const page = filter.format === 'csv' ? 1 : Math.max(1, filter.page || 1);
    const limit = filter.format === 'csv' ? MAX_EXPORT_ROWS + 1 : Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = { companyId, customer: { companyId } };
    if (filter.customerId) where.customerId = filter.customerId;
    if (filter.status && filter.status !== 'OVERDUE') where.status = filter.status;
    if (filter.search) {
      where.OR = [
        { invoiceNumber: { contains: filter.search, mode: 'insensitive' } },
        { customer: { name: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }
    if (filter.from || filter.to) {
      where.invoiceDate = {};
      if (filter.from) where.invoiceDate.gte = new Date(`${filter.from}T00:00:00.000Z`);
      if (filter.to) where.invoiceDate.lt = nextReportDay(filter.to);
    }
    if (filter.status === 'OVERDUE') {
      where.balanceAmount = { gt: 0 };
      where.dueDate = { lt: new Date() };
      where.status = { notIn: ['PAID', 'CANCELLED'] };
    }

    const [invoices, totalCount, aggregate] = await Promise.all([
      prisma.salesInvoice.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, customerCode: true } },
          _count: { select: { payments: { where: { companyId } } } },
        },
        orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.salesInvoice.count({ where }),
      prisma.salesInvoice.aggregate({
        where,
        _sum: {
          subtotal: true,
          totalTax: true,
          totalAmount: true,
          paidAmount: true,
          balanceAmount: true,
        },
      }),
    ]);
    if (filter.format === 'csv') assertReportRows(invoices, MAX_EXPORT_ROWS, totalCount);

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { currency: true },
    });

    return {
      currency: company?.currency || 'INR',
      summary: {
        totalInvoices: totalCount,
        totalNetSales: (aggregate._sum.subtotal || new Decimal(0)).toFixed(2),
        totalTax: (aggregate._sum.totalTax || new Decimal(0)).toFixed(2),
        totalGross: (aggregate._sum.totalAmount || new Decimal(0)).toFixed(2),
        totalPaid: (aggregate._sum.paidAmount || new Decimal(0)).toFixed(2),
        totalOutstanding: (aggregate._sum.balanceAmount || new Decimal(0)).toFixed(2),
      },
      data: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
        dueDate: inv.dueDate.toISOString().slice(0, 10),
        customerName: inv.customer.name,
        customerCode: inv.customer.customerCode,
        status: inv.status,
        subtotal: inv.subtotal.toFixed(2),
        totalTax: inv.totalTax.toFixed(2),
        totalAmount: inv.totalAmount.toFixed(2),
        paidAmount: inv.paidAmount.toFixed(2),
        balanceAmount: inv.balanceAmount.toFixed(2),
        paymentCount: inv._count.payments,
      })),
      meta: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
    };
  }

  /**
   * Purchasing Report: Aggregated views for POs, GRNs, Bills, or Payments
   */
  static async getPurchasingReport(companyId: string, filter: PurchasingReportQuery) {
    assertReportCompanyId(companyId);
    const validated = purchasingReportQuerySchema.parse(filter);
    return reportSnapshot(tx => this.getPurchasingReportData(tx, companyId, validated));
  }
  private static async getPurchasingReportData(prisma: Prisma.TransactionClient, companyId: string, filter: PurchasingReportQuery) {
    assertReportCompanyId(companyId);
    if (filter.type === 'supplier_payments' && filter.status) throw AppError.badRequest('Supplier payments do not have a status filter', 'UNSUPPORTED_REPORT_FILTER');
    const page = filter.format === 'csv' ? 1 : Math.max(1, filter.page || 1);
    const limit = filter.format === 'csv' ? MAX_EXPORT_ROWS + 1 : Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { currency: true },
    });
    const currency = company?.currency || 'INR';

    if (filter.type === 'purchase_orders') {
      const where: any = { companyId, supplier: { companyId }, AND: [{ OR: [{ warehouseId: null }, { warehouse: { companyId } }] }] };
      if (filter.supplierId) where.supplierId = filter.supplierId;
      if (filter.status) where.status = filter.status;
      if (filter.search) {
        where.OR = [
          { poNumber: { contains: filter.search, mode: 'insensitive' } },
          { supplier: { name: { contains: filter.search, mode: 'insensitive' } } },
        ];
      }
      if (filter.from || filter.to) {
        where.orderDate = {};
        if (filter.from) where.orderDate.gte = new Date(`${filter.from}T00:00:00.000Z`);
        if (filter.to) where.orderDate.lt = nextReportDay(filter.to);
      }

      const [orders, totalCount, aggregate] = await Promise.all([
        prisma.purchaseOrder.findMany({
          where,
          include: {
            supplier: { select: { id: true, name: true, supplierCode: true } },
            warehouse: { select: { id: true, name: true } },
            _count: { select: { lines: true, goodsReceipts: { where: { companyId } } } },
          },
          orderBy: [{ orderDate: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
        prisma.purchaseOrder.count({ where }),
        prisma.purchaseOrder.aggregate({
          where,
          _sum: { totalAmount: true },
        }),
      ]);
    if (filter.format === 'csv') assertReportRows(orders, MAX_EXPORT_ROWS, totalCount);

      return {
        type: 'purchase_orders',
        currency,
        summary: {
          totalCount,
          totalAmount: (aggregate._sum.totalAmount || new Decimal(0)).toFixed(2),
        },
        data: orders.map((po) => ({
          id: po.id,
          orderNumber: po.poNumber,
          orderDate: po.orderDate.toISOString().slice(0, 10),
          supplierName: po.supplier.name,
          supplierCode: po.supplier.supplierCode,
          warehouseName: po.warehouse?.name || 'N/A',
          status: po.status,
          totalAmount: po.totalAmount.toFixed(2),
          linesCount: po._count.lines,
          receiptsCount: po._count.goodsReceipts,
        })),
        meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
      };
    }

    if (filter.type === 'goods_receipts') {
      const where: any = { companyId, purchaseOrder: { companyId, supplier: { companyId } }, AND: [{ OR: [{ warehouseId: null }, { warehouse: { companyId } }] }] };
      if (filter.status) where.status = filter.status;
      if (filter.search) {
        where.OR = [
          { grnNumber: { contains: filter.search, mode: 'insensitive' } },
          { purchaseOrder: { poNumber: { contains: filter.search, mode: 'insensitive' } } },
        ];
      }
      if (filter.from || filter.to) {
        where.receiptDate = {};
        if (filter.from) where.receiptDate.gte = new Date(`${filter.from}T00:00:00.000Z`);
        if (filter.to) where.receiptDate.lt = nextReportDay(filter.to);
      }

      const [receipts, totalCount] = await Promise.all([
        prisma.goodsReceipt.findMany({
          where,
          include: {
            purchaseOrder: {
              select: {
                id: true,
                poNumber: true,
                supplier: { select: { id: true, name: true } },
              },
            },
            warehouse: { select: { id: true, name: true } },
            _count: { select: { lines: true } },
          },
          orderBy: [{ receiptDate: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
        prisma.goodsReceipt.count({ where }),
      ]);
    if (filter.format === 'csv') assertReportRows(receipts, MAX_EXPORT_ROWS, totalCount);

      return {
        type: 'goods_receipts',
        currency,
        summary: {
          totalCount,
        },
        data: receipts.map((grn) => ({
          id: grn.id,
          grnNumber: grn.grnNumber,
          receivedDate: grn.receiptDate.toISOString().slice(0, 10),
          poNumber: grn.purchaseOrder.poNumber,
          supplierName: grn.purchaseOrder.supplier.name,
          warehouseName: grn.warehouse?.name || 'N/A',
          status: grn.status,
          linesCount: grn._count.lines,
        })),
        meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
      };
    }

    if (filter.type === 'supplier_bills') {
      const where: any = { companyId, supplier: { companyId }, AND: [{ OR: [{ purchaseOrderId: null }, { purchaseOrder: { companyId } }] }] };
      if (filter.supplierId) where.supplierId = filter.supplierId;
      if (filter.status) where.status = filter.status;
      if (filter.search) {
        where.OR = [
          { internalRefNumber: { contains: filter.search, mode: 'insensitive' } },
          { supplierInvoiceNumber: { contains: filter.search, mode: 'insensitive' } },
          { supplier: { name: { contains: filter.search, mode: 'insensitive' } } },
        ];
      }
      if (filter.from || filter.to) {
        where.invoiceDate = {};
        if (filter.from) where.invoiceDate.gte = new Date(`${filter.from}T00:00:00.000Z`);
        if (filter.to) where.invoiceDate.lt = nextReportDay(filter.to);
      }

      const [bills, totalCount, aggregate] = await Promise.all([
        prisma.supplierInvoice.findMany({
          where,
          include: {
            supplier: { select: { id: true, name: true, supplierCode: true } },
            purchaseOrder: { select: { id: true, poNumber: true } },
          },
          orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
        }),
        prisma.supplierInvoice.count({ where }),
        prisma.supplierInvoice.aggregate({
          where,
          _sum: {
            totalAmount: true,
            paidAmount: true,
            balanceAmount: true,
          },
        }),
      ]);
    if (filter.format === 'csv') assertReportRows(bills, MAX_EXPORT_ROWS, totalCount);

      return {
        type: 'supplier_bills',
        currency,
        summary: {
          totalCount,
          totalAmount: (aggregate._sum.totalAmount || new Decimal(0)).toFixed(2),
          totalPaid: (aggregate._sum.paidAmount || new Decimal(0)).toFixed(2),
          totalOutstanding: (aggregate._sum.balanceAmount || new Decimal(0)).toFixed(2),
        },
        data: bills.map((b) => ({
          id: b.id,
          internalRefNumber: b.internalRefNumber,
          supplierInvoiceNumber: b.supplierInvoiceNumber,
          invoiceDate: b.invoiceDate.toISOString().slice(0, 10),
          dueDate: b.dueDate.toISOString().slice(0, 10),
          supplierName: b.supplier.name,
          poNumber: b.purchaseOrder?.poNumber || 'N/A',
          status: b.status,
          totalAmount: b.totalAmount.toFixed(2),
          paidAmount: b.paidAmount.toFixed(2),
          balanceAmount: b.balanceAmount.toFixed(2),
        })),
        meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
      };
    }

    // supplier_payments
    const where: any = { companyId, supplier: { companyId }, supplierInvoice: { companyId } };
    if (filter.supplierId) where.supplierId = filter.supplierId;
    if (filter.search) {
      where.OR = [
        { paymentNumber: { contains: filter.search, mode: 'insensitive' } },
        { referenceNumber: { contains: filter.search, mode: 'insensitive' } },
        { supplier: { name: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }
    if (filter.from || filter.to) {
      where.paymentDate = {};
      if (filter.from) where.paymentDate.gte = new Date(`${filter.from}T00:00:00.000Z`);
      if (filter.to) where.paymentDate.lt = nextReportDay(filter.to);
    }

    const [payments, totalCount, aggregate] = await Promise.all([
      prisma.supplierPayment.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, supplierCode: true } },
          supplierInvoice: { select: { id: true, internalRefNumber: true } },
        },
        orderBy: [{ paymentDate: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.supplierPayment.count({ where }),
      prisma.supplierPayment.aggregate({
        where,
        _sum: { amount: true },
      }),
    ]);
    if (filter.format === 'csv') assertReportRows(payments, MAX_EXPORT_ROWS, totalCount);

    return {
      type: 'supplier_payments',
      currency,
      summary: {
        totalCount,
        totalPaid: (aggregate._sum.amount || new Decimal(0)).toFixed(2),
      },
      data: payments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        paymentDate: p.paymentDate.toISOString().slice(0, 10),
        supplierName: p.supplier.name,
        billRefNumber: p.supplierInvoice.internalRefNumber,
        amount: p.amount.toFixed(2),
        paymentMethod: p.paymentMethod,
        referenceNumber: p.referenceNumber || 'N/A',
      })),
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Inventory Report: Balances across warehouses or Movement history
   */
  static async getInventoryReport(companyId: string, filter: InventoryReportQuery) {
    assertReportCompanyId(companyId);
    const validated = inventoryReportQuerySchema.parse(filter);
    return reportSnapshot(tx => this.getInventoryReportData(tx, companyId, validated));
  }
  private static async getInventoryReportData(prisma: Prisma.TransactionClient, companyId: string, filter: InventoryReportQuery) {
    assertReportCompanyId(companyId);
    const page = filter.format === 'csv' ? 1 : Math.max(1, filter.page || 1);
    const limit = filter.format === 'csv' ? MAX_EXPORT_ROWS + 1 : Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { currency: true },
    });
    const currency = company?.currency || 'INR';

    if (filter.type === 'balances') {
      if (filter.from || filter.to || filter.lowStockOnly) throw AppError.badRequest('Stock balances are current; date and low-stock filters are unsupported', 'UNSUPPORTED_REPORT_FILTER');
      const where: any = { companyId, product: { companyId, category: { companyId }, unit: { companyId } }, warehouse: { companyId }, AND: [{ OR: [{ locationId: null }, { location: { warehouse: { companyId } } }] }] };
      if (filter.warehouseId) where.warehouseId = filter.warehouseId;
      if (filter.categoryId) where.product = { ...where.product, categoryId: filter.categoryId };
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
                category: { select: { id: true, name: true } },
                unit: { select: { id: true, code: true } },
              },
            },
            warehouse: { select: { id: true, name: true, warehouseCode: true } },
            location: { select: { id: true, name: true, code: true } },
          },
          orderBy: [{ warehouse: { name: 'asc' } }, { product: { name: 'asc' } }],
          skip,
          take: limit,
        }),
        prisma.inventoryStock.count({ where }),
      ]);
    if (filter.format === 'csv') assertReportRows(stocks, MAX_EXPORT_ROWS, totalCount);

      const data = stocks.map((s) => {
        const qty = new InventoryDecimal(s.quantity);
        const cost = new InventoryDecimal(s.averageCost);
        const reorderLevel = new Decimal(s.reorderLevel ?? s.product.reorderLevel ?? 0);
        const isLow = qty.gt(0) && qty.lte(reorderLevel);
        const isOut = qty.lte(0);

        return {
          id: s.id,
          productName: s.product.name,
          sku: s.product.sku,
          categoryName: s.product.category?.name || 'Uncategorized',
          unit: s.product.unit?.code || 'Units',
          warehouseName: s.warehouse.name,
          warehouseCode: s.warehouse.warehouseCode,
          locationCode: s.location?.code || 'General',
          quantity: qty.toFixed(4),
          unitCost: cost.toFixed(4),
          totalValue: qty.mul(cost).toFixed(2),
          reorderLevel: reorderLevel.toString(),
          stockStatus: isOut ? 'OUT_OF_STOCK' : isLow ? 'LOW_STOCK' : 'HEALTHY',
        };
      });

      return {
        type: 'balances',
        currency,
        summary: {
          totalCount,
        },
        data,
        meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
      };
    }

    // movements
    if (filter.lowStockOnly) throw AppError.badRequest('Low-stock filtering is not supported for movements', 'UNSUPPORTED_REPORT_FILTER');
    const where: any = { companyId, product: { companyId }, warehouse: { companyId }, performedBy: { companyId }, AND: [{ OR: [{ locationId: null }, { location: { warehouse: { companyId } } }] }] };
    if (filter.categoryId) where.product = { ...where.product, categoryId: filter.categoryId };
    if (filter.warehouseId) where.warehouseId = filter.warehouseId;
    if (filter.search) {
      where.OR = [
        { product: { name: { contains: filter.search, mode: 'insensitive' } } },
        { product: { sku: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }
    if (filter.from || filter.to) {
      where.createdAt = {};
      if (filter.from) where.createdAt.gte = new Date(`${filter.from}T00:00:00.000Z`);
      if (filter.to) where.createdAt.lt = nextReportDay(filter.to);
    }

    const [movements, totalCount] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true } },
          warehouse: { select: { id: true, name: true, warehouseCode: true } },
          location: { select: { id: true, name: true, code: true } },
          performedBy: { select: { id: true, fullName: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.stockMovement.count({ where }),
    ]);
    if (filter.format === 'csv') assertReportRows(movements, MAX_EXPORT_ROWS, totalCount);

    return {
      type: 'movements',
      currency,
      summary: {
        totalCount,
      },
      data: movements.map((m) => ({
        id: m.id,
        date: m.createdAt.toISOString().slice(0, 10),
        productName: m.product.name,
        sku: m.product.sku,
        warehouseName: m.warehouse.name,
        locationCode: m.location?.code || 'General',
        movementType: m.movementType,
        quantity: new Decimal(m.quantity).toFixed(4),
        balanceAfter: new Decimal(m.balanceAfter).toFixed(4),
        referenceType: m.referenceType || 'N/A',
        referenceId: m.referenceId || 'N/A',
        performedByName: m.performedBy.fullName,
      })),
      meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) },
    };
  }

  /**
   * Tax Summary Report: Derived exclusively from Finalized/Paid Sales Invoices
   * Clearly disclaims statutory return filing completeness.
   */
  static async getTaxSummaryReport(companyId: string, filter: TaxSummaryReportQuery) {
    assertReportCompanyId(companyId);
    const validated = taxSummaryReportQuerySchema.parse(filter);
    return reportSnapshot(tx => this.getTaxSummaryReportData(tx, companyId, validated));
  }
  private static async getTaxSummaryReportData(prisma: Prisma.TransactionClient, companyId: string, filter: TaxSummaryReportQuery) {
    assertReportCompanyId(companyId);
    const where: any = {
      companyId,
      status: { in: filter.status ? [filter.status] : ['FINALIZED', 'PARTIALLY_PAID', 'PAID'] },
    };

    if (filter.from || filter.to) {
      where.invoiceDate = {};
      if (filter.from) where.invoiceDate.gte = new Date(`${filter.from}T00:00:00.000Z`);
      if (filter.to) where.invoiceDate.lt = nextReportDay(filter.to);
    }

    const [invoices, company] = await Promise.all([
      prisma.salesInvoice.findMany({
        where,
        take: (filter.format === 'csv' ? MAX_EXPORT_ROWS : MAX_REPORT_SOURCE_ROWS) + 1,
        select: {
          id: true,
          invoiceNumber: true,
          invoiceDate: true,
          taxRegime: true,
          taxTreatment: true,
          subtotal: true,
          taxableAmount: true,
          cgstTotal: true,
          sgstTotal: true,
          igstTotal: true,
          vatTotal: true,
          totalTax: true,
          totalAmount: true,
        },
        orderBy: [{ invoiceDate: 'desc' }],
      }),
      prisma.company.findUnique({
        where: { id: companyId },
        select: { currency: true, country: true, gstin: true, trn: true },
      }),
    ]);


    assertReportRows(invoices, filter.format === 'csv' ? MAX_EXPORT_ROWS : MAX_REPORT_SOURCE_ROWS);
    let totalSubtotal = new Decimal(0);
    let totalTaxable = new Decimal(0);
    let totalCgst = new Decimal(0);
    let totalSgst = new Decimal(0);
    let totalIgst = new Decimal(0);
    let totalVat = new Decimal(0);
    let totalTax = new Decimal(0);
    let totalGross = new Decimal(0);

    for (const inv of invoices) {
      totalSubtotal = totalSubtotal.add(inv.subtotal);
      totalTaxable = totalTaxable.add(inv.taxableAmount);
      totalCgst = totalCgst.add(inv.cgstTotal);
      totalSgst = totalSgst.add(inv.sgstTotal);
      totalIgst = totalIgst.add(inv.igstTotal);
      totalVat = totalVat.add(inv.vatTotal);
      totalTax = totalTax.add(inv.totalTax);
      totalGross = totalGross.add(inv.totalAmount);
    }

    const isIndia = company?.country === 'INDIA';

    return {
      currency: company?.currency || (isIndia ? 'INR' : 'AED'),
      regime: isIndia ? 'GST' : 'VAT',
      statutoryDisclaimer:
        'This summary aggregates output tax calculated on finalized and paid sales invoices. ' +
        'It is an operational management report and does NOT constitute an audited or filed statutory tax return ' +
        '(GSTR-1, GSTR-3B, or FTA VAT 201). Input tax credits (ITC) from unverified supplier bills or adjustments are not included.',
      summary: {
        invoiceCount: invoices.length,
        totalNetSales: totalSubtotal.toFixed(2),
        totalTaxableAmount: totalTaxable.toFixed(2),
        cgstTotal: totalCgst.toFixed(2),
        sgstTotal: totalSgst.toFixed(2),
        igstTotal: totalIgst.toFixed(2),
        vatTotal: totalVat.toFixed(2),
        totalTax: totalTax.toFixed(2),
        totalGross: totalGross.toFixed(2),
      },
      data: invoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate.toISOString().slice(0, 10),
        taxTreatment: inv.taxTreatment,
        taxableAmount: inv.taxableAmount.toFixed(2),
        cgstAmount: inv.cgstTotal.toFixed(2),
        sgstAmount: inv.sgstTotal.toFixed(2),
        igstAmount: inv.igstTotal.toFixed(2),
        vatAmount: inv.vatTotal.toFixed(2),
        totalTax: inv.totalTax.toFixed(2),
        totalAmount: inv.totalAmount.toFixed(2),
      })),
    };
  }
}
