import { Response } from 'express';
import { ApiResponse, ApiResponseMeta } from '../types';

export class ResponseFormatter {
  static success<T>(
    res: Response,
    data: T,
    message?: string,
    statusCode = 200,
    meta?: ApiResponseMeta
  ): Response<ApiResponse<T>> {
    const payload: ApiResponse<T> = {
      success: true,
      ...(message ? { message } : {}),
      data,
      ...(meta ? { meta } : {}),
    };
    return res.status(statusCode).json(payload);
  }

  static error(
    res: Response,
    message: string,
    statusCode = 500,
    code = 'INTERNAL_ERROR',
    details?: unknown
  ): Response<ApiResponse<never>> {
    const payload: ApiResponse<never> = {
      success: false,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    };
    return res.status(statusCode).json(payload);
  }
}

