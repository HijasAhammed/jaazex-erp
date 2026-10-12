import { Request, Response, NextFunction } from 'express';
import { InventoryService } from '../services/inventory.service';
import {
  openingStockSchema,
  stockReceiptSchema,
  stockIssueSchema,
  stockAdjustmentSchema,
  stockTransferSchema,
} from '../validators/inventory.validator';

export class InventoryController {
  static async getSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const {
        search,
        warehouseId,
        categoryId,
        lowStockOnly,
        outOfStockOnly,
        isActive,
        page,
        limit,
      } = req.query;

      const summary = await InventoryService.getInventorySummary(companyId, {
        search: search as string,
        warehouseId: warehouseId as string,
        categoryId: categoryId as string,
        lowStockOnly: lowStockOnly === 'true',
        outOfStockOnly: outOfStockOnly === 'true',
        isActive: isActive !== undefined ? isActive === 'true' : undefined,
        page: page ? parseInt(page as string, 10) : 1,
        limit: limit ? parseInt(limit as string, 10) : 20,
      });

      res.status(200).json({
        success: true,
        data: summary.data,
        metrics: summary.metrics,
        meta: summary.meta,
      });
    } catch (err) {
      next(err);
    }
  }

  static async createOpeningStock(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const input = openingStockSchema.parse(req.body);

      const result = await InventoryService.createOpeningStock(companyId, userId, input);

      res.status(201).json({
        success: true,
        message: 'Opening stock recorded successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async createReceipt(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const input = stockReceiptSchema.parse(req.body);

      const result = await InventoryService.createStockReceipt(companyId, userId, input);

      res.status(201).json({
        success: true,
        message: 'Stock receipt recorded successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async createIssue(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const input = stockIssueSchema.parse(req.body);

      const result = await InventoryService.createStockIssue(companyId, userId, input);

      res.status(201).json({
        success: true,
        message: 'Stock issue recorded successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async createAdjustment(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const input = stockAdjustmentSchema.parse(req.body);

      const result = await InventoryService.createStockAdjustment(companyId, userId, input);

      res.status(201).json({
        success: true,
        message: 'Stock adjustment recorded successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async createTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const input = stockTransferSchema.parse(req.body);

      const result = await InventoryService.createStockTransfer(companyId, userId, input);

      res.status(201).json({
        success: true,
        message: 'Stock transfer completed successfully',
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getMovements(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const { productId, warehouseId, movementType, referenceId, page, limit } = req.query;

      const result = await InventoryService.getStockMovements(companyId, {
        productId: productId as string,
        warehouseId: warehouseId as string,
        movementType: movementType as string,
        referenceId: referenceId as string,
        page: page ? parseInt(page as string, 10) : 1,
        limit: limit ? parseInt(limit as string, 10) : 20,
      });

      res.status(200).json({
        success: true,
        data: result.data,
        meta: result.meta,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getTransfers(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const { productId, sourceWarehouseId, destinationWarehouseId, status, page, limit } = req.query;

      const result = await InventoryService.getStockTransfers(companyId, {
        productId: productId as string,
        sourceWarehouseId: sourceWarehouseId as string,
        destinationWarehouseId: destinationWarehouseId as string,
        status: status as string,
        page: page ? parseInt(page as string, 10) : 1,
        limit: limit ? parseInt(limit as string, 10) : 20,
      });

      res.status(200).json({
        success: true,
        data: result.data,
        meta: result.meta,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getTransferById(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const { id } = req.params;

      const transfer = await InventoryService.getStockTransferById(companyId, id);

      res.status(200).json({
        success: true,
        data: transfer,
      });
    } catch (err) {
      next(err);
    }
  }
}

