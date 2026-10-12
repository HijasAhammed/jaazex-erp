import { Router } from 'express';
import v1Routes from './v1';

const router = Router();

// Mount API version prefixes
router.use('/v1', v1Routes);

export default router;

