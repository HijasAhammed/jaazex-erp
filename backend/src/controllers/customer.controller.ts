import { Request, Response, NextFunction } from 'express';
import { ResponseFormatter } from '../utils/api-response';
import { CustomerService } from '../services/customer.service';
import { createCustomerSchema, updateCustomerSchema } from '../validators/master-data.validator';

export class CustomerController {
  static async createCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createCustomerSchema.parse(req.body);
      const customer = await CustomerService.createCustomer({
        companyId: req.company!.id,
        companyCountry: req.company!.country,
        companyCurrency: req.company!.currency,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, customer, 'Customer account created successfully.', 201);
    } catch (err) {
      next(err);
    }
  }

  static async listCustomers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { q, status, page, limit } = req.query;
      const result = await CustomerService.listCustomers({
        companyId: req.company!.id,
        q: typeof q === 'string' ? q : undefined,
        status: typeof status === 'string' ? status : undefined,
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 50,
      });

      ResponseFormatter.success(res, result.items, 'Customers retrieved successfully.', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  static async getCustomerById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const customer = await CustomerService.getCustomerById(req.company!.id, id);
      ResponseFormatter.success(res, customer);
    } catch (err) {
      next(err);
    }
  }

  static async updateCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const validated = updateCustomerSchema.parse(req.body);
      const updated = await CustomerService.updateCustomer({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
        data: validated,
      });

      ResponseFormatter.success(res, updated, 'Customer details updated successfully.');
    } catch (err) {
      next(err);
    }
  }

  static async deactivateCustomer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const deactivated = await CustomerService.deactivateCustomer({
        companyId: req.company!.id,
        id,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, deactivated, 'Customer account deactivated successfully.');
    } catch (err) {
      next(err);
    }
  }
}

