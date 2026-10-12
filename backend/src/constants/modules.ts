export interface ModuleDefinition {
  code: string;
  name: string;
  description: string;
  category: 'CORE' | 'COMMERCIAL' | 'LOGISTICS' | 'FINANCE' | 'ADMIN';
}

export const INITIAL_MODULES: ModuleDefinition[] = [
  {
    code: 'dashboard',
    name: 'Dashboard',
    description: 'Executive overview, KPI tracking and operational metrics',
    category: 'CORE',
  },
  {
    code: 'customers',
    name: 'Customers',
    description: 'Customer directory, client profiles, and billing relationships',
    category: 'COMMERCIAL',
  },
  {
    code: 'suppliers',
    name: 'Suppliers',
    description: 'Vendor directory, procurement contracts, and trade partners',
    category: 'COMMERCIAL',
  },
  {
    code: 'sales',
    name: 'Sales',
    description: 'Sales quotes, customer sales orders, and fulfillment dispatch',
    category: 'COMMERCIAL',
  },
  {
    code: 'purchases',
    name: 'Purchases',
    description: 'Purchase orders, inward goods receipts, and vendor procurement',
    category: 'COMMERCIAL',
  },
  {
    code: 'invoices',
    name: 'Invoices',
    description: 'Accounts receivable, tax invoicing, and billing schedules',
    category: 'FINANCE',
  },
  {
    code: 'payments',
    name: 'Payments',
    description: 'Inward client collections, outward disbursements, and reconciliation',
    category: 'FINANCE',
  },
  {
    code: 'expenses',
    name: 'Expenses',
    description: 'Operational expenditure tracking, vouchers, and petty cash',
    category: 'FINANCE',
  },
  {
    code: 'products',
    name: 'Products',
    description: 'Product master catalog, SKU definitions, and price lists',
    category: 'LOGISTICS',
  },
  {
    code: 'inventory',
    name: 'Inventory',
    description: 'Warehouse stock control, safety thresholds, and reorder levels',
    category: 'LOGISTICS',
  },
  {
    code: 'stock_movement',
    name: 'Stock Movement',
    description: 'Inter-warehouse transfers, bin tracking, and stock adjustments',
    category: 'LOGISTICS',
  },
  {
    code: 'accounts',
    name: 'Accounts',
    description: 'General ledger, chart of accounts, and financial journals',
    category: 'FINANCE',
  },
  {
    code: 'reports',
    name: 'Reports',
    description: 'Financial statements, tax filings (GST/VAT), and business analytics',
    category: 'FINANCE',
  },
  {
    code: 'users',
    name: 'Users',
    description: 'User management, team invitations, and credential administration',
    category: 'ADMIN',
  },
  {
    code: 'roles_permissions',
    name: 'Roles & Permissions',
    description: 'Role-based access control (RBAC) and security permissions matrix',
    category: 'ADMIN',
  },
  {
    code: 'settings',
    name: 'Settings',
    description: 'Company organization preferences, currency, and tax configurations',
    category: 'ADMIN',
  },
];

export interface PlanDefinition {
  code: string;
  name: string;
  description: string;
  moduleCodes: string[];
}

export const INITIAL_PLANS: PlanDefinition[] = [
  {
    code: 'STARTER',
    name: 'Starter Plan',
    description: 'Essential billing, customer management, and core administrative controls for small enterprises.',
    moduleCodes: [
      'dashboard',
      'customers',
      'invoices',
      'payments',
      'expenses',
      'users',
      'settings',
    ],
  },
  {
    code: 'PROFESSIONAL',
    name: 'Professional Plan',
    description: 'Comprehensive commercial operations with inventory management, procurement, and reports.',
    moduleCodes: [
      'dashboard',
      'customers',
      'suppliers',
      'sales',
      'purchases',
      'invoices',
      'payments',
      'expenses',
      'products',
      'inventory',
      'reports',
      'users',
      'roles_permissions',
      'settings',
    ],
  },
  {
    code: 'ENTERPRISE',
    name: 'Enterprise Plan',
    description: 'Complete Jaazex ERP suite with advanced stock movement, general ledger accounts, and all modules.',
    moduleCodes: [
      'dashboard',
      'customers',
      'suppliers',
      'sales',
      'purchases',
      'invoices',
      'payments',
      'expenses',
      'products',
      'inventory',
      'stock_movement',
      'accounts',
      'reports',
      'users',
      'roles_permissions',
      'settings',
    ],
  },
];

