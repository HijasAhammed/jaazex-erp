import { Request, Response, NextFunction } from 'express';
import { ResponseFormatter } from '../utils/api-response';
import { SupplierService } from '../services/supplier.service';
import { createSupplierSchema, updateSupplierSchema } from '../validators/master-data.validator';

export class SupplierController {
  static async createSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createSupplierSchema.parse(req.body);
      const supplier = await SupplierService.createSupplier({
        companyId: req.company!.id,
        companyCountry: req.company!.country,
        companyCurrency: req.company!.currency,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, supplier, 'Supplier account created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }

  static async listSuppliers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { q, status, page, limit } = req.query;
      const result = await SupplierService.listSuppliers({
        companyId: req.company!.id,
        q: typeof q === 'string' ? q : undefined,
        status: typeof status === 'string' ? status : undefined,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 50,
      });

      ResponseFormatter.success(res, result.items, 'Suppliers retrieved successfully.', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  static async getSupplierById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const supplier = await SupplierService.getSupplierById(req.company!.id, id);
      ResponseFormatter.success(res, supplier);
    } catch (err) {
      next(err);
    }
  }

  static async updateSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateSupplierSchema.parse(req.body);
      const updated = await SupplierService.updateSupplier({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, updated, 'Supplier details updated successfully.');
    } catch (err) {
      next(err);
    }
  }

  static async deactivateSupplier(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const deactivated = await SupplierService.deactivateSupplier({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, deactivated, 'Supplier account deactivated successfully.');
    } catch (err) {
      next(err);
    }
  }
}

