import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { AuditEventType } from '../constants/audit-events';

export interface AuditLogParams {
  companyId?: string | null;
  userId?: string | null;
  event: AuditEventType | string;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export class AuditService {
  /**
   * Sanitizes sensitive fields so passwords, tokens, and secrets are never persisted in logs.
   */
  private static sanitizeDetails(details?: Record<string, unknown>): Record<string, unknown> | undefined {
    if (!details) return undefined;
    const sanitized: Record<string, unknown> = {};
    const sensitiveKeys = ['password', 'passwordHash', 'token', 'refreshToken', 'accessToken', 'secret', 'code', 'activationCode'];

    for (const [key, value] of Object.entries(details)) {
      if (sensitiveKeys.some((s) => key.toLowerCase().includes(s.toLowerCase()))) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = value;
      }
    }
    return sanitized;
  }

  /**
   * Records a security-relevant event to the database audit_logs table.
   */
  static async log(
    params: AuditLogParams,
    tx?: Prisma.TransactionClient
  ): Promise<void> {
    const client = tx || prisma;
    const sanitized = this.sanitizeDetails(params.details);

    try {
      await client.auditLog.create({
        data: {
          companyId: params.companyId ?? undefined,
          userId: params.userId ?? undefined,
          event: params.event,
          details: sanitized as Prisma.InputJsonValue,
          ipAddress: params.ipAddress ?? undefined,
          userAgent: params.userAgent ?? undefined,
        },
      });
    } catch (err) {
      // Transaction-bound business events must be atomic with their audit record.
      // Without this, the transaction may commit without an audit trail, or a
      // rolled-back transaction may leave an unrelated audit event behind.
      logger.error('Failed to write audit log entry', {
        event: params.event,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      // A failed write inside Prisma's transaction must abort the whole operation.
      // Standalone best-effort security logging preserves the old behavior.
      if (tx) throw err;
    }
  }
}

