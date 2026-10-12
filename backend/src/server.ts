import { app } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { disconnectDatabase } from './config/database';

const server = app.listen(env.PORT, () => {
  logger.info(`🚀 Jaazex ERP Backend API running at http://localhost:${env.PORT}`);
  logger.info(`📡 Health Check Endpoint: http://localhost:${env.PORT}${env.API_PREFIX}/health`);
  logger.info(`🌍 Environment: ${env.NODE_ENV}`);


});

// Graceful shutdown handling
const shutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Gracefully shutting down...`);
  server.close(async () => {
    logger.info('HTTP server closed.');
    await disconnectDatabase();
    process.exit(0);
  });

  // Force close after 10s timeout
  setTimeout(() => {
    logger.error('Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
