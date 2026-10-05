import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load .env file
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  API_PREFIX: z.string().default('/api/v1'),
  APP_NAME: z.string().default('Jaazex ERP API'),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev_access_secret_super_secure_32_characters_long'),
  JWT_ACCESS_EXPIRY: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev_refresh_secret_super_secure_32_characters_long'),
  JWT_REFRESH_EXPIRY: z.string().default('7d'),
  ACTIVATION_CODE_SALT: z.string().default('dev_activation_salt_key_jaazex'),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('debug'),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Environment validation failed:', parsedEnv.error.format());
  throw new Error('Invalid environment variables. Check .env configuration.');
}

export const env = parsedEnv.data;
export type Env = z.infer<typeof envSchema>;
