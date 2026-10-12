import { Router } from 'express';
import { AuthController } from '../../controllers/auth.controller';
import { requireAuth } from '../../middleware/auth.middleware';
import {
  loginLimiter,
  registerLimiter,
  refreshLimiter,
  activationLimiter,
} from '../../middleware/rate-limit.middleware';

const router = Router();

// Public auth endpoints
router.post('/register', activationLimiter, registerLimiter, AuthController.register);
router.post('/login', loginLimiter, AuthController.login);
router.post('/logout', AuthController.logout);
router.post('/refresh', refreshLimiter, AuthController.refresh);
router.post('/verify-activation-code', activationLimiter, AuthController.verifyActivationCode);

// Authenticated session endpoint
router.get('/me', requireAuth, AuthController.getMe);

export default router;

