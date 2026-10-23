import { Request, Response, NextFunction } from 'express';
import { checkDatabaseConnection } from '../config/database';
import { ResponseFormatter } from '../utils/api-response';

export class HealthController {
  static async getHealth(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dbStatus = await checkDatabaseConnection();
      res.setHeader('Cache-Control', 'no-store');

      const isHealthy = dbStatus.connected;
      const statusCode = isHealthy ? 200 : 503;

      const healthData = {
        service: 'Jaazex ERP API',
        version: '1.0.0',
        status: isHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        database: {
          status: dbStatus.connected ? 'connected' : 'disconnected',
          message: dbStatus.connected ? 'Database available' : 'Database unavailable',
        },
      };

      ResponseFormatter.success(
        res,
        healthData,
        isHealthy ? 'Jaazex ERP API is operational' : 'Jaazex ERP API is degraded (Database unreachable)',
        statusCode
      );
    } catch (error) {
      next(error);
    }
  }
}

