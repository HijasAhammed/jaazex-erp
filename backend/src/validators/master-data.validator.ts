import { z } from 'zod';

export const createCustomerSchema = z.object({
  customerCode: z.string().trim().optional(),
  name: z.string().trim().min(1, 'Customer name is required'),
  legalName: z.string().trim().optional().nullable(),
  customerType: z.enum(['INDIVIDUAL', 'BUSINESS']).optional().default('BUSINESS'),
  email: z.string().trim().email('Invalid email address').optional().nullable().or(z.literal('')),
  phone: z.string().trim().optional().nullable(),
  alternatePhone: z.string().trim().optional().nullable(),
  website: z.string().trim().optional().nullable(),
  billingAddress: z.string().trim().optional().nullable(),
  shippingAddress: z.string().trim().optional().nullable(),
  city: z.string().trim().optional().nullable(),
  state: z.string().trim().optional().nullable(),
  postalCode: z.string().trim().optional().nullable(),
  country: z.string().trim().optional(),
  taxRegistrationNumber: z.string().trim().optional().nullable(),
  taxRegistrationType: z.string().trim().optional().nullable(),
  currency: z.string().trim().optional(),
  creditLimit: z.number().min(0, 'Credit limit cannot be negative').optional().nullable(),
  paymentTermsDays: z.number().int().min(0, 'Payment terms days cannot be negative').optional().default(30),
  notes: z.string().trim().optional().nullable(),
});

export const updateCustomerSchema = createCustomerSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createSupplierSchema = z.object({
  supplierCode: z.string().trim().optional(),
  name: z.string().trim().min(1, 'Supplier name is required'),
  legalName: z.string().trim().optional().nullable(),
  supplierType: z.enum(['INDIVIDUAL', 'BUSINESS']).optional().default('BUSINESS'),
  email: z.string().trim().email('Invalid email address').optional().nullable().or(z.literal('')),
  phone: z.string().trim().optional().nullable(),
  alternatePhone: z.string().trim().optional().nullable(),
  website: z.string().trim().optional().nullable(),
  billingAddress: z.string().trim().optional().nullable(),
  shippingAddress: z.string().trim().optional().nullable(),
  city: z.string().trim().optional().nullable(),
  state: z.string().trim().optional().nullable(),
  postalCode: z.string().trim().optional().nullable(),
  country: z.string().trim().optional(),
  taxRegistrationNumber: z.string().trim().optional().nullable(),
  taxRegistrationType: z.string().trim().optional().nullable(),
  currency: z.string().trim().optional(),
  paymentTermsDays: z.number().int().min(0, 'Payment terms days cannot be negative').optional().default(30),
  notes: z.string().trim().optional().nullable(),
});

export const updateSupplierSchema = createSupplierSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createCategorySchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(1, 'Category name is required'),
  description: z.string().trim().optional().nullable(),
});

export const updateCategorySchema = createCategorySchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createUnitSchema = z.object({
  code: z.string().trim().min(1, 'Unit code is required'),
  name: z.string().trim().min(1, 'Unit name is required'),
  symbol: z.string().trim().min(1, 'Unit symbol is required'),
  description: z.string().trim().optional().nullable(),
});

export const updateUnitSchema = createUnitSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const createProductSchema = z.object({
  sku: z.string().trim().optional(),
  name: z.string().trim().min(1, 'Product name is required'),
  description: z.string().trim().optional().nullable(),
  categoryId: z.string().trim().min(1, 'Category is required'),
  unitId: z.string().trim().min(1, 'Unit of measure is required'),
  productType: z.enum(['GOODS', 'SERVICE']).optional().default('GOODS'),
  barcode: z.string().trim().optional().nullable(),
  brand: z.string().trim().optional().nullable(),
  taxCategory: z.string().trim().max(64).optional(),
  defaultTaxRate: z.number().finite().min(0).max(100).optional(),
  purchasePrice: z.number().min(0, 'Purchase price cannot be negative').optional().default(0),
  sellingPrice: z.number().min(0, 'Selling price cannot be negative').optional().default(0),
  currency: z.string().trim().optional(),
  reorderLevel: z.number().int().min(0, 'Reorder level cannot be negative').optional().default(0),
  isStockTracked: z.boolean().optional().default(true),
});

export const updateProductSchema = createProductSchema.partial().extend({
  isActive: z.boolean().optional(),
});

