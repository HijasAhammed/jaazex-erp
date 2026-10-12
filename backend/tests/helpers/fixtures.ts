import { randomBytes, randomUUID } from 'node:crypto';
import { prisma } from '../../src/config/database';
import { PasswordService } from '../../src/services/password.service';

export const createTestPassword = () => `Aa1!${randomBytes(24).toString('base64url')}`;

// Only callable after the database module has enforced the isolated test URL.
export async function createSuperAdminFixture() {
  const suffix = randomUUID();
  const email = `platform-fixture-${suffix}@example.test`;
  const password = createTestPassword();
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'SUPER_ADMIN' } });
  const company = await prisma.company.create({ data: {
    companyCode: `JZX-TEST-${suffix}`, name: 'Isolated platform fixture',
    country: 'INDIA', currency: 'INR', status: 'ACTIVE',
  } });
  await prisma.user.create({ data: {
    email, fullName: 'Test administrator', passwordHash: await PasswordService.hash(password),
    companyId: company.id, roleId: role.id, status: 'ACTIVE',
  } });
  return { email, password };
}
