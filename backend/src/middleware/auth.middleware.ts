import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { TokenService } from '../services/token.service';
import { AppError } from '../utils/app-error';
import { Roles } from '../constants/roles';
import { EntitlementService } from '../services/entitlement.service';
import { effectivePermissionInclude, resolveEffectivePermissions } from '../services/effective-permissions.service';

/**
 * Validates JWT Access Token and hydrates req.user & req.company from verified database record
 */
export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw AppError.unauthorized('Authentication token is required.', 'TOKEN_MISSING');
    }

    const token = authHeader.split(' ')[1];
    const payload = TokenService.verifyAccessToken(token);

    // Fetch user and tenant from database to ensure fresh status check
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: effectivePermissionInclude,
    });

    if (!user) {
      throw AppError.unauthorized('User account no longer exists.', 'USER_NOT_FOUND');
    }

    if (user.status !== 'ACTIVE') {
      throw AppError.forbidden('User account is inactive or suspended.', 'ACCOUNT_INACTIVE');
    }

    if (user.company.status !== 'ACTIVE' && user.role.name !== Roles.SUPER_ADMIN) {
      throw AppError.forbidden('Company account is inactive or suspended.', 'COMPANY_INACTIVE');
    }

    const permissions = resolveEffectivePermissions(user, payload.companyId);
    req.user = {
      id: user.id,
      companyId: user.companyId,
      email: user.email,
      fullName: user.fullName,
      role: user.role.name,
      permissions,
    };

    req.company = {
      id: user.company.id,
      companyCode: user.company.companyCode,
      name: user.company.name,
      country: user.company.country,
      currency: user.company.currency,
      status: user.company.status,
    };

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Enforces role-based access control
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(AppError.unauthorized('Authentication required.', 'UNAUTHORIZED'));
    }

    // SUPER_ADMIN has global role access
    if (req.user.role === Roles.SUPER_ADMIN) {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        AppError.forbidden(
          `Action requires one of the following roles: ${allowedRoles.join(', ')}`,
          'INSUFFICIENT_ROLE'
        )
      );
    }

    next();
  };
}

/**
 * Enforces granular permission-based access control
 */
export function requirePermission(...requiredPermissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(AppError.unauthorized('Authentication required.', 'UNAUTHORIZED'));
    }

    // SUPER_ADMIN has all permissions
    if (req.user.role === Roles.SUPER_ADMIN) {
      return next();
    }

    const hasAll = requiredPermissions.every((perm) =>
      req.user!.permissions.includes(perm)
    );

    if (!hasAll) {
      return next(
        AppError.forbidden(
          `Action requires permissions: ${requiredPermissions.join(', ')}`,
          'INSUFFICIENT_PERMISSION'
        )
      );
    }

    next();
  };
}

/**
 * Strict Multi-Tenant Isolation Middleware:
 * Rejects any request attempting to access or supply an explicit companyId
 * that does not match the authenticated user's companyId.
 */
export function requireTenantAccess(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user || !req.company) {
    return next(AppError.unauthorized('Authentication required.', 'UNAUTHORIZED'));
  }

  // Check *all* supplied tenant selectors, not only the first truthy one.
  // A matching query ID must never mask a conflicting header or request body.
  // Reject multi-valued/non-string selectors rather than choosing one arbitrarily.
  const requestedCompanyIds: unknown[] = [
    req.params.companyId,
    req.query.companyId,
    req.body?.companyId,
    req.headers['x-company-id'],
  ];

  if (requestedCompanyIds.some((value) => value !== undefined && value !== req.company!.id)) {
    return next(
      AppError.forbidden(
        'Cross-tenant access violation: You are not authorized to access data for another company.',
        'TENANT_ISOLATION_VIOLATION'
      )
    );
  }

  next();
}

/**
 * Phase 4A Feature / Module Entitlement Middleware:
 * Enforces: Subscription Plan -> PlanModule Enabled -> Company Override -> Actual API Access
 * 
 * If the module is not enabled for the company (via plan or explicit company override),
 * request is rejected with HTTP 403 even if the user has role-level permissions!
 */
export function requireModule(moduleCode: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user || !req.company) {
        throw AppError.unauthorized('Authentication required.', 'UNAUTHORIZED');
      }

      // Check module entitlement for the authenticated company
      const isEnabled = await EntitlementService.isModuleEnabled(req.company.id, moduleCode);
      if (!isEnabled) {
        throw AppError.forbidden(
          `Module '${moduleCode}' is disabled or not included in your company's subscription plan.`,
          'MODULE_DISABLED'
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

