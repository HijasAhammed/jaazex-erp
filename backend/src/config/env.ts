import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
import { secureSecret, securitySchema } from './security';

// Isolated development must never fill missing settings from the original .env.
if (process.env.JAAZEX_ISOLATED_DEV === 'true') {
  const { validateDevelopmentConfig } = require('../../scripts/isolated-dev-config.cjs');
  validateDevelopmentConfig(process.env, process.env.JAAZEX_DEV_MODE);
} else if (process.env.NODE_ENV !== 'production' && process.env.RENDER !== 'true') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

if (process.env.RENDER === 'true' && process.env.NODE_ENV !== 'production') {
  throw new Error('Hosted runtime requires NODE_ENV=production.');
}

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  HOST: z.enum(['127.0.0.1', '0.0.0.0', '::1']).default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PREFIX: z.string().default('/api/v1'),
  APP_NAME: z.string().default('Jaazex ERP API'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  TRUST_PROXY_POLICY: z.enum(['disabled', 'verified-single-hop']).default('disabled'),
  DATABASE_URL: z.string().url().refine((value) => !/[<>]/.test(value), 'Configure a real database URL locally.'),
  JWT_ACCESS_SECRET: secureSecret,
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_SECRET: secureSecret,
  JWT_REFRESH_EXPIRY: z.string().default('7d'),
  ACTIVATION_CODE_SALT: secureSecret,
  // Historical salt may be weak. It is usable only through the immutable DB policy.
  ACTIVATION_LEGACY_SALT: z.string().min(1).optional(),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('debug'),
});

const parsedEnv = envSchema.and(securitySchema).safeParse(process.env);

if (!parsedEnv.success) {
  console.error('Invalid environment fields:', parsedEnv.error.issues.map((issue) => issue.path.join('.') || 'security configuration'));
  throw new Error('Invalid environment variables. Check .env configuration.');
}

export const env = parsedEnv.data;
export type Env = z.infer<typeof envSchema>;
