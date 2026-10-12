import { PrismaClient } from '@prisma/client';
import { logger } from './logger';
import { env } from './env';
import { assertIsolatedTestDatabase } from './test-database';

if (env.NODE_ENV === 'test') {
  assertIsolatedTestDatabase(process.env.TEST_DATABASE_URL);
  if (env.DATABASE_URL !== process.env.TEST_DATABASE_URL) {
    throw new Error('Tests may only connect to TEST_DATABASE_URL.');
  }
}

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export interface DatabaseStatus {
  connected: boolean;
  message: string;
  latencyMs?: number;
}

/**
 * Validates database connectivity with latency measurement
 */
export async function checkDatabaseConnection(): Promise<DatabaseStatus> {
  const startTime = Date.now();
  try {
    // Run simple lightweight ping query
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - startTime;
    return {
      connected: true,
      message: 'PostgreSQL database is connected and responsive',
      latencyMs,
    };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown database error';
    logger.warn('Database health check ping failed', { error: errorMessage });
    return {
      connected: false,
      message: `Database unreachable: ${errorMessage}`,
      latencyMs: Date.now() - startTime,
    };
  }
}

/**
 * Graceful database disconnect
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
    logger.info('Database connection closed cleanly.');
  } catch (error) {
    logger.error('Error closing database connection', { error });
  }
}
