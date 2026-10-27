export interface Customer {
  id: string;
  companyId: string;
  customerCode: string;
  name: string;
  legalName?: string | null;
  customerType: 'INDIVIDUAL' | 'BUSINESS';
  email?: string | null;
  phone?: string | null;
  alternatePhone?: string | null;
  website?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country: string;
  taxRegistrationNumber?: string | null;
  taxRegistrationType?: string | null;
  currency: string;
  creditLimit?: number | null;
  paymentTermsDays: number;
  notes?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Supplier {
  id: string;
  companyId: string;
  supplierCode: string;
  name: string;
  legalName?: string | null;
  supplierType: 'INDIVIDUAL' | 'BUSINESS';
  email?: string | null;
  phone?: string | null;
  alternatePhone?: string | null;
  website?: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country: string;
  taxRegistrationNumber?: string | null;
  taxRegistrationType?: string | null;
  currency: string;
  paymentTermsDays: number;
  notes?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCategory {
  id: string;
  companyId: string;
  code: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface UnitOfMeasure {
  id: string;
  companyId: string;
  code: string;
  name: string;
  symbol: string;
  description?: string | null;
  isActive: boolean;
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  companyId: string;
  sku: string;
  name: string;
  description?: string | null;
  categoryId: string;
  unitId: string;
  productType: 'GOODS' | 'SERVICE';
  barcode?: string | null;
  brand?: string | null;
  taxCategory?: string | null;
  defaultTaxRate?: number | string;
  purchasePrice: number | string;
  sellingPrice: number | string;
  currency: string;
  reorderLevel: number;
  isStockTracked: boolean;
  isActive: boolean;
  category?: ProductCategory;
  unit?: UnitOfMeasure;
  createdAt: string;
  updatedAt: string;
}

