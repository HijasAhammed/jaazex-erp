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

export interface RegisterResult {
  company: {
    id: string;
    companyCode: string;
    name: string;
    country: string;
    currency: string;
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

    const permissions = adminRole.rolePermissions.map((rp) => rp.permission.name);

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
          status: 'ACTIVE',
        },
      });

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
      });

      // d. Atomically consume the activation code and persist its audit entry.
      await ActivationCodeService.consumeCode(input.activationCode, company.id, tx);

      // e. Issue JWT Auth Tokens
      const { tokens, tokenHash, familyId, expiresAt } = TokenService.generateAuthTokens(
        user.id,
        company.id,
        adminRole.name
      );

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
      include: {
        company: true,
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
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

    // Generate Auth Tokens
    const { tokens, tokenHash, familyId, expiresAt } = TokenService.generateAuthTokens(
      user.id,
      user.companyId,
      user.role.name
    );

    // Save Refresh Token
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        familyId,
        expiresAt,
        ipAddress,
        userAgent,
      },
    });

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

    const permissions = user.role.rolePermissions.map((rp) => rp.permission.name);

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

    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!tokenRecord) {
      throw AppError.unauthorized('Invalid or expired refresh token.', 'INVALID_REFRESH_TOKEN');
    }

    // Token Reuse Detection
    if (tokenRecord.isRevoked) {
      if (tokenRecord.familyId) {
        // Invalidate all tokens in family
        await prisma.refreshToken.updateMany({
          where: { familyId: tokenRecord.familyId },
          data: { isRevoked: true },
        });
      }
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

    if (tokenRecord.expiresAt < new Date()) {
      throw AppError.unauthorized('Refresh token has expired.', 'REFRESH_TOKEN_EXPIRED');
    }

    // Verify User and Company Active Status
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { company: true, role: true },
    });

    if (!user || user.status !== 'ACTIVE' || user.company.status !== 'ACTIVE') {
      throw AppError.forbidden('User or company is inactive.', 'ACCOUNT_INACTIVE');
    }

    // Revoke old token
    await prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { isRevoked: true },
    });

    // Issue rotated tokens
    const { tokens, tokenHash: newTokenHash, familyId, expiresAt } = TokenService.generateAuthTokens(
      user.id,
      user.companyId,
      user.role.name,
      tokenRecord.familyId || undefined
    );

    // Save new token
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: newTokenHash,
        familyId,
        expiresAt,
        ipAddress,
        userAgent,
      },
    });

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
      await prisma.refreshToken.updateMany({
        where: { tokenHash },
        data: { isRevoked: true },
      });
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
  static async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        company: true,
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw AppError.notFound('User not found.', 'USER_NOT_FOUND');
    }

    const permissions = user.role.rolePermissions.map((rp) => rp.permission.name);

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
        status: user.company.status,
      },
    };
  }
}

