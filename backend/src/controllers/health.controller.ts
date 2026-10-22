import { Request, Response, NextFunction } from 'express';
import { checkDatabaseConnection } from '../config/database';
import { ResponseFormatter } from '../utils/api-response';

export class HealthController {
  static async getHealth(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dbStatus = await checkDatabaseConnection();
      const memUsage = process.memoryUsage();

      const isHealthy = dbStatus.connected;
      const statusCode = isHealthy ? 200 : 503;

      const healthData = {
        service: 'Jaazex ERP API',
        version: '1.0.0',
        status: isHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        database: {
          status: dbStatus.connected ? 'connected' : 'disconnected',
          latencyMs: dbStatus.latencyMs,
          message: dbStatus.message,
        },
        system: {
          nodeVersion: process.version,
          platform: process.platform,
          memory: {
            heapUsedMB: Math.round((memUsage.heapUsed / 1024 / 1024) * 100) / 100,
            heapTotalMB: Math.round((memUsage.heapTotal / 1024 / 1024) * 100) / 100,
            rssMB: Math.round((memUsage.rss / 1024 / 1024) * 100) / 100,
          },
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

