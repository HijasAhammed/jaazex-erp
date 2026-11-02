import { Request, Response, NextFunction } from 'express';
import { PurchaseOrderService } from '../services/purchase-order.service';
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
} from '../validators/purchase-order.validator';
import { ResponseFormatter } from '../utils/api-response';

// =============================================
// Purchase Order Controller
// =============================================

export const createPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = createPurchaseOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.issues },
      });
      return;
    }
    const order = await PurchaseOrderService.createPurchaseOrder(req.company!.id, req.user!.id, parsed.data);
    ResponseFormatter.success(res, order, 'Purchase order created successfully', 201);
  } catch (err) {
    next(err);
  }
};

export const listPurchaseOrders = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { search, supplierId, status, page, limit } = req.query;
    const result = await PurchaseOrderService.listPurchaseOrders(req.company!.id, {
      search: search as string | undefined,
      supplierId: supplierId as string | undefined,
      status: status as string | undefined,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    ResponseFormatter.success(res, result.data, 'Purchase orders retrieved', 200, result.meta);
  } catch (err) {
    next(err);
  }
};

export const getPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await PurchaseOrderService.getPurchaseOrderById(req.company!.id, req.params.id);
    ResponseFormatter.success(res, order, 'Purchase order retrieved', 200);
  } catch (err) {
    next(err);
  }
};

export const updatePurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = updatePurchaseOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.issues },
      });
      return;
    }
    const order = await PurchaseOrderService.updatePurchaseOrder(req.company!.id, req.user!.id, req.params.id, parsed.data);
    ResponseFormatter.success(res, order, 'Purchase order updated', 200);
  } catch (err) {
    next(err);
  }
};

export const confirmPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await PurchaseOrderService.confirmPurchaseOrder(req.company!.id, req.user!.id, req.params.id);
    ResponseFormatter.success(res, order, 'Purchase order confirmed', 200);
  } catch (err) {
    next(err);
  }
};

export const cancelPurchaseOrder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const order = await PurchaseOrderService.cancelPurchaseOrder(req.company!.id, req.user!.id, req.params.id);
    ResponseFormatter.success(res, order, 'Purchase order cancelled', 200);
  } catch (err) {
    next(err);
  }
};

