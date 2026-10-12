import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { AppError } from '../utils/app-error';
import { ActivationDb, saltFingerprint, SEEDED_ACTIVATION_RECORD_ID } from './activation-bridge.service';

export const ACTIVATION_UNAVAILABLE = 'Activation code is unavailable.';
export const NEW_ACTIVATION_FORMAT = /^JZX-ERP-(?:[0-9A-F]{8}-){3}[0-9A-F]{8}$/;
export const LEGACY_ACTIVATION_FORMAT = /^JZX-ERP-[A-Z0-9]{4,5}-[A-Z0-9]{4}$/;
export interface GeneratedActivationCode {
  id: string;
  code: string;
  codeHash: string;
  status: string;
  expiresAt?: Date | null;
}
export class ActivationCodeService {
  static generatePlaintextCode(): string {
    return 'JZX-ERP-' + crypto.randomBytes(16).toString('hex').toUpperCase().match(/.{8}/g)!.join('-');
  }
  static hashCode(code: string, salt = env.ACTIVATION_CODE_SALT): string {
    return crypto.createHmac('sha256', salt).update(code.trim().toUpperCase()).digest('hex');
  }
  static async createCode(options?: { expiresInDays?: number; maxUses?: number; customCode?: string }, actorId?: string): Promise<GeneratedActivationCode> {
    const maxUses = options?.maxUses ?? 1;
    const days = options?.expiresInDays;
    if (options?.customCode !== undefined || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000
      || (days !== undefined && (!Number.isFinite(days) || days <= 0 || days > 365))) {
      throw AppError.badRequest('Invalid issuance options. Codes must be generated securely.', 'INVALID_ISSUANCE_OPTIONS');
    }
    const code = this.generatePlaintextCode();
    const codeHash = this.hashCode(code);
    const expiresAt = days === undefined ? null : new Date(Date.now() + days * 86400000);
    const record = await prisma.$transaction(async tx => {
      const created = await tx.activationCode.create({ data: { codeHash, maxUses, expiresAt } });
      await tx.auditLog.create({ data: { userId: actorId, event: 'ACTIVATION_CODE_CREATED',
        details: { recordId: created.id, formatVersion: 2, maxUses, expiresAt: expiresAt?.toISOString() ?? null } } });
      return created;
    });
    return { id: record.id, code, codeHash, status: record.status, expiresAt };
  }
  private static async candidate(code: string, db: ActivationDb) {
    const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const legacy = LEGACY_ACTIVATION_FORMAT.test(normalized);
    if (!NEW_ACTIVATION_FORMAT.test(normalized) && !legacy) return null;
    if (legacy && !env.ACTIVATION_LEGACY_SALT) return null;
    const hash = this.hashCode(normalized, legacy ? env.ACTIVATION_LEGACY_SALT : env.ACTIVATION_CODE_SALT);
    const record = await db.activationCode.findUnique({ where: { codeHash: hash } });
    const [{ now }] = await db.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AS now`;
    if (!record || record.status !== 'ACTIVE' || record.usedCount >= record.maxUses
      || (record.expiresAt && record.expiresAt <= now)) return null;
    if (legacy) {
      const policy = await db.activationBridgePolicy.findUnique({ where: { id: 1 } });
      if (!policy || record.id === SEEDED_ACTIVATION_RECORD_ID || !policy.recordIds.includes(record.id)
        || record.maxUses !== 1 || record.usedCount !== 0 || record.consumedAt || record.consumedByCompanyId
        || now < policy.startsAt || now >= policy.expiresAt
        || policy.primarySaltFingerprint !== saltFingerprint(env.ACTIVATION_CODE_SALT)
        || policy.legacySaltFingerprint !== saltFingerprint(env.ACTIVATION_LEGACY_SALT!)) return null;
    }
    return { record, legacy, normalized };
  }
  static async verifyCode(code: string, db: ActivationDb = prisma): Promise<{ valid: boolean; message: string }> {
    const valid = !!await this.candidate(code, db);
    return { valid, message: valid ? 'Activation code is valid and available for company onboarding.' : ACTIVATION_UNAVAILABLE };
  }
  static async consumeCode(code: string, companyId: string, tx: Prisma.TransactionClient): Promise<void> {
    const candidate = await this.candidate(code, tx);
    const failure = () => AppError.badRequest(ACTIVATION_UNAVAILABLE, 'INVALID_ACTIVATION_CODE');
    if (!candidate) throw failure();
    const { record, legacy, normalized } = candidate;
    // Acquire the lock separately: PostgreSQL can evaluate a WHERE clause before
    // waiting for a lock without re-evaluating it if the row was not changed.
    // The subsequent statement checks wall-clock eligibility after that wait.
    await tx.$queryRaw`SELECT id FROM activation_codes WHERE id = ${record.id} FOR UPDATE`;
    const changed = await tx.$queryRaw<{ id: string }[]>`
      UPDATE activation_codes SET "usedCount" = "usedCount" + 1,
        status = CASE WHEN "usedCount" + 1 >= "maxUses" THEN 'CONSUMED' ELSE 'ACTIVE' END,
        "consumedAt" = CASE WHEN "usedCount" + 1 >= "maxUses" THEN clock_timestamp() ELSE NULL END,
        "consumedByCompanyId" = ${companyId}, "updatedAt" = clock_timestamp(),
        "codeHash" = ${legacy ? this.hashCode(normalized) : record.codeHash}
      WHERE id = ${record.id} AND "codeHash" = ${record.codeHash} AND status = 'ACTIVE'
        AND "usedCount" < "maxUses" AND ("expiresAt" IS NULL OR "expiresAt" > clock_timestamp())
        AND (${!legacy} OR (
          id <> ${SEEDED_ACTIVATION_RECORD_ID} AND "maxUses" = 1 AND "usedCount" = 0
          AND "consumedAt" IS NULL AND "consumedByCompanyId" IS NULL
          AND EXISTS (SELECT 1 FROM activation_bridge_policy p WHERE p.id = 1
            AND activation_codes.id = ANY(p."recordIds")
            AND p."startsAt" <= clock_timestamp() AND p."expiresAt" > clock_timestamp()
            AND p."primarySaltFingerprint" = ${saltFingerprint(env.ACTIVATION_CODE_SALT)}
            AND p."legacySaltFingerprint" = ${saltFingerprint(env.ACTIVATION_LEGACY_SALT ?? '')})
        )) RETURNING id`;
    if (changed.length !== 1) throw failure();
    await tx.auditLog.create({ data: { companyId, event: 'ACTIVATION_USED',
      details: { recordId: record.id, legacy, formatVersion: legacy ? 1 : 2 } } });
    if (legacy) await tx.auditLog.create({ data: { companyId, event: 'LEGACY_ACTIVATION_MIGRATED',
      details: { recordId: record.id } } });
  }
  static async listCodes(params?: { status?: string }) {
    const where: Prisma.ActivationCodeWhereInput = {};
    if (params?.status && params.status !== 'all') {
      where.status = params.status.toUpperCase();
    }

    return prisma.activationCode.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        consumedByCompany: {
          select: {
            id: true,
            name: true,
            companyCode: true,
          },
        },
      },
    });
  }

  /**
   * Revokes an active activation code
   */
  static async revokeCode(id: string) {
    const code = await prisma.activationCode.findUnique({
      where: { id },
    });

    if (!code) {
      throw AppError.notFound('Activation code not found.', 'ACTIVATION_CODE_NOT_FOUND');
    }

    if (code.status === 'REVOKED') {
      throw AppError.badRequest('Activation code is already revoked.', 'CODE_ALREADY_REVOKED');
    }

    return prisma.activationCode.update({
      where: { id },
      data: {
        status: 'REVOKED',
      },
      include: {
        consumedByCompany: {
          select: {
            id: true,
            name: true,
            companyCode: true,
          },
        },
      },
    });
  }
}

