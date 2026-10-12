import crypto from 'crypto';
import { prisma } from '../config/database';

export class SecurityRateLimitService {
  static async attempt(scope: string, identity: string, limit: number, windowMs: number): Promise<boolean> {
    const key = scope + ':' + crypto.createHash('sha256').update(identity).digest('hex');
    const [row] = await prisma.$queryRaw<{ attempts: number }[]>`
      INSERT INTO security_rate_limits (key, "resetsAt", attempts)
      VALUES (${key}, clock_timestamp() + ${windowMs} * interval '1 millisecond', 1)
      ON CONFLICT (key) DO UPDATE SET
        attempts = CASE WHEN security_rate_limits."resetsAt" <= clock_timestamp() THEN 1
          ELSE LEAST(security_rate_limits.attempts + 1, ${limit + 1}) END,
        "resetsAt" = CASE WHEN security_rate_limits."resetsAt" <= clock_timestamp()
          THEN clock_timestamp() + ${windowMs} * interval '1 millisecond' ELSE security_rate_limits."resetsAt" END
      RETURNING attempts`;
    return row.attempts <= limit;
  }
}
