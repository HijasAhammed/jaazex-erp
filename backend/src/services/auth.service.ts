import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';
import { CompanyIdService } from './company-id.service';
import { ActivationCodeService } from './activation-code.service';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';
import { Roles } from '../constants/roles';
import { RegisterInput, LoginInput } from '../validators/auth.validator';
import { AuthTokens } from '../types';
import { lockRefreshFamily, storedRefreshFamily, legacyRefreshFamily } from './refresh-family-lock.service';
import { effectivePermissionInclude, resolveEffectivePermissions } from './effective-permissions.service';

export interface RegisterResult {
  company: {
    id: string;
    companyCode: string;
    name: string;
    country: string;
    currency: string;
    state?: string | null;
  };
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    status: string;
    permissions: string[];
  };
  tokens: AuthTokens;
}

export interface LoginResult {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    status: string;
    permissions: string[];
  };
  company: {
    id: string;
    companyCode: string;
    name: string;
    country: string;
    currency: string;
    state?: string | null;
  };
  tokens: AuthTokens;
}

export class AuthService {
  /**
   * Onboards a new company and company administrator
   */
  static async register(
    input: RegisterInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<RegisterResult> {
    // 1. Check if email already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (existingUser) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_ALREADY_EXISTS');
    }

    // 2. Require an eligible activation code; the transaction rechecks it atomically.
    {
      const codeCheck = await ActivationCodeService.verifyCode(input.activationCode);
      if (!codeCheck.valid) {
        throw AppError.badRequest(codeCheck.message, 'INVALID_ACTIVATION_CODE');
      }
    }

    // 3. Hash password
    const passwordHash = await PasswordService.hash(input.password);

    // 4. Ensure COMPANY_ADMIN role exists and has permissions loaded
    const adminRole = await prisma.role.findUnique({
      where: { name: Roles.COMPANY_ADMIN },
      include: {
        rolePermissions: {
          include: {
            permission: true,
          },
        },
      },
    });

    if (!adminRole || adminRole.rolePermissions.length === 0) {
      throw new AppError('Reference data must be installed by an administrator.', 503, 'REFERENCE_DATA_UNAVAILABLE');
    }

    const defaultPlan = await prisma.plan.findUnique({ where: { code: 'ENTERPRISE' } });
    if (!defaultPlan) throw new AppError('Reference data must be installed by an administrator.', 503, 'REFERENCE_DATA_UNAVAILABLE');

    // 5. Execute Atomic Registration Transaction
    const result = await prisma.$transaction(async (tx) => {
      // a. Generate Concurrency-Safe Sequential Company Code
      const companyCode = await CompanyIdService.generateCompanyId(input.country, tx);

      // b. Create Company Tenant
      const company = await tx.company.create({
        data: {
          companyCode,
          name: input.companyName,
          country: input.country,
          currency: input.country === 'INDIA' ? 'INR' : 'AED',
          state: input.country === 'INDIA' ? input.state : null,
          gstin: input.country === 'INDIA' && input.gstRegistered ? input.gstin?.toUpperCase() : null,
          status: 'ACTIVE',
        },
      });

      // Initialize GST registration status atomically with company creation.
      // An unregistered Indian business may only issue non-GST commercial invoices.
      if (input.country === 'INDIA') {
        await tx.companyTaxConfig.create({
          data: {
            companyId: company.id,
            taxRegime: 'GST',
            state: input.state!,
            gstin: input.gstRegistered ? input.gstin?.toUpperCase() : null,
            taxRegistrationType: input.gstRegistered ? 'REGULAR' : 'UNREGISTERED',
            taxRegistrationStatus: input.gstRegistered ? 'ACTIVE' : 'INACTIVE',
            defaultTaxCategory: 'GST_STANDARD',
            isRegistered: input.gstRegistered,
            taxInclusivePricing: false,
          },
        });
      }

      // b2. Assign Default Enterprise Subscription Plan
      if (defaultPlan) {
        await tx.companySubscription.create({
          data: {
            companyId: company.id,
            planId: defaultPlan.id,
            status: 'ACTIVE',
          },
        });
      }

      // c. Create Company Administrator User
      const user = await tx.user.create({
        data: {
          companyId: company.id,
          email: input.email,
          fullName: input.fullName,
          passwordHash,
          roleId: adminRole.id,
          status: 'ACTIVE',
          lastLoginAt: new Date(),
        },
        include: effectivePermissionInclude,
      });
      const permissions = resolveEffectivePermissions(user, company.id);

      // d. Atomically consume the activation code and persist its audit entry.
      await ActivationCodeService.consumeCode(input.activationCode, company.id, tx);

      // e. Issue JWT Auth Tokens
      const { tokens, tokenHash, familyId, expiresAt } = TokenService.generateAuthTokens(
        user.id,
        company.id,
        adminRole.name
      );

      // Fresh issuance participates in the same family protocol.
      await lockRefreshFamily(tx, company.id, user.id, familyId);

      // f. Save Refresh Token Hash
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          familyId,
          expiresAt,
          ipAddress,
          userAgent,
        },
      });

      // g. Audit Log Entries
      await AuditService.log(
        {
          companyId: company.id,
          userId: user.id,
          event: AuditEvents.COMPANY_CREATED,
          details: { companyCode: company.companyCode, name: company.name, country: company.country },
          ipAddress,
          userAgent,
        },
        tx
      );

      await AuditService.log(
        {
          companyId: company.id,
          userId: user.id,
          event: AuditEvents.ACCOUNT_CREATED,
          details: { email: user.email, role: adminRole.name },
          ipAddress,
          userAgent,
        },
        tx
      );

      return {
        company: {
          id: company.id,
          companyCode: company.companyCode,
          name: company.name,
          country: company.country,
          currency: company.currency,
          state: company.state,
        },
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: adminRole.name,
          status: user.status,
          permissions,
        },
        tokens,
      };
    });

    return result;
  }

  /**
   * Authenticates an existing user and returns token session
   */
  static async login(
    input: LoginInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<LoginResult> {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
      include: effectivePermissionInclude,
    });

    if (!user) {
      await AuditService.log({
        event: AuditEvents.LOGIN_FAILED,
        details: { email: input.email, reason: 'USER_NOT_FOUND' },
        ipAddress,
        userAgent,
      });
      throw AppError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    // Verify Password
    const isValid = await PasswordService.verify(user.passwordHash, input.password);
    if (!isValid) {
      await AuditService.log({
        companyId: user.companyId,
        userId: user.id,
        event: AuditEvents.LOGIN_FAILED,
        details: { email: input.email, reason: 'INVALID_PASSWORD' },
        ipAddress,
        userAgent,
      });
      throw AppError.unauthorized('Invalid email or password.', 'INVALID_CREDENTIALS');
    }

    // Verify User Status
    if (user.status !== 'ACTIVE') {
      await AuditService.log({
        companyId: user.companyId,
        userId: user.id,
        event: AuditEvents.LOGIN_FAILED,
        details: { email: input.email, reason: 'USER_INACTIVE' },
        ipAddress,
        userAgent,
      });
      throw AppError.forbidden(
        'Your account is inactive or suspended. Please contact your company administrator.',
        'ACCOUNT_INACTIVE'
      );
    }

    // Verify Company Status
    if (user.company.status !== 'ACTIVE') {
      await AuditService.log({
        companyId: user.companyId,
        userId: user.id,
        event: AuditEvents.LOGIN_FAILED,
        details: { email: input.email, reason: 'COMPANY_INACTIVE' },
        ipAddress,
        userAgent,
      });
      throw AppError.forbidden(
        'Your company account is currently inactive or suspended.',
        'COMPANY_INACTIVE'
      );
    }

    const permissions = resolveEffectivePermissions(user, user.companyId);

    // Generate Auth Tokens
    const { tokens, tokenHash, familyId, expiresAt } = TokenService.generateAuthTokens(
      user.id,
      user.companyId,
      user.role.name
    );

    await prisma.$transaction(async (tx) => {
      await lockRefreshFamily(tx, user.companyId, user.id, familyId);
      // Save Refresh Token
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash,
          familyId,
          expiresAt,
          ipAddress,
          userAgent,
        },
      });
    }, { isolationLevel: 'ReadCommitted' });

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Audit Log
    await AuditService.log({
      companyId: user.companyId,
      userId: user.id,
      event: AuditEvents.LOGIN_SUCCESS,
      details: { email: user.email },
      ipAddress,
      userAgent,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
        status: user.status,
        permissions,
      },
      company: {
        id: user.company.id,
        companyCode: user.company.companyCode,
        name: user.company.name,
        country: user.company.country,
        currency: user.company.currency,
        state: user.company.state,
      },
      tokens,
    };
  }

  /**
   * Refreshes access and refresh tokens with token rotation & reuse detection
   */
  static async refresh(
    refreshToken: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<AuthTokens> {
    const payload = TokenService.verifyRefreshToken(refreshToken);
    const tokenHash = TokenService.hashToken(refreshToken);

    // Only immutable candidate identity is used before the lock. Mutable state
    // is re-read in a separate READ COMMITTED statement after lock acquisition.
    const candidate = await prisma.refreshToken.findUnique({
      where: { tokenHash }, include: { user: { select: { companyId: true } } },
    });
    if (!candidate) throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
    if (candidate.userId !== payload.userId || candidate.user.companyId !== payload.companyId) {
      throw AppError.forbidden('Refresh token ownership is inconsistent', 'PERMISSION_TENANT_MISMATCH');
    }
    const family = storedRefreshFamily(payload.companyId, candidate.userId, candidate);

    const result = await prisma.$transaction(async (tx) => {
      await lockRefreshFamily(tx, payload.companyId, candidate.userId, family);
      const tokenRecord = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (!tokenRecord) throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
      const user = await tx.user.findUnique({ where: { id: payload.userId }, include: effectivePermissionInclude });
      if (!user) throw AppError.forbidden('User or company is inactive.', 'ACCOUNT_INACTIVE');
      if (tokenRecord.id !== candidate.id || tokenRecord.userId !== user.id || user.companyId !== payload.companyId
        || user.company.id !== payload.companyId || storedRefreshFamily(user.companyId, user.id, tokenRecord) !== family) {
        throw AppError.forbidden('Refresh token ownership is inconsistent', 'PERMISSION_TENANT_MISMATCH');
      }
      // A promoted legacy *root* may retain its old signed claim (or no claim).
      // Its exact token hash binds those claims to this immutable stored root.
      // Descendants and ordinary families must match their stored family claim.
      const legacyRoot = tokenRecord.familyId === null || tokenRecord.familyId === legacyRefreshFamily(user.companyId, user.id, tokenRecord.id);
      if ((!legacyRoot && payload.familyId !== family)
        || (payload.familyId !== undefined && (typeof payload.familyId !== 'string' || !payload.familyId.trim()))) {
        throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
      }
      const revokeFamily = () => tx.refreshToken.updateMany({
        where: { familyId: family, userId: user.id, user: { companyId: user.companyId } },
        data: { isRevoked: true },
      });
      if (tokenRecord.isRevoked) {
        // Historical revoked null-family roots may already have untraceable
        // descendants. Never invent a lineage or issue a fresh family for them.
        if (tokenRecord.familyId !== null) await revokeFamily();
        return { kind: 'reuse' as const };
      }
      if (tokenRecord.expiresAt < new Date()) {
        throw AppError.unauthorized('Refresh token has expired.', 'REFRESH_TOKEN_EXPIRED');
      }
      if (user.status !== 'ACTIVE' || user.company.status !== 'ACTIVE') {
        throw AppError.forbidden('User or company is inactive.', 'ACCOUNT_INACTIVE');
      }
      resolveEffectivePermissions(user, payload.companyId);
      if (tokenRecord.familyId === null) {
        const assigned = await tx.refreshToken.updateMany({
          where: { id: tokenRecord.id, userId: user.id, familyId: null, isRevoked: false },
          data: { familyId: family },
        });
        if (assigned.count !== 1) throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
      }
      const consumed = await tx.refreshToken.updateMany({
        where: { id: tokenRecord.id, userId: user.id, familyId: family, isRevoked: false },
        data: { isRevoked: true },
      });
      if (consumed.count !== 1) {
        await revokeFamily();
        return { kind: 'reuse' as const };
      }
      const { tokens, tokenHash: newTokenHash, familyId, expiresAt } = TokenService.generateAuthTokens(
        user.id, user.companyId, user.role.name, family
      );
      await tx.refreshToken.create({
        data: { userId: user.id, tokenHash: newTokenHash, familyId, expiresAt, ipAddress, userAgent },
      });
      return { kind: 'rotated' as const, tokens, user };
    }, { isolationLevel: 'ReadCommitted' });

    // Reuse revocation must commit before raising the authentication error.
    // Throwing inside the transaction would undo the family revocation.
    if (result.kind === 'reuse') {
      await AuditService.log({
        companyId: payload.companyId,
        userId: payload.userId,
        event: AuditEvents.ACCESS_DENIED,
        details: { reason: 'REFRESH_TOKEN_REUSE_DETECTED' },
        ipAddress,
        userAgent,
      });
      throw AppError.unauthorized('Invalid or revoked refresh token.', 'TOKEN_REVOKED');
    }
    const { tokens, user } = result;

    await AuditService.log({
      companyId: user.companyId,
      userId: user.id,
      event: AuditEvents.TOKEN_REFRESH,
      ipAddress,
      userAgent,
    });

    return tokens;
  }

  /**
   * Revokes refresh token and logs out user session
   */
  static async logout(
    refreshToken?: string,
    userId?: string,
    companyId?: string,
    ipAddress?: string,
    userAgent?: string
  ): Promise<void> {
    if (refreshToken) {
      const tokenHash = TokenService.hashToken(refreshToken);
      const candidate = await prisma.refreshToken.findUnique({
        where: { tokenHash }, include: { user: { select: { companyId: true } } },
      });
      if (candidate) {
        const tenant = candidate.user.companyId;
        if ((userId && userId !== candidate.userId) || (companyId && companyId !== tenant)) {
          throw AppError.forbidden('Refresh token ownership is inconsistent', 'PERMISSION_TENANT_MISMATCH');
        }
        const family = storedRefreshFamily(tenant, candidate.userId, candidate);
        await prisma.$transaction(async (tx) => {
          await lockRefreshFamily(tx, tenant, candidate.userId, family);
          const current = await tx.refreshToken.findUnique({
            where: { tokenHash }, include: { user: { select: { companyId: true } } },
          });
          if (!current) return;
          if (current.id !== candidate.id || current.userId !== candidate.userId || current.user.companyId !== tenant
            || storedRefreshFamily(tenant, current.userId, current) !== family) {
            throw AppError.forbidden('Refresh token ownership is inconsistent', 'PERMISSION_TENANT_MISMATCH');
          }
          // Intentionally single-token: logout of an already-consumed token
          // does not revoke its previously issued replacement.
          await tx.refreshToken.updateMany({ where: { id: current.id, userId: current.userId, tokenHash }, data: { isRevoked: true } });
        }, { isolationLevel: 'ReadCommitted' });
      }
    }

    if (userId) {
      await AuditService.log({
        companyId,
        userId,
        event: AuditEvents.LOGOUT,
        ipAddress,
        userAgent,
      });
    }
  }

  /**
   * Retrieves authenticated user and company profile
   */
  static async getMe(userId: string, expectedCompanyId?: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: effectivePermissionInclude,
    });

    if (!user) {
      throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
    }

    const permissions = resolveEffectivePermissions(user, expectedCompanyId ?? user.companyId);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
        status: user.status,
        permissions,
        createdAt: user.createdAt,
      },
      company: {
        id: user.company.id,
        companyCode: user.company.companyCode,
        name: user.company.name,
        country: user.company.country,
        currency: user.company.currency,
        state: user.company.state,
        status: user.company.status,
      },
    };
  }
}

