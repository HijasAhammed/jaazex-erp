import { prisma } from '../config/database';
import { logger } from '../config/logger';
import { Roles } from '../constants/roles';
import { INITIAL_PERMISSIONS, Permissions } from '../constants/permissions';
import { INITIAL_MODULES, INITIAL_PLANS } from '../constants/modules';

export class SeedService {
  /**
   * Ensures the initial roles, permissions, and role-permission mappings are seeded idempotently.
   */
  static async seedRolesAndPermissions(): Promise<void> {
    try {
      // 1. Seed Permissions
      for (const perm of INITIAL_PERMISSIONS) {
        await prisma.permission.upsert({
          where: { name: perm.name },
          update: { description: perm.description, module: perm.module },
          create: {
            name: perm.name,
            module: perm.module,
            description: perm.description,
          },
        });
      }

      // Fetch all permissions for mapping
      const allPermissions = await prisma.permission.findMany();
      const permMap = new Map(allPermissions.map((p) => [p.name, p.id]));

      // 2. Define Roles and their associated permissions
      const roleDefinitions = [
        {
          name: Roles.SUPER_ADMIN,
          description: 'Global System Administrator with full access across all platform operations',
          permissions: allPermissions.map((p) => p.name),
        },
        {
          name: Roles.COMPANY_ADMIN,
          description: 'Company Administrator with full control within the tenant',
          permissions: [
            Permissions.USERS_READ,
            Permissions.USERS_CREATE,
            Permissions.USERS_UPDATE,
            Permissions.USERS_DELETE,
            Permissions.CUSTOMERS_READ,
            Permissions.CUSTOMERS_CREATE,
            Permissions.CUSTOMERS_UPDATE,
            Permissions.CUSTOMERS_DELETE,
            Permissions.SUPPLIERS_READ,
            Permissions.SUPPLIERS_CREATE,
            Permissions.SUPPLIERS_UPDATE,
            Permissions.SUPPLIERS_DELETE,
            Permissions.PRODUCTS_READ,
            Permissions.PRODUCTS_CREATE,
            Permissions.PRODUCTS_UPDATE,
            Permissions.PRODUCTS_DELETE,
            Permissions.CATEGORIES_READ,
            Permissions.CATEGORIES_CREATE,
            Permissions.CATEGORIES_UPDATE,
            Permissions.CATEGORIES_DELETE,
            Permissions.UNITS_READ,
            Permissions.UNITS_CREATE,
            Permissions.UNITS_UPDATE,
            Permissions.UNITS_DELETE,
            Permissions.INVENTORY_READ,
            Permissions.INVENTORY_CREATE,
            Permissions.INVENTORY_UPDATE,
            Permissions.INVENTORY_DELETE,
            Permissions.INVENTORY_ADJUST,
            Permissions.INVENTORY_TRANSFER,
            Permissions.WAREHOUSES_READ,
            Permissions.WAREHOUSES_CREATE,
            Permissions.WAREHOUSES_UPDATE,
            Permissions.WAREHOUSES_DELETE,
            Permissions.STOCK_MOVEMENTS_READ,
            Permissions.INVOICES_READ,
            Permissions.INVOICES_CREATE,
            Permissions.INVOICES_UPDATE,
            Permissions.INVOICES_DELETE,
            Permissions.REPORTS_READ,
            Permissions.SETTINGS_MANAGE,
            Permissions.SALES_READ,
            Permissions.SALES_CREATE,
            Permissions.SALES_UPDATE,
            Permissions.SALES_DELETE,
            Permissions.PAYMENTS_READ,
            Permissions.PAYMENTS_CREATE,
            Permissions.PAYMENTS_UPDATE,
            Permissions.PAYMENTS_DELETE,
            Permissions.TAX_READ,
            Permissions.TAX_CALCULATE,
            Permissions.TAX_MANAGE,
            // Phase 4D-1: Purchase Orders
            Permissions.PURCHASE_ORDERS_READ,
            Permissions.PURCHASE_ORDERS_CREATE,
            Permissions.PURCHASE_ORDERS_UPDATE,
            Permissions.PURCHASE_ORDERS_CONFIRM,
            Permissions.PURCHASE_ORDERS_CANCEL,
          ],
        },
        {
          name: Roles.MANAGER,
          description: 'Department Manager with operational management permissions',
          permissions: [
            Permissions.USERS_READ,
            Permissions.CUSTOMERS_READ,
            Permissions.CUSTOMERS_CREATE,
            Permissions.CUSTOMERS_UPDATE,
            Permissions.SUPPLIERS_READ,
            Permissions.SUPPLIERS_CREATE,
            Permissions.SUPPLIERS_UPDATE,
            Permissions.PRODUCTS_READ,
            Permissions.PRODUCTS_CREATE,
            Permissions.PRODUCTS_UPDATE,
            Permissions.CATEGORIES_READ,
            Permissions.CATEGORIES_CREATE,
            Permissions.CATEGORIES_UPDATE,
            Permissions.UNITS_READ,
            Permissions.UNITS_CREATE,
            Permissions.UNITS_UPDATE,
            Permissions.INVENTORY_READ,
            Permissions.INVENTORY_CREATE,
            Permissions.INVENTORY_UPDATE,
            Permissions.INVENTORY_ADJUST,
            Permissions.INVENTORY_TRANSFER,
            Permissions.WAREHOUSES_READ,
            Permissions.WAREHOUSES_CREATE,
            Permissions.WAREHOUSES_UPDATE,
            Permissions.STOCK_MOVEMENTS_READ,
            Permissions.INVOICES_READ,
            Permissions.INVOICES_CREATE,
            Permissions.INVOICES_UPDATE,
            Permissions.REPORTS_READ,
            Permissions.SALES_READ,
            Permissions.SALES_CREATE,
            Permissions.SALES_UPDATE,
            Permissions.PAYMENTS_READ,
            Permissions.PAYMENTS_CREATE,
            Permissions.TAX_READ,
            Permissions.TAX_CALCULATE,
            // Phase 4D-1: Purchase Orders
            Permissions.PURCHASE_ORDERS_READ,
            Permissions.PURCHASE_ORDERS_CREATE,
            Permissions.PURCHASE_ORDERS_UPDATE,
            Permissions.PURCHASE_ORDERS_CONFIRM,
            Permissions.PURCHASE_ORDERS_CANCEL,
          ],
        },
        {
          name: Roles.EMPLOYEE,
          description: 'Standard Employee with operational read access',
          permissions: [
            Permissions.USERS_READ,
            Permissions.CUSTOMERS_READ,
            Permissions.SUPPLIERS_READ,
            Permissions.PRODUCTS_READ,
            Permissions.CATEGORIES_READ,
            Permissions.UNITS_READ,
            Permissions.INVENTORY_READ,
            Permissions.WAREHOUSES_READ,
            Permissions.STOCK_MOVEMENTS_READ,
            Permissions.INVOICES_READ,
            Permissions.SALES_READ,
            Permissions.PAYMENTS_READ,
            // Phase 4D-1: Purchase Orders (read only)
            Permissions.PURCHASE_ORDERS_READ,
          ],
        },
      ];

      // 3. Upsert Roles & Role Permissions
      for (const rDef of roleDefinitions) {
        const role = await prisma.role.upsert({
          where: { name: rDef.name },
          update: { description: rDef.description },
          create: {
            name: rDef.name,
            description: rDef.description,
            isSystem: true,
          },
        });

        // Link Permissions
        for (const permName of rDef.permissions) {
          const permId = permMap.get(permName);
          if (permId) {
            await prisma.rolePermission.upsert({
              where: {
                roleId_permissionId: {
                  roleId: role.id,
                  permissionId: permId,
                },
              },
              update: {},
              create: {
                roleId: role.id,
                permissionId: permId,
              },
            });
          }
        }
      }

      logger.info('Roles and permissions seeded/verified successfully.');
    } catch (err) {
      logger.error('Failed to seed roles and permissions', { error: err });
      throw err;
    }
  }

  /**
   * Phase 4A: Seeds 16 ERP modules, default subscription plans, plan-module mappings,
   * assigns Enterprise subscription to any unassigned existing companies,
   * without creating privileged users.
   */
  static async seedModulesAndPlans(): Promise<void> {
    try {
      // 1. Seed 16 initial ERP Modules
      for (const mod of INITIAL_MODULES) {
        await prisma.module.upsert({
          where: { code: mod.code },
          update: {
            name: mod.name,
            description: mod.description,
            category: mod.category,
          },
          create: {
            code: mod.code,
            name: mod.name,
            description: mod.description,
            category: mod.category,
            isActive: true,
          },
        });
      }

      const allModules = await prisma.module.findMany();
      const moduleMap = new Map(allModules.map((m) => [m.code, m.id]));

      // 2. Seed Plans and Plan-Module Mappings
      for (const pDef of INITIAL_PLANS) {
        const plan = await prisma.plan.upsert({
          where: { code: pDef.code },
          update: {
            name: pDef.name,
            description: pDef.description,
          },
          create: {
            code: pDef.code,
            name: pDef.name,
            description: pDef.description,
            isActive: true,
          },
        });

        // Link modules to plan
        for (const mCode of pDef.moduleCodes) {
          const moduleId = moduleMap.get(mCode);
          if (moduleId) {
            await prisma.planModule.upsert({
              where: {
                planId_moduleId: {
                  planId: plan.id,
                  moduleId,
                },
              },
              update: { enabled: true },
              create: {
                planId: plan.id,
                moduleId,
                enabled: true,
              },
            });
          }
        }
      }

      // Privileged users are never created by application seeding.
      // Initial owner creation requires the explicit one-time bootstrap CLI.

      logger.info('Reference modules and plans seeded successfully.');
    } catch (err) {
      logger.error('Failed to seed SaaS modules and plans', { error: err });
      throw err;
    }
  }

  /**
   * Explicit reference-data seeding helper for operators and isolated test suites
   */
  static async seedAll(): Promise<void> {
    await this.seedRolesAndPermissions();
    await this.seedModulesAndPlans();
  }
}
