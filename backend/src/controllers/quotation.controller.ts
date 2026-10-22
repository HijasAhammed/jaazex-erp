import { Request, Response, NextFunction } from 'express';
import { QuotationService } from '../services/quotation.service';
import {
  createQuotationSchema,
  updateQuotationSchema,
  convertQuotationSchema,
} from '../validators/sales.validator';
import { ResponseFormatter } from '../utils/api-response';

export class QuotationController {
  static async createQuotation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = createQuotationSchema.parse(req.body);
      const quotation = await QuotationService.createQuotation(req.company!.id, req.user!.id, parsed);
      ResponseFormatter.success(res, quotation, 'Quotation created successfully', 201);
    } catch (err) {
      next(err);
    }
  }

  static async listQuotations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { search, customerId, status, page, limit } = req.query;
      const result = await QuotationService.listQuotations(req.company!.id, {
        search: search as string | undefined,
        customerId: customerId as string | undefined,
        status: status as string | undefined,
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
      });
      ResponseFormatter.success(res, result.data, 'Quotations retrieved', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  static async getQuotation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const quotation = await QuotationService.getQuotationById(req.company!.id, req.params.id);
      ResponseFormatter.success(res, quotation, 'Quotation retrieved', 200);
    } catch (err) {
      next(err);
    }
  }

  static async updateQuotation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = updateQuotationSchema.parse(req.body);
      const quotation = await QuotationService.updateQuotation(req.company!.id, req.user!.id, req.params.id, parsed);
      ResponseFormatter.success(res, quotation, 'Quotation updated successfully', 200);
    } catch (err) {
      next(err);
    }
  }

  static async convertToSalesOrder(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = convertQuotationSchema.parse(req.body || {});
      const result = await QuotationService.convertToSalesOrder(req.company!.id, req.user!.id, req.params.id, parsed);
      ResponseFormatter.success(res, result.salesOrder, result.replayed ? 'Quotation already converted' : 'Quotation converted to sales order', result.replayed ? 200 : 201);
    } catch (err) {
      next(err);
    }
  }
}

