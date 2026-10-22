import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
export function reportSnapshot<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return work(tx);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
