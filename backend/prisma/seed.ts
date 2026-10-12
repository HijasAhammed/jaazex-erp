import { SeedService } from '../src/services/seed.service';
import { prisma } from '../src/config/database';
import { logger } from '../src/config/logger';
import '../src/config/env';

// Seed reference data only. Accounts and activation codes require explicit workflows.
SeedService.seedAll()
  .then(() => logger.info('Reference data seeded successfully.'))
  .catch(() => {
    logger.error('Reference data seeding failed.');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
