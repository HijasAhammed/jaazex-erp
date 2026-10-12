import { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../config/database';

export type SupportedCountry = 'INDIA' | 'UAE';

export class CompanyIdService {
  /**
   * Generates a concurrency-safe, database-backed sequential Company ID.
   * Format:
   * - India: JZX-IND-000001
   * - UAE:   JZX-UAE-000001
   */
  static async generateCompanyId(
    country: SupportedCountry | string,
    tx?: Prisma.TransactionClient
  ): Promise<string> {
    const client = tx || prisma;
    const normalizedCountry = country.trim().toUpperCase() as SupportedCountry;
    const prefix = normalizedCountry === 'UAE' ? 'UAE' : 'IND';
    const countryKey = prefix === 'UAE' ? 'UAE' : 'INDIA';

    // Execute atomic sequence increment in PostgreSQL
    const result = await client.$queryRaw<{ lastSequence: number }[]>`
      INSERT INTO "company_sequences" ("country", "lastSequence", "updatedAt")
      VALUES (${countryKey}, 1, NOW())
      ON CONFLICT ("country")
      DO UPDATE SET "lastSequence" = "company_sequences"."lastSequence" + 1, "updatedAt" = NOW()
      RETURNING "lastSequence";
    `;

    const seqNumber = result[0]?.lastSequence ?? 1;
    const padded = String(seqNumber).padStart(6, '0');
    return `JZX-${prefix}-${padded}`;
  }
}

