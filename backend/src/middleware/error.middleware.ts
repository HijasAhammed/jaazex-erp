import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/app-error';
import { ResponseFormatter } from '../utils/api-response';
import { logger } from '../config/logger';

export function errorHandler(
  err: Error | AppError | ZodError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // 1. Handled Operational Errors
  if (err instanceof AppError) {
    ResponseFormatter.error(res, err.message, err.statusCode, err.code, err.details);
    return;
  }

  // 2. Zod Validation Errors
  if (err instanceof ZodError) {
    const formattedDetails = err.issues.map((e) => ({
      path: e.path.join('.'),
      message: e.message,
    }));
    ResponseFormatter.error(
      res,
      'Request validation failed',
      400,
      'VALIDATION_ERROR',
      formattedDetails
    );
    return;
  }

  // 3. Unhandled System / Syntax / Server Errors
  logger.error('Unhandled internal server error occurred', {
    error: err.message,
    stack: err.stack,
  });

  const message =
    process.env.NODE_ENV === 'production'
      ? 'An unexpected internal error occurred'
      : err.message;

  ResponseFormatter.error(
    res,
    message,
    500,
    'INTERNAL_SERVER_ERROR',
    process.env.NODE_ENV !== 'production' ? { stack: err.stack } : undefined
  );
}

