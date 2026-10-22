import { Prisma } from '@prisma/client';
import { AuditEvents } from '../../../src/constants/audit-events';

// Strict offline boundary, derived from the generated model rather than mock-only fields.
// Not a substitute for Prisma/PostgreSQL execution.
export function assertAccountingAudit(args: Prisma.AuditLogCreateArgs): void {
  const model = Prisma.dmmf.datamodel.models.find(model => model.name === 'AuditLog')!;
  const fields = new Set(model.fields.filter(field => field.kind !== 'object').map(field => field.name));
  const data = args.data;
  for (const key of Object.keys(data)) {
    if (!fields.has(key)) throw new Error(`Unsupported AuditLog field: ${key}`);
  }
  if (typeof data.event !== 'string' || !Object.values(AuditEvents).includes(data.event as typeof AuditEvents[keyof typeof AuditEvents])) {
    throw new Error('Supported audit event required');
  }
  if (typeof data.companyId !== 'string' || !data.companyId || typeof data.userId !== 'string' || !data.userId) {
    throw new Error('Accounting company and actor required');
  }
  const json = (value: unknown): void => {
    if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return;
    if (typeof value === 'number' && Number.isFinite(value)) return;
    if (Array.isArray(value)) { value.forEach(json); return; }
    if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
      Object.values(value).forEach(json); return;
    }
    throw new Error('JSON-compatible audit details required');
  };
  json(data.details);
}
