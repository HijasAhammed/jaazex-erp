import { Request, Response } from 'express';
import { ResponseFormatter } from '../utils/api-response';

export function notFoundHandler(req: Request, res: Response): void {
  ResponseFormatter.error(
    res,
    `Route not found: ${req.method} ${req.originalUrl}`,
    404,
    'ROUTE_NOT_FOUND'
  );
}

