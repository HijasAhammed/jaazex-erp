import { Router } from 'express';
import healthRoutes from './health.routes';

const router = Router();

// Mount V1 Subroutes
router.use('/health', healthRoutes);

export default router;
