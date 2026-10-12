import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { ActivationCodeService } from '../services/activation-code.service';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  verifyActivationCodeSchema,
} from '../validators/auth.validator';
import { ResponseFormatter } from '../utils/api-response';
import { AppError } from '../utils/app-error';

export class AuthController {
  /**
   * POST /api/v1/auth/register
   * Registers a new tenant company and creates the initial COMPANY_ADMIN user
   */
  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = registerSchema.parse(req.body);
      const result = await AuthService.register(
        validated,
        req.ip,
        req.headers['user-agent']
      );

      ResponseFormatter.success(
        res,
        result,
        'Company and administrator registered successfully.',
        201
      );
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/auth/login
   * Authenticates user credentials and issues token pair
   */
  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = loginSchema.parse(req.body);
      const result = await AuthService.login(
        validated,
        req.ip,
        req.headers['user-agent']
      );

      ResponseFormatter.success(res, result, 'Login successful.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/auth/logout
   * Revokes refresh token and logs out current session
   */
  static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.body?.refreshToken as string | undefined;
      const userId = req.user?.id;
      const companyId = req.company?.id;

      await AuthService.logout(
        refreshToken,
        userId,
        companyId,
        req.ip,
        req.headers['user-agent']
      );

      ResponseFormatter.success(res, null, 'Logged out successfully.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/auth/refresh
   * Exchanges a valid refresh token for a rotated token pair
   */
  static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = refreshTokenSchema.parse(req.body);
      const tokens = await AuthService.refresh(
        validated.refreshToken,
        req.ip,
        req.headers['user-agent']
      );

      ResponseFormatter.success(res, { tokens }, 'Tokens refreshed successfully.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/auth/me
   * Returns current authenticated user and company profile
   */
  static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw AppError.unauthorized('Not authenticated.');
      }

      const data = await AuthService.getMe(req.user.id);
      ResponseFormatter.success(res, data, 'Current profile retrieved.');
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/auth/verify-activation-code
   * Validates activation code before company onboarding
   */
  static async verifyActivationCode(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = verifyActivationCodeSchema.safeParse(req.body);
      if (!parsed.success) {
        ResponseFormatter.error(res, 'Activation code is unavailable.', 400, 'INVALID_ACTIVATION_CODE');
        return;
      }
      const validated = parsed.data;
      const result = await ActivationCodeService.verifyCode(validated.code);

      if (!result.valid) {
        ResponseFormatter.error(res, result.message, 400, 'INVALID_ACTIVATION_CODE');
        return;
      }

      ResponseFormatter.success(
        res,
        { valid: true, message: result.message },
        'Activation code is valid.'
      );
    } catch (error) {
      next(error);
    }
  }
}

