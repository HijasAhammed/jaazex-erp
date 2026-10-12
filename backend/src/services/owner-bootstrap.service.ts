import { z } from 'zod';
import { prisma } from '../config/database';
import { PasswordService } from './password.service';
import { Roles } from '../constants/roles';
import { AuditEvents } from '../constants/audit-events';

export async function bootstrapOwner(input: {
  email: string; fullName: string; password: string; authorized: boolean;
}) {
  if (!input.authorized) throw new Error('Explicit one-time owner bootstrap authorization is required.');
  const email = z.string().trim().toLowerCase().email().parse(input.email);
  const fullName = z.string().trim().min(2).max(100).parse(input.fullName);
  const strength = PasswordService.validateStrength(input.password);
  if (!strength.valid) throw new Error(strength.message);

  return prisma.$transaction(async (tx) => {
    // Serialize bootstrap attempts; existence checks and creation share one transaction.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1247427151)::text`;
    if (await tx.user.findFirst({ where: { role: { name: Roles.SUPER_ADMIN } } })) {
      throw new Error('An owner already exists. Bootstrap is closed; use a separately authorized recovery process.');
    }
    if (await tx.auditLog.findFirst({ where: { event: AuditEvents.OWNER_PROVISIONED } })) {
      throw new Error('Owner bootstrap was already recorded. Use a separately authorized recovery process.');
    }
    if (await tx.user.findUnique({ where: { email } })) {
      throw new Error('Email belongs to an existing account. Bootstrap never promotes or changes existing users.');
    }
    const role = await tx.role.findUnique({ where: { name: Roles.SUPER_ADMIN } });
    if (!role) throw new Error('Seed reference roles before owner bootstrap.');
    const company = await tx.company.upsert({
      where: { companyCode: 'JZX-SYS-000000' }, update: {},
      create: { companyCode: 'JZX-SYS-000000', name: 'Jaazex Technologies Platform', country: 'INDIA', currency: 'INR', status: 'ACTIVE' },
    });
    const user = await tx.user.create({ data: {
      email, fullName, passwordHash: await PasswordService.hash(input.password),
      companyId: company.id, roleId: role.id, status: 'ACTIVE',
    } });
    // Fail the transaction if this privileged operation cannot be audited.
    await tx.auditLog.create({ data: {
      companyId: company.id, userId: user.id, event: AuditEvents.OWNER_PROVISIONED,
      details: { role: Roles.SUPER_ADMIN, method: 'explicit-one-time-bootstrap' },
    } });
    return { id: user.id };
  }, { timeout: 30000 });
}
