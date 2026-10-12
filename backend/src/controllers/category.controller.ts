import { Request, Response, NextFunction } from 'express';
import { ResponseFormatter } from '../utils/api-response';
import { CategoryService } from '../services/category.service';
import { createCategorySchema, updateCategorySchema } from '../validators/master-data.validator';

export class CategoryController {
  static async createCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createCategorySchema.parse(req.body);
      const category = await CategoryService.createCategory({
        companyId: req.company!.id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, category, 'Product category created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }

  static async listCategories(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { q, status } = req.query;
      const categories = await CategoryService.listCategories({
        companyId: req.company!.id,
        q: typeof q === 'string' ? q : undefined,
        status: typeof status === 'string' ? status : undefined,
      });

      ResponseFormatter.success(res, categories);
    } catch (err) {
      next(err);
    }
  }

  static async getCategoryById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const category = await CategoryService.getCategoryById(req.company!.id, id);
      ResponseFormatter.success(res, category);
    } catch (err) {
      next(err);
    }
  }

  static async updateCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateCategorySchema.parse(req.body);
      const updated = await CategoryService.updateCategory({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, updated, 'Product category updated successfully.');
    } catch (err) {
      next(err);
    }
  }

  static async deactivateCategory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const deactivated = await CategoryService.deactivateCategory({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, deactivated, 'Product category deactivated successfully.');
    } catch (err) {
      next(err);
    }
  }
}

