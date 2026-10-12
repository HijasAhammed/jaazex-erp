import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { AuditService } from './audit.service';
import { AuditEvents } from '../constants/audit-events';

export interface ModuleEntitlementDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: string;
  enabled: boolean;
  source: 'PLAN' | 'OVERRIDE';
  overrideReason?: string | null;
}

export class EntitlementService {
  /**
   * Evaluates effective entitlement for a company and module:
   * Hierarchy:
   * 1. Company Module Override (highest priority)
   * 2. Active Subscription Plan Module mapping
   * 3. Fallback: disabled (false)
   */
  static async isModuleEnabled(companyId: string, moduleCode: string): Promise<boolean> {
    // 1. Resolve module definition
    const moduleRecord = await prisma.module.findUnique({
      where: { code: moduleCode },
    });

    if (!moduleRecord || !moduleRecord.isActive) {
      return false;
    }

    // 2. Check for company-level override
    const override = await prisma.companyModuleOverride.findUnique({
      where: {
        companyId_moduleId: {
          companyId,
          moduleId: moduleRecord.id,
        },
      },
    });

    if (override) {
      return override.enabled;
    }

    // 3. Check company subscription and plan
    const subscription = await prisma.companySubscription.findUnique({
      where: { companyId },
      include: {
        plan: {
          include: {
            planModules: {
              where: { moduleId: moduleRecord.id },
            },
          },
        },
      },
    });

    if (!subscription || subscription.status !== 'ACTIVE' || !subscription.plan.isActive) {
      return false;
    }

    const planModule = subscription.plan.planModules[0];
    return !!planModule?.enabled;
  }

  /**
   * Retrieves full breakdown of all modules with effective status and source (PLAN or OVERRIDE)
   */
  static async getCompanyEntitlements(companyId: string): Promise<ModuleEntitlementDetail[]> {
    const modules = await prisma.module.findMany({
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    const overrides = await prisma.companyModuleOverride.findMany({
      where: { companyId },
    });
    const overrideMap = new Map(overrides.map((o) => [o.moduleId, o]));

    const subscription = await prisma.companySubscription.findUnique({
      where: { companyId },
      include: {
        plan: {
          include: {
            planModules: true,
          },
        },
      },
    });

    const planModuleMap = new Map(
      subscription?.plan.planModules.map((pm) => [pm.moduleId, pm.enabled]) || []
    );

    return modules.map((m) => {
      const override = overrideMap.get(m.id);
      if (override) {
        return {
          id: m.id,
          code: m.code,
          name: m.name,
          description: m.description,
          category: m.category,
          enabled: override.enabled,
          source: 'OVERRIDE',
          overrideReason: override.reason,
        };
      }

      const enabledFromPlan = !!planModuleMap.get(m.id);
      return {
        id: m.id,
        code: m.code,
        name: m.name,
        description: m.description,
        category: m.category,
        enabled: enabledFromPlan,
        source: 'PLAN',
        overrideReason: null,
      };
    });
  }

  /**
   * Sets or updates a company-level module override
   */
  static async setModuleOverride(params: {
    companyId: string;
    moduleId: string;
    enabled: boolean;
    reason?: string;
    actorUserId?: string;
    ipAddress?: string;
  }): Promise<void> {
    const company = await prisma.company.findUnique({ where: { id: params.companyId } });
    if (!company) {
      throw AppError.notFound('Company not found.', 'COMPANY_NOT_FOUND');
    }

    const moduleRecord = await prisma.module.findUnique({ where: { id: params.moduleId } });
    if (!moduleRecord) {
      throw AppError.notFound('Module not found.', 'MODULE_NOT_FOUND');
    }

    await prisma.companyModuleOverride.upsert({
      where: {
        companyId_moduleId: {
          companyId: params.companyId,
          moduleId: params.moduleId,
        },
      },
      update: {
        enabled: params.enabled,
        reason: params.reason,
      },
      create: {
        companyId: params.companyId,
        moduleId: params.moduleId,
        enabled: params.enabled,
        reason: params.reason,
      },
    });

    await AuditService.log({
      companyId: params.companyId,
      userId: params.actorUserId,
      event: AuditEvents.MODULE_OVERRIDE_SET,
      details: {
        companyCode: company.companyCode,
        moduleCode: moduleRecord.code,
        enabled: params.enabled,
        reason: params.reason,
      },
      ipAddress: params.ipAddress,
    });
  }

  /**
   * Removes a company-level module override, reverting entitlement resolution back to the Plan
   */
  static async removeModuleOverride(params: {
    companyId: string;
    moduleId: string;
    actorUserId?: string;
    ipAddress?: string;
  }): Promise<void> {
    const company = await prisma.company.findUnique({ where: { id: params.companyId } });
    if (!company) {
      throw AppError.notFound('Company not found.', 'COMPANY_NOT_FOUND');
    }

    const moduleRecord = await prisma.module.findUnique({ where: { id: params.moduleId } });
    if (!moduleRecord) {
      throw AppError.notFound('Module not found.', 'MODULE_NOT_FOUND');
    }

    await prisma.companyModuleOverride.deleteMany({
      where: {
        companyId: params.companyId,
        moduleId: params.moduleId,
      },
    });

    await AuditService.log({
      companyId: params.companyId,
      userId: params.actorUserId,
      event: AuditEvents.MODULE_OVERRIDE_REMOVED,
      details: {
        companyCode: company.companyCode,
        moduleCode: moduleRecord.code,
      },
      ipAddress: params.ipAddress,
    });
  }

  /**
   * Assigns or changes a company's subscription plan
   */
  static async assignPlan(params: {
    companyId: string;
    planId: string;
    actorUserId?: string;
    ipAddress?: string;
  }): Promise<void> {
    const company = await prisma.company.findUnique({ where: { id: params.companyId } });
    if (!company) {
      throw AppError.notFound('Company not found.', 'COMPANY_NOT_FOUND');
    }

    const plan = await prisma.plan.findUnique({ where: { id: params.planId } });
    if (!plan) {
      throw AppError.notFound('Plan not found.', 'PLAN_NOT_FOUND');
    }

    await prisma.companySubscription.upsert({
      where: { companyId: params.companyId },
      update: {
        planId: params.planId,
        status: 'ACTIVE',
      },
      create: {
        companyId: params.companyId,
        planId: params.planId,
        status: 'ACTIVE',
      },
    });

    await AuditService.log({
      companyId: params.companyId,
      userId: params.actorUserId,
      event: AuditEvents.PLAN_ASSIGNED,
      details: {
        companyCode: company.companyCode,
        planCode: plan.code,
        planName: plan.name,
      },
      ipAddress: params.ipAddress,
    });
  }

  /**
   * Updates company active/inactive status with audit logging
   */
  static async setCompanyStatus(params: {
    companyId: string;
    status: 'ACTIVE' | 'INACTIVE';
    actorUserId?: string;
    ipAddress?: string;
  }): Promise<void> {
    const company = await prisma.company.findUnique({ where: { id: params.companyId } });
    if (!company) {
      throw AppError.notFound('Company not found.', 'COMPANY_NOT_FOUND');
    }

    await prisma.company.update({
      where: { id: params.companyId },
      data: { status: params.status },
    });

    const event =
      params.status === 'ACTIVE'
        ? AuditEvents.COMPANY_ACTIVATED
        : AuditEvents.COMPANY_DEACTIVATED;

    await AuditService.log({
      companyId: params.companyId,
      userId: params.actorUserId,
      event,
      details: {
        companyCode: company.companyCode,
        previousStatus: company.status,
        newStatus: params.status,
      },
      ipAddress: params.ipAddress,
    });
  }
}

