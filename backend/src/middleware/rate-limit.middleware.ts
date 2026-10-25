import { RequestHandler } from 'express';
import { SecurityRateLimitService } from '../services/security-rate-limit.service';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { ResponseFormatter } from '../utils/api-response';

const isTest = process.env.NODE_ENV === 'test';

// The Render client-IP middleware sets req.ip from Cloudflare's edge-owned header.
// Do not use X-Forwarded-For or a raw IPv6 address as a limiter key.
const clientIpKey = (req: import('express').Request): string =>
  ipKeyGenerator(req.ip || req.socket.remoteAddress || 'unknown', 56);

export const loginLimiter = rateLimit({
  keyGenerator: clientIpKey,
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isTest ? 1000 : 20, // 20 attempts per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    ResponseFormatter.error(
      res,
      'Too many login attempts. Please try again after 15 minutes.',
      429,
      'RATE_LIMIT_EXCEEDED'
    );
  },
});

export const registerLimiter = rateLimit({
  keyGenerator: clientIpKey,
  windowMs: 60 * 60 * 1000, // 1 hour
  max: isTest ? 1000 : 15, // 15 company registrations per hour
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    ResponseFormatter.error(
      res,
      'Too many registration attempts. Please try again later.',
      429,
      'RATE_LIMIT_EXCEEDED'
    );
  },
});

export const activationLimiter: RequestHandler = async (req, res, next) => {
  try {
    const windowMs = 15 * 60 * 1000;
    const globalAllowed = await SecurityRateLimitService.attempt('activation-global', 'all', isTest ? 10000 : 300, windowMs);
    const ipAllowed = await SecurityRateLimitService.attempt('activation-ip', req.ip || req.socket.remoteAddress || 'unknown', isTest ? 1000 : 30, windowMs);
    if (!globalAllowed || !ipAllowed) {
      ResponseFormatter.error(res, 'Too many activation attempts. Please try again later.', 429, 'RATE_LIMIT_EXCEEDED');
      return;
    }
    next();
  } catch {
    // Fail closed if shared durable storage is unavailable.
    ResponseFormatter.error(res, 'Activation service is temporarily unavailable.', 503, 'ACTIVATION_SERVICE_UNAVAILABLE');
  }
};

export const refreshLimiter = rateLimit({
  keyGenerator: clientIpKey,
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isTest ? 1000 : 60, // 60 token refresh requests per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    ResponseFormatter.error(
      res,
      'Too many token refresh attempts. Please try again later.',
      429,
      'RATE_LIMIT_EXCEEDED'
    );
  },
});

