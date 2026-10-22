import { Request, Response, NextFunction } from 'express';
import { SalesOrderService } from '../services/sales-order.service';
import { SalesInvoiceService } from '../services/sales-invoice.service';
import { CustomerPaymentService } from '../services/customer-payment.service';
import {
  createSalesOrderSchema,
  updateSalesOrderSchema,
  createSalesInvoiceSchema,
  updateSalesInvoiceSchema,
  createCustomerPaymentSchema,
} from '../validators/sales.validator';
import { ResponseFormatter } from '../utils/api-response';
import { InvoicePdfGenerator } from '../utils/invoice-pdf-generator';

// =============================================
// Sales Order Controller
// =============================================

export const createSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = createSalesOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const order = await SalesOrderService.createSalesOrder(req.company!.id, req.user!.id, parsed.data);
    ResponseFormatter.success(res, order, 'Sales order created successfully', 201);
  } catch (err) {
    next(err);
  }
};

export const listSalesOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { search, customerId, status, page, limit } = req.query;
    const result = await SalesOrderService.listSalesOrders(req.company!.id, {
      search: search as string | undefined,
      customerId: customerId as string | undefined,
      status: status as string | undefined,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    ResponseFormatter.success(res, result.data, 'Sales orders retrieved', 200, result.meta);
  } catch (err) {
    next(err);
  }
};

export const getSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await SalesOrderService.getSalesOrderById(req.company!.id, req.params.id);
    ResponseFormatter.success(res, order, 'Sales order retrieved', 200);
  } catch (err) {
    next(err);
  }
};

export const updateSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = updateSalesOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const order = await SalesOrderService.updateSalesOrder(req.company!.id, req.user!.id, req.params.id, parsed.data);
    ResponseFormatter.success(res, order, 'Sales order updated', 200);
  } catch (err) {
    next(err);
  }
};

export const confirmSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await SalesOrderService.confirmSalesOrder(req.company!.id, req.user!.id, req.params.id);
    ResponseFormatter.success(res, order, 'Sales order confirmed', 200);
  } catch (err) {
    next(err);
  }
};

export const cancelSalesOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await SalesOrderService.cancelSalesOrder(req.company!.id, req.user!.id, req.params.id);
    ResponseFormatter.success(res, order, 'Sales order cancelled', 200);
  } catch (err) {
    next(err);
  }
};

// =============================================
// Sales Invoice Controller
// =============================================

export const createSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = createSalesInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const invoice = await SalesInvoiceService.createSalesInvoice(req.company!.id, req.user!.id, parsed.data);
    ResponseFormatter.success(res, invoice, 'Invoice created successfully', 201);
  } catch (err) {
    next(err);
  }
};

export const listSalesInvoices = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { search, customerId, status, overdue, page, limit } = req.query;
    const result = await SalesInvoiceService.listSalesInvoices(req.company!.id, {
      search: search as string | undefined,
      customerId: customerId as string | undefined,
      status: status as string | undefined,
      overdue: overdue === 'true',
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    ResponseFormatter.success(res, result.data, 'Invoices retrieved', 200, result.meta);
  } catch (err) {
    next(err);
  }
};

export const getSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const invoice = await SalesInvoiceService.getSalesInvoiceById(req.company!.id, req.params.id);
    ResponseFormatter.success(res, invoice, 'Invoice details retrieved', 200);
  } catch (err) {
    next(err);
  }
};

export const updateSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = updateSalesInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const invoice = await SalesInvoiceService.updateSalesInvoice(req.company!.id, req.user!.id, req.params.id, parsed.data);
    ResponseFormatter.success(res, invoice, 'Invoice updated', 200);
  } catch (err) {
    next(err);
  }
};

export const finalizeSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const invoice = await SalesInvoiceService.finalizeInvoice(req.company!.id, req.user!.id, req.params.id);
    ResponseFormatter.success(res, invoice, 'Invoice finalized and stock deducted', 200);
  } catch (err) {
    next(err);
  }
};

export const cancelSalesInvoice = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const invoice = await SalesInvoiceService.cancelInvoice(req.company!.id, req.user!.id, req.params.id);
    ResponseFormatter.success(res, invoice, 'Invoice cancelled', 200);
  } catch (err) {
    next(err);
  }
};

export const getInvoicePdf = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const pdfData = await SalesInvoiceService.getInvoicePdfData(req.company!.id, req.params.id);

    if (req.query.format === 'pdf' || req.headers.accept?.includes('application/pdf')) {
      const pdfBuffer = InvoicePdfGenerator.generate(pdfData as any);
      const safeInvoiceNumber = (pdfData.invoice.invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeInvoiceNumber}.pdf"`);
      res.status(200).send(pdfBuffer);
      return;
    }

    ResponseFormatter.success(res, pdfData, 'Invoice PDF data retrieved', 200);
  } catch (err) {
    next(err);
  }
};

// =============================================
// Customer Payment Controller
// =============================================

export const recordPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = createCustomerPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const payment = await CustomerPaymentService.recordPayment(req.company!.id, req.user!.id, parsed.data);
    ResponseFormatter.success(res, payment, 'Payment recorded successfully', 201);
  } catch (err) {
    next(err);
  }
};

export const listPayments = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { customerId, salesInvoiceId, page, limit } = req.query;
    const result = await CustomerPaymentService.listPayments(req.company!.id, {
      customerId: customerId as string | undefined,
      salesInvoiceId: salesInvoiceId as string | undefined,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    ResponseFormatter.success(res, result.data, 'Payments retrieved', 200, result.meta);
  } catch (err) {
    next(err);
  }
};

export const getPayment = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const payment = await CustomerPaymentService.getPaymentById(req.company!.id, req.params.id);
    ResponseFormatter.success(res, payment, 'Payment details retrieved', 200);
  } catch (err) {
    next(err);
  }
};

export const getCustomerTransactions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const history = await CustomerPaymentService.getCustomerTransactionHistory(req.company!.id, req.params.customerId);
    ResponseFormatter.success(res, history, 'Customer transaction history retrieved', 200);
  } catch (err) {
    next(err);
  }
};
