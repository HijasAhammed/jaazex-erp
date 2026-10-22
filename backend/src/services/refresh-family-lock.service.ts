import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AppError } from '../utils/app-error';

type FamilyTransaction = Prisma.TransactionClient & { $transaction?: never; $connect?: never };

function encoded(namespace: string, identities: string[]): string {
  if (identities.some(value => typeof value !== 'string' || !value.trim())) {
    throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
  }
  return JSON.stringify([namespace, ...identities]);
}

/** Exact, signed 64-bit key; collisions only serialize otherwise unrelated work. */
export function refreshFamilyLockKey(companyId: string, userId: string, familyId: string): string {
  return createHash('sha256').update(encoded('jaazex:refresh-family-lock:v1', [companyId, userId, familyId]))
    .digest().readBigInt64BE(0).toString();
}

/** TEXT familyId supports this namespaced identity; no schema/backfill required. */
export function legacyRefreshFamily(companyId: string, userId: string, tokenId: string): string {
  return 'legacy:v1:' + createHash('sha256').update(encoded('jaazex:legacy-refresh-family:v1', [companyId, userId, tokenId])).digest('hex');
}

export function storedRefreshFamily(companyId: string, userId: string, token: { id: string; familyId: string | null }): string {
  if (token.familyId === null) return legacyRefreshFamily(companyId, userId, token.id);
  // Validate without normalizing opaque stored identifiers.
  encoded('family', [token.familyId]);
  return token.familyId;
}

/** Acquire before token writes; all subsequent reads/writes use this same tx.
 * No session locks, retries or unlocked fallback. Commit/rollback releases it.
 */
export async function lockRefreshFamily(tx: FamilyTransaction, companyId: string, userId: string, familyId: string): Promise<void> {
  if ('$transaction' in tx || '$connect' in tx) {
    throw AppError.internal('Refresh family synchronization requires a transaction.');
  }
  const key = refreshFamilyLockKey(companyId, userId, familyId);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${key}::bigint)::text`;
}
