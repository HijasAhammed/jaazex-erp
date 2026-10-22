import { z } from 'zod';

export const secureSecret = z.string().min(32).refine(
  (value) => !/(dev_|development|change.?me|replace|placeholder|example|your_|[<>])/i.test(value)
    && new Set(value).size >= 12,
  'Use an independently generated random secret of at least 32 characters.'
);

export const securitySchema = z.object({
  JWT_ACCESS_SECRET: secureSecret,
  JWT_REFRESH_SECRET: secureSecret,
  ACTIVATION_CODE_SALT: secureSecret,
}).refine((value) => new Set(Object.values(value)).size === 3, {
  message: 'Access, refresh and activation secrets must be different.',
});
