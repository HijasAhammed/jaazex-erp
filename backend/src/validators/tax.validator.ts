import { z } from 'zod';

export const updateTaxConfigSchema = z.object({
  taxRegime: z.enum(['GST', 'VAT', 'NONE']).optional(),
  state: z.string().max(100).optional().nullable(),
  gstin: z.string().max(20).optional().nullable(),
  trn: z.string().max(20).optional().nullable(),
  taxRegistrationType: z.string().max(50).optional().nullable(),
  taxRegistrationStatus: z.enum(['ACTIVE', 'INACTIVE', 'PENDING']).optional(),
  taxInclusivePricing: z.boolean().optional(),
  defaultTaxCategory: z.string().max(50).optional().nullable(),
  isRegistered: z.boolean().optional(),
});

export const createTaxCategorySchema = z.object({
  code: z.string().min(2).max(50),
  name: z.string().min(2).max(100),
  taxRegime: z.enum(['GST', 'VAT']),
  rate: z.number().min(0).max(100),
  description: z.string().max(500).optional().nullable(),
});

export const calculateTaxSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  pricingMode: z.enum(['TAX_EXCLUSIVE', 'TAX_INCLUSIVE']).optional(),
  lines: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product ID'),
        quantity: z.number().positive('Quantity must be positive'),
        unitPrice: z.number().min(0, 'Unit price cannot be negative'),
        discountAmount: z.number().min(0).optional().default(0),
      })
    )
    .min(1, 'At least one line item required'),
});

export type UpdateTaxConfigInput = z.infer<typeof updateTaxConfigSchema>;
export type CreateTaxCategoryInput = z.infer<typeof createTaxCategorySchema>;
export type CalculateTaxInput = z.infer<typeof calculateTaxSchema>;

