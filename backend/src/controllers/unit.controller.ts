import { Request, Response, NextFunction } from 'express';
import { ResponseFormatter } from '../utils/api-response';
import { UnitService } from '../services/unit.service';
import { createUnitSchema, updateUnitSchema } from '../validators/master-data.validator';

export class UnitController {
  static async createUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createUnitSchema.parse(req.body);
      const unit = await UnitService.createUnit({
        companyId: req.company!.id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, unit, 'Unit of measure created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }

  static async listUnits(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { q, status } = req.query;
      const units = await UnitService.listUnits({
        companyId: req.company!.id,
        q: typeof q === 'string' ? q : undefined,
        status: typeof status === 'string' ? status : undefined,
      });

      ResponseFormatter.success(res, units);
    } catch (err) {
      next(err);
    }
  }

  static async getUnitById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const unit = await UnitService.getUnitById(req.company!.id, id);
      ResponseFormatter.success(res, unit);
    } catch (err) {
      next(err);
    }
  }

  static async updateUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateUnitSchema.parse(req.body);
      const updated = await UnitService.updateUnit({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, updated, 'Unit of measure updated successfully.');
    } catch (err) {
      next(err);
    }
  }

  static async deactivateUnit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const deactivated = await UnitService.deactivateUnit({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, deactivated, 'Unit of measure deactivated successfully.');
    } catch (err) {
      next(err);
    }
  }
}

