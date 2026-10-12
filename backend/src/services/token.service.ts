import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../config/env';
import { AccessTokenPayload, RefreshTokenPayload, AuthTokens } from '../types';
import { AppError } from '../utils/app-error';

export class TokenService {
  /**
   * Hashes a raw token string (e.g. refresh token) using SHA-256 for safe database storage.
   */
  static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Generates a pair of access and refresh tokens
   */
  static generateAuthTokens(
    userId: string,
    companyId: string,
    role: string,
    familyId?: string
  ): { tokens: AuthTokens; tokenHash: string; familyId: string; expiresAt: Date } {
    const activeFamilyId = familyId || crypto.randomUUID();

    const accessPayload: AccessTokenPayload = {
      sub: userId,
      userId,
      companyId,
      role,
      jti: crypto.randomUUID(),
      tokenType: 'access',
    };

    const accessToken = jwt.sign(accessPayload, env.JWT_ACCESS_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRY as jwt.SignOptions['expiresIn'],
    });

    const refreshPayload: RefreshTokenPayload = {
      sub: userId,
      userId,
      companyId,
      familyId: activeFamilyId,
      jti: crypto.randomUUID(),
      tokenType: 'refresh',
    };

    const refreshToken = jwt.sign(refreshPayload, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRY as jwt.SignOptions['expiresIn'],
    });

    // Compute expiration date for database storage
    const decoded = jwt.decode(refreshToken) as { exp?: number };
    const expiresAt = decoded?.exp
      ? new Date(decoded.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const tokenHash = this.hashToken(refreshToken);

    return {
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: env.JWT_ACCESS_EXPIRY,
      },
      tokenHash,
      familyId: activeFamilyId,
      expiresAt,
    };
  }

  /**
   * Verifies an access token and returns its decoded payload
   */
  static verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
      if (decoded.tokenType !== 'access') {
        throw AppError.unauthorized('Invalid token type', 'INVALID_TOKEN_TYPE');
      }
      return decoded;
    } catch (error: unknown) {
      if (error instanceof AppError) throw error;
      if (error instanceof jwt.TokenExpiredError) {
        throw AppError.unauthorized('Access token has expired', 'TOKEN_EXPIRED');
      }
      throw AppError.unauthorized('Invalid access token', 'INVALID_TOKEN');
    }
  }

  /**
   * Verifies a refresh token and returns its decoded payload
   */
  static verifyRefreshToken(token: string): RefreshTokenPayload {
    try {
      const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
      if (decoded.tokenType !== 'refresh') {
        throw AppError.unauthorized('Invalid token type', 'INVALID_TOKEN_TYPE');
      }
      return decoded;
    } catch (error: unknown) {
      if (error instanceof AppError) throw error;
      if (error instanceof jwt.TokenExpiredError) {
        throw AppError.unauthorized('Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
      }
      throw AppError.unauthorized('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }
  }
}
