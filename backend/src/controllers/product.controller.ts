import { Request, Response, NextFunction } from 'express';
import { ResponseFormatter } from '../utils/api-response';
import { ProductService } from '../services/product.service';
import { createProductSchema, updateProductSchema } from '../validators/master-data.validator';

export class ProductController {
  static async createProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createProductSchema.parse(req.body);
      const product = await ProductService.createProduct({
        companyId: req.company!.id,
        companyCurrency: req.company!.currency,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, product, 'Product added to catalog successfully.', 201);
    } catch (err) {
      next(err);
    }
  }

  static async listProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { q, categoryId, status, page, limit } = req.query;
      const result = await ProductService.listProducts({
        companyId: req.company!.id,
        q: typeof q === 'string' ? q : undefined,
        categoryId: typeof categoryId === 'string' ? categoryId : undefined,
        status: typeof status === 'string' ? status : undefined,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 50,
      });

      ResponseFormatter.success(res, result.items, 'Products retrieved successfully.', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  static async getProductById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const product = await ProductService.getProductById(req.company!.id, id);
      ResponseFormatter.success(res, product);
    } catch (err) {
      next(err);
    }
  }

  static async updateProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateProductSchema.parse(req.body);
      const updated = await ProductService.updateProduct({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, updated, 'Product details updated successfully.');
    } catch (err) {
      next(err);
    }
  }

  static async deactivateProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const deactivated = await ProductService.deactivateProduct({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, deactivated, 'Product deactivated successfully.');
    } catch (err) {
      next(err);
    }
  }
}

