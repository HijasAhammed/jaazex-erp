import { AppError } from '../utils/app-error';

// Every authentication/profile loader uses the same graph and resolver.
export const effectivePermissionInclude = {
  company: true,
  role: { include: { rolePermissions: { include: { permission: true } } } },
  permissionGrants: { include: { permission: true } },
} as const;

interface PermissionSubject {
  id: string;
  companyId: string;
  company: { id: string };
  role: { rolePermissions: { permission: { name: string } }[] };
  permissionGrants: { companyId: string; userId: string; permissionId: string; permission: { id: string; name: string } }[];
}

export function resolveEffectivePermissions(user: PermissionSubject, expectedCompanyId: string): string[] {
  if (!expectedCompanyId || user.companyId !== expectedCompanyId || user.company?.id !== expectedCompanyId
    || !Array.isArray(user.role?.rolePermissions) || !Array.isArray(user.permissionGrants)
    || user.permissionGrants.some(grant => grant.companyId !== expectedCompanyId || grant.userId !== user.id
      || !grant.permission || grant.permissionId !== grant.permission.id)) {
    throw AppError.forbidden('Permission ownership or tenant identity is inconsistent', 'PERMISSION_TENANT_MISMATCH');
  }
  const names = [...user.role.rolePermissions.map(row => row.permission?.name), ...user.permissionGrants.map(row => row.permission.name)];
  if (names.some(name => typeof name !== 'string' || !name.trim())) {
    throw AppError.forbidden('Permission configuration is inconsistent', 'PERMISSION_CONFIGURATION_INVALID');
  }
  // Stable, deduplicated additive union; neither roles nor grants bypass module gates.
  return [...new Set(names)].sort();
}
