import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { Roles } from '../../constants/roles';
import { SuperAdminController } from '../../controllers/super-admin.controller';

const router = Router();

// Strictly protect all Super Admin routes: require verified JWT + SUPER_ADMIN role
router.use(requireAuth);
router.use(requireRole(Roles.SUPER_ADMIN));

// Platform Overview & KPIs
router.get('/stats', SuperAdminController.getPlatformStats);

// Tenant Companies Management
router.get('/companies', SuperAdminController.listCompanies);
router.get('/companies/:id', SuperAdminController.getCompanyDetail);
router.patch('/companies/:id/status', SuperAdminController.updateCompanyStatus);
router.post('/companies/:id/plan', SuperAdminController.assignCompanyPlan);

// Company Module Entitlements & Overrides
router.get('/companies/:id/modules', SuperAdminController.getCompanyModules);
router.patch('/companies/:id/modules/:moduleId', SuperAdminController.updateCompanyModuleOverride);

// Subscription Plans Management
router.get('/plans', SuperAdminController.listPlans);
router.post('/plans', SuperAdminController.createPlan);
router.patch('/plans/:id', SuperAdminController.updatePlan);

// Master Modules Catalog
router.get('/modules', SuperAdminController.listModules);

// Platform Audit Logs
router.get('/audit-logs', SuperAdminController.listAuditLogs);

// Customer Activation Codes Management
router.get('/activation-codes', SuperAdminController.listActivationCodes);
router.post('/activation-codes', SuperAdminController.createActivationCode);
router.patch('/activation-codes/:id/revoke', SuperAdminController.revokeActivationCode);

export default router;

