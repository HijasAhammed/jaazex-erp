import { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { ResponseFormatter } from '../utils/api-response';
import { AppError } from '../utils/app-error';
import { EntitlementService } from '../services/entitlement.service';
import { ActivationCodeService } from '../services/activation-code.service';
import { AuditService } from '../services/audit.service';
import { AuditEvents } from '../constants/audit-events';

export class SuperAdminController {
  /**
   * GET /api/v1/super-admin/stats
   * Returns platform-level overview statistics
   */
  static async getPlatformStats(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const [
        totalCompanies,
        activeCompanies,
        inactiveCompanies,
        indiaCompanies,
        uaeCompanies,
        totalUsers,
        activeUsers,
        plans,
        recentRegistrations,
        recentAuditLogs,
      ] = await Promise.all([
        prisma.company.count(),
        prisma.company.count({ where: { status: 'ACTIVE' } }),
        prisma.company.count({ where: { status: { not: 'ACTIVE' } } }),
        prisma.company.count({ where: { country: 'INDIA' } }),
        prisma.company.count({ where: { country: 'UAE' } }),
        prisma.user.count(),
        prisma.user.count({ where: { status: 'ACTIVE' } }),
        prisma.plan.findMany({
          select: {
            code: true,
            name: true,
            _count: {
              select: { companySubscriptions: true },
            },
          },
        }),
        prisma.company.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            companyCode: true,
            name: true,
            country: true,
            status: true,
            createdAt: true,
            subscription: {
              select: {
                plan: {
                  select: { code: true, name: true },
                },
              },
            },
          },
        }),
        prisma.auditLog.findMany({
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            company: { select: { companyCode: true, name: true } },
            user: { select: { email: true, fullName: true } },
          },
        }),
      ]);

      ResponseFormatter.success(res, {
        metrics: {
          totalCompanies,
          activeCompanies,
          inactiveCompanies,
          indiaCompanies,
          uaeCompanies,
          totalUsers,
          activeUsers,
        },
        planDistribution: plans.map((p) => ({
          code: p.code,
          name: p.name,
          companiesCount: p._count.companySubscriptions,
        })),
        recentRegistrations,
        recentAuditLogs,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/companies
   * Lists customer companies with status, region, subscription, and user counts
   */
  static async listCompanies(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { q, status, country } = req.query;

      const where: any = {};
      if (status && typeof status === 'string' && status !== 'all') {
        where.status = status.toUpperCase();
      }
      if (country && typeof country === 'string' && country !== 'all') {
        where.country = country.toUpperCase();
      }
      if (q && typeof q === 'string') {
        where.OR = [
          { name: { contains: q, mode: 'insensitive' } },
          { companyCode: { contains: q, mode: 'insensitive' } },
        ];
      }

      const companies = await prisma.company.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          subscription: {
            include: {
              plan: {
                select: { id: true, code: true, name: true },
              },
            },
          },
          _count: {
            select: {
              users: true,
              moduleOverrides: true,
            },
          },
        },
      });

      const formatted = companies.map((c) => ({
        id: c.id,
        companyCode: c.companyCode,
        name: c.name,
        country: c.country,
        currency: c.currency,
        status: c.status,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        plan: c.subscription?.plan || null,
        userCount: c._count.users,
        overrideCount: c._count.moduleOverrides,
      }));

      ResponseFormatter.success(res, formatted);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/companies/:id
   * Detailed company management view with users, module entitlements, subscription
   */
  static async getCompanyDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;

      const company = await prisma.company.findUnique({
        where: { id },
        include: {
          subscription: {
            include: {
              plan: true,
            },
          },
          users: {
            select: {
              id: true,
              email: true,
              fullName: true,
              status: true,
              createdAt: true,
              role: {
                select: { name: true },
              },
            },
            orderBy: { createdAt: 'asc' },
          },
          auditLogs: {
            take: 10,
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (!company) {
        throw AppError.notFound('Company not found.', 'COMPANY_NOT_FOUND');
      }

      // Compute full module entitlement matrix for this company
      const entitlements = await EntitlementService.getCompanyEntitlements(company.id);

      ResponseFormatter.success(res, {
        company: {
          id: company.id,
          companyCode: company.companyCode,
          name: company.name,
          country: company.country,
          currency: company.currency,
          status: company.status,
          createdAt: company.createdAt,
          updatedAt: company.updatedAt,
        },
        subscription: company.subscription,
        users: company.users.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          role: u.role.name,
          status: u.status,
          createdAt: u.createdAt,
        })),
        entitlements,
        recentAuditLogs: company.auditLogs,
      });
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/super-admin/companies/:id/status
   * Activates or deactivates a company
   */
  static async updateCompanyStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { status } = req.body;

      if (!status || !['ACTIVE', 'INACTIVE'].includes(status.toUpperCase())) {
        throw AppError.badRequest("Status must be either 'ACTIVE' or 'INACTIVE'.", 'INVALID_STATUS');
      }

      await EntitlementService.setCompanyStatus({
        companyId: id,
        status: status.toUpperCase(),
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(
        res,
        { companyId: id, status: status.toUpperCase() },
        `Company status successfully updated to ${status.toUpperCase()}.`
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/super-admin/companies/:id/plan
   * Assigns a subscription plan to a company
   */
  static async assignCompanyPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { planId } = req.body;

      if (!planId) {
        throw AppError.badRequest('planId is required.', 'PLAN_ID_REQUIRED');
      }

      await EntitlementService.assignPlan({
        companyId: id,
        planId,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      const updatedCompany = await prisma.company.findUnique({
        where: { id },
        include: {
          subscription: {
            include: { plan: true },
          },
        },
      });

      ResponseFormatter.success(
        res,
        updatedCompany?.subscription,
        'Subscription plan successfully assigned to company.'
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/companies/:id/modules
   * Retrieves module entitlement breakdown for a company
   */
  static async getCompanyModules(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const entitlements = await EntitlementService.getCompanyEntitlements(id);
      ResponseFormatter.success(res, entitlements);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/super-admin/companies/:id/modules/:moduleId
   * Sets or clears a company-level module override
   */
  static async updateCompanyModuleOverride(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id, moduleId } = req.params;
      const { enabled, reason, resetToPlan } = req.body;

      if (resetToPlan) {
        await EntitlementService.removeModuleOverride({
          companyId: id,
          moduleId,
          actorUserId: req.user?.id,
          ipAddress: req.ip,
        });
        ResponseFormatter.success(res, { reset: true }, 'Module override removed. Reverted to Plan entitlement.');
        return;
      }

      if (typeof enabled !== 'boolean') {
        throw AppError.badRequest('enabled boolean is required when not resetting to plan.', 'INVALID_MODULE_OVERRIDE');
      }

      await EntitlementService.setModuleOverride({
        companyId: id,
        moduleId,
        enabled,
        reason,
        actorUserId: req.user?.id,
        ipAddress: req.ip,
      });

      ResponseFormatter.success(
        res,
        { companyId: id, moduleId, enabled, reason },
        `Module override successfully set to ${enabled ? 'ENABLED' : 'DISABLED'}.`
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/plans
   * Lists all subscription plans with included modules
   */
  static async listPlans(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const plans = await prisma.plan.findMany({
        orderBy: { createdAt: 'asc' },
        include: {
          planModules: {
            include: {
              module: true,
            },
          },
          _count: {
            select: { companySubscriptions: true },
          },
        },
      });

      const formatted = plans.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        description: p.description,
        isActive: p.isActive,
        createdAt: p.createdAt,
        companiesCount: p._count.companySubscriptions,
        modules: p.planModules.map((pm) => ({
          id: pm.module.id,
          code: pm.module.code,
          name: pm.module.name,
          category: pm.module.category,
          enabled: pm.enabled,
        })),
      }));

      ResponseFormatter.success(res, formatted);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/super-admin/plans
   * Creates a new subscription plan
   */
  static async createPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { code, name, description, moduleCodes } = req.body;

      if (!code || !name) {
        throw AppError.badRequest('Plan code and name are required.', 'VALIDATION_ERROR');
      }

      const existing = await prisma.plan.findUnique({
        where: { code: code.toUpperCase() },
      });
      if (existing) {
        throw AppError.conflict('Plan code already exists.', 'PLAN_EXISTS');
      }

      const plan = await prisma.plan.create({
        data: {
          code: code.toUpperCase(),
          name,
          description,
        },
      });

      if (Array.isArray(moduleCodes) && moduleCodes.length > 0) {
        const modules = await prisma.module.findMany({
          where: { code: { in: moduleCodes } },
        });

        for (const m of modules) {
          await prisma.planModule.create({
            data: {
              planId: plan.id,
              moduleId: m.id,
              enabled: true,
            },
          });
        }
      }

      await AuditService.log({
        userId: req.user?.id,
        event: AuditEvents.PLAN_CREATED,
        details: { planCode: plan.code, planName: plan.name },
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, plan, 'Plan successfully created.', 201);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/super-admin/plans/:id
   * Updates an existing subscription plan
   */
  static async updatePlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { name, description, isActive, moduleCodes } = req.body;

      const plan = await prisma.plan.findUnique({ where: { id } });
      if (!plan) {
        throw AppError.notFound('Plan not found.', 'PLAN_NOT_FOUND');
      }

      const updated = await prisma.plan.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(typeof isActive === 'boolean' ? { isActive } : {}),
        },
      });

      if (Array.isArray(moduleCodes)) {
        // Re-link modules for plan
        await prisma.planModule.deleteMany({ where: { planId: id } });

        const modules = await prisma.module.findMany({
          where: { code: { in: moduleCodes } },
        });

        for (const m of modules) {
          await prisma.planModule.create({
            data: {
              planId: id,
              moduleId: m.id,
              enabled: true,
            },
          });
        }
      }

      await AuditService.log({
        userId: req.user?.id,
        event: AuditEvents.PLAN_UPDATED,
        details: { planCode: updated.code, planName: updated.name },
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, updated, 'Plan updated successfully.');
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/modules
   * Lists all 16 platform ERP modules
   */
  static async listModules(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const modules = await prisma.module.findMany({
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
      });
      ResponseFormatter.success(res, modules);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/audit-logs
   * Retrieves platform-wide audit log stream
   */
  static async listAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { event, limit = 50 } = req.query;

      const where: any = {};
      if (event && typeof event === 'string') {
        where.event = event;
      }

      const logs = await prisma.auditLog.findMany({
        where,
        take: Math.min(Number(limit) || 50, 100),
        orderBy: { createdAt: 'desc' },
        include: {
          company: {
            select: { id: true, companyCode: true, name: true },
          },
          user: {
            select: { id: true, email: true, fullName: true },
          },
        },
      });

      ResponseFormatter.success(res, logs);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/super-admin/activation-codes
   * Lists customer activation codes with status, usage, expiry, and company linkage
   */
  static async listActivationCodes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { status } = req.query;
      const codes = await ActivationCodeService.listCodes({
        status: status as string | undefined,
      });
      ResponseFormatter.success(res, codes);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/super-admin/activation-codes
   * Generates a 128-bit customer activation code with optional usage limits and expiration
   */
  static async createActivationCode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { customCode, maxUses, expiresInDays } = req.body;
      const generated = await ActivationCodeService.createCode({
        customCode: customCode ? String(customCode).trim() : undefined,
        maxUses: maxUses === undefined ? 1 : Number(maxUses),
        expiresInDays: expiresInDays === undefined ? undefined : Number(expiresInDays),
      }, req.user?.id);

      ResponseFormatter.success(
        res,
        generated,
        'Activation code generated successfully. Securely provide this code to the customer.',
        201
      );
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/super-admin/activation-codes/:id/revoke
   * Revokes an existing activation code
   */
  static async revokeActivationCode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const revoked = await ActivationCodeService.revokeCode(id);

      await AuditService.log({
        userId: req.user?.id,
        event: AuditEvents.ACTIVATION_CODE_REVOKED,
        details: {
          codeId: id,
          codeHash: revoked.codeHash,
        },
        ipAddress: req.ip,
      });

      ResponseFormatter.success(res, revoked, 'Activation code revoked successfully.');
    } catch (err) {
      next(err);
    }
  }
}

