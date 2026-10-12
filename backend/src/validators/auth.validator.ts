import { z } from 'zod';

const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const activationCodeRegex = /^JZX-ERP-(?:[A-Z0-9]{4,5}-[A-Z0-9]{4}|(?:[0-9A-F]{8}-){3}[0-9A-F]{8})$/i;

export const registerSchema = z.object({
  companyName: z
    .string({ required_error: 'Company name is required' })
    .trim()
    .min(2, 'Company name must be at least 2 characters')
    .max(100, 'Company name must not exceed 100 characters'),
  country: z
    .string({ required_error: 'Country is required' })
    .trim()
    .transform((val) => val.toUpperCase())
    .pipe(z.enum(['INDIA', 'UAE'], { errorMap: () => ({ message: 'Country must be INDIA or UAE' }) })),
  fullName: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must not exceed 100 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Invalid email address format'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters long')
    .regex(
      passwordRegex,
      'Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character'
    ),
  activationCode: z.string({ required_error: 'Activation code is required' }).trim().regex(activationCodeRegex, 'Activation code is unavailable.'),
});

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Invalid email address format'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z
    .string({ required_error: 'Refresh token is required' })
    .min(1, 'Refresh token cannot be empty'),
});

export const verifyActivationCodeSchema = z.object({
  code: z
    .string({ required_error: 'Activation code is required' })
    .trim()
    .regex(activationCodeRegex, 'Activation code is unavailable.'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type VerifyActivationCodeInput = z.infer<typeof verifyActivationCodeSchema>;

