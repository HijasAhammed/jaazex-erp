import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';

export const SEEDED_ACTIVATION_RECORD_ID = '7937e79d-4a92-4e84-949c-5c74d316078a';
export const saltFingerprint = (salt: string): string => crypto.createHash('sha256').update(salt).digest('hex');
export type ActivationDb = Prisma.TransactionClient;

export class ActivationBridgeService {
  /** Explicit cutover only. Never called from startup or registration. */
  static async configure(recordIds: string[], startsAt: Date, expiresAt: Date): Promise<void> {
    const legacySalt = env.ACTIVATION_LEGACY_SALT;
    const lifetime = expiresAt.getTime() - startsAt.getTime();
    if (!legacySalt || legacySalt === env.ACTIVATION_CODE_SALT || !Number.isFinite(lifetime)
      || lifetime <= 0 || lifetime > 14 * 86400000 || !recordIds.length
      || new Set(recordIds).size !== recordIds.length || recordIds.includes(SEEDED_ACTIVATION_RECORD_ID)) {
      throw new Error('Invalid bridge configuration. No policy was created.');
    }
    await prisma.$transaction(async tx => {
      const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
      if (startsAt < now) throw new Error('Bridge start must be an explicit future UTC instant.');
      const eligible = await tx.activationCode.count({ where: {
        id: { in: recordIds }, status: 'ACTIVE', usedCount: 0, maxUses: 1,
        consumedAt: null, consumedByCompanyId: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: startsAt } }],
      } });
      if (eligible !== recordIds.length) throw new Error('Allowlist contains ineligible records.');
      await tx.activationBridgePolicy.create({ data: {
        id: 1, startsAt, expiresAt, recordIds,
        primarySaltFingerprint: saltFingerprint(env.ACTIVATION_CODE_SALT),
        legacySaltFingerprint: saltFingerprint(legacySalt),
      } });
      await tx.auditLog.create({ data: { event: 'ACTIVATION_BRIDGE_CONFIGURED', details: {
        eligibleRecords: recordIds.length, startsAt: startsAt.toISOString(), expiresAt: expiresAt.toISOString(),
      } } });
    });
  }
}
