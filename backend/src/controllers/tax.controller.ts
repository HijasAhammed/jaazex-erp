import { Request, Response, NextFunction } from 'express';
import { TaxService } from '../services/tax.service';
import {
  updateTaxConfigSchema,
  createTaxCategorySchema,
  calculateTaxSchema,
} from '../validators/tax.validator';
import { ResponseFormatter } from '../utils/api-response';

export const getGstReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const review = await TaxService.getGstReview(req.company!.id);
    ResponseFormatter.success(res, review, 'GST registration review advisory', 200);
  } catch (error) {
    next(error);
  }
};

export const getTaxConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const config = await TaxService.getTaxConfig(req.company!.id);
    ResponseFormatter.success(res, config, 'Tax configuration retrieved', 200);
  } catch (err) {
    next(err);
  }
};

export const updateTaxConfig = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = updateTaxConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const config = await TaxService.updateTaxConfig(req.company!.id, req.user!.id, parsed.data);
    ResponseFormatter.success(res, config, 'Tax configuration updated', 200);
  } catch (err) {
    next(err);
  }
};

export const listTaxCategories = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const categories = await TaxService.listTaxCategories(req.company!.id);
    ResponseFormatter.success(res, categories, 'Tax categories retrieved', 200);
  } catch (err) {
    next(err);
  }
};

export const createTaxCategory = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = createTaxCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const category = await TaxService.createTaxCategory(req.company!.id, req.user!.id, parsed.data);
    ResponseFormatter.success(res, category, 'Tax category created', 201);
  } catch (err) {
    next(err);
  }
};

export const calculateTax = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const parsed = calculateTaxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details: parsed.error.errors },
      });
      return;
    }
    const result = await TaxService.calculateTax(req.company!.id, parsed.data);
    ResponseFormatter.success(res, result, 'Tax calculation complete', 200);
  } catch (err) {
    next(err);
  }
};

