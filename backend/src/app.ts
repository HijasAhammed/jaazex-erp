import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { requestLogger } from './middleware/request-logger.middleware';
import { notFoundHandler } from './middleware/not-found.middleware';
import { errorHandler } from './middleware/error.middleware';
import apiRoutes from './routes';
import { renderClientIp } from './middleware/render-client-ip.middleware';

export function createApp(): Application {
  const app = express();
  // Opt in only after verifying the final proxy and absence of shorter ingress paths.
  app.set('trust proxy', env.TRUST_PROXY_POLICY === 'verified-single-hop' ? 1 : false);

  // Security HTTP headers
  app.use(helmet());

  // CORS configuration
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? '*' : env.CORS_ORIGIN.split(','),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    })
  );

  // Body parsers
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Render's Cloudflare edge overwrites CF-Connecting-IP. Never trust arbitrary X-Forwarded-For.
  app.use(renderClientIp);

  // Request logger
  app.use(requestLogger);

  // Root welcome endpoint
  app.get('/', (_req: Request, res: Response) => {
    res.json({
      name: 'Jaazex ERP API',
      status: 'operational',
      documentation: '/api/v1/health',
      timestamp: new Date().toISOString(),
    });
  });

  // Master API router
  app.use('/api', apiRoutes);

  // 404 handler
  app.use(notFoundHandler);

  // Centralized Error handler
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
