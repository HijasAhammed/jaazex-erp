import { Request, Response, NextFunction } from 'express';
import { WarehouseService } from '../services/warehouse.service';
import {
  createWarehouseSchema,
  updateWarehouseSchema,
  createLocationSchema,
  updateLocationSchema,
} from '../validators/inventory.validator';

export class WarehouseController {
  static async createWarehouse(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const input = createWarehouseSchema.parse(req.body);

      const warehouse = await WarehouseService.createWarehouse(companyId, userId, input);

      res.status(201).json({
        success: true,
        message: 'Warehouse created successfully',
        data: warehouse,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getWarehouses(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const search = req.query.search as string | undefined;
      const isActive = req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined;

      const warehouses = await WarehouseService.getWarehouses(companyId, { search, isActive });

      res.status(200).json({
        success: true,
        data: warehouses,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getWarehouseById(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const { id } = req.params;

      const warehouse = await WarehouseService.getWarehouseById(companyId, id);

      res.status(200).json({
        success: true,
        data: warehouse,
      });
    } catch (err) {
      next(err);
    }
  }

  static async updateWarehouse(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const { id } = req.params;
      const input = updateWarehouseSchema.parse(req.body);

      const warehouse = await WarehouseService.updateWarehouse(companyId, userId, id, input);

      res.status(200).json({
        success: true,
        message: 'Warehouse updated successfully',
        data: warehouse,
      });
    } catch (err) {
      next(err);
    }
  }

  static async deactivateWarehouse(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const { id } = req.params;

      const warehouse = await WarehouseService.deactivateWarehouse(companyId, userId, id);

      res.status(200).json({
        success: true,
        message: 'Warehouse deactivated successfully',
        data: warehouse,
      });
    } catch (err) {
      next(err);
    }
  }

  static async createLocation(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const userId = req.user!.id;
      const { warehouseId } = req.params;
      const input = createLocationSchema.parse(req.body);

      const location = await WarehouseService.createLocation(companyId, userId, warehouseId, input);

      res.status(201).json({
        success: true,
        message: 'Warehouse location created successfully',
        data: location,
      });
    } catch (err) {
      next(err);
    }
  }

  static async getLocations(req: Request, res: Response, next: NextFunction) {
    try {
      const companyId = req.company!.id;
      const { warehouseId } = req.params;

      const locations = await WarehouseService.getLocations(companyId, warehouseId);

      res.status(200).json({
        success: true,
        data: locations,
      });
    } catch (err) {
      next(err);
    }
  }
}

