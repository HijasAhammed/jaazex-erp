import { Request, Response, NextFunction } from 'express';
import { ExpenseService } from '../services/expense.service';
import { createExpenseSchema, updateExpenseSchema, expenseQuery, expenseId, createExpenseCategorySchema } from '../validators/expense.validator';
import { ResponseFormatter } from '../utils/api-response';

export const listExpenses = async (req: Request, res: Response, next: NextFunction) => {
  try { const result = await ExpenseService.list(req.company!.id, expenseQuery.parse(req.query)); ResponseFormatter.success(res, result.data, undefined, 200, result.meta); } catch (e) { next(e); }
};
export const getExpense = async (req: Request, res: Response, next: NextFunction) => {
  try { ResponseFormatter.success(res, await ExpenseService.detail(req.company!.id, expenseId.parse(req.params.id))); } catch (e) { next(e); }
};
export const createExpense = async (req: Request, res: Response, next: NextFunction) => {
  try { const result = await ExpenseService.create(req.company!.id, req.user!.id, createExpenseSchema.parse(req.body));
    ResponseFormatter.success(res, result, result.replayed ? 'Existing expense returned' : 'Expense recorded', result.replayed ? 200 : 201); } catch (e) { next(e); }
};
export const updateExpense = async (req: Request, res: Response, next: NextFunction) => {
  try { ResponseFormatter.success(res, await ExpenseService.update(req.company!.id, req.user!.id, expenseId.parse(req.params.id), updateExpenseSchema.parse(req.body)), 'Expense updated'); } catch (e) { next(e); }
};
export const listExpenseCategories = async (req: Request, res: Response, next: NextFunction) => {
  try { ResponseFormatter.success(res, await ExpenseService.categories(req.company!.id)); } catch (e) { next(e); }
};
export const createExpenseCategory = async (req: Request, res: Response, next: NextFunction) => {
  try { ResponseFormatter.success(res, await ExpenseService.createCategory(req.company!.id, req.user!.id, createExpenseCategorySchema.parse(req.body)), 'Expense category created', 201); } catch (e) { next(e); }
};
