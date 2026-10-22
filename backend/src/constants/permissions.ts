export const Permissions = {
  // Accounting & General Ledger (Task 6A)
  ACCOUNTING_READ: 'accounting.read',
  ACCOUNTING_CREATE: 'accounting.create',
  ACCOUNTING_UPDATE: 'accounting.update',
  ACCOUNTING_POST: 'accounting.post',

  EXPENSES_READ: 'expenses.read',
  EXPENSES_CREATE: 'expenses.create',
  EXPENSES_UPDATE: 'expenses.update',
  SUPPLIER_PAYMENTS_READ: 'supplier_payments.read',
  SUPPLIER_PAYMENTS_CREATE: 'supplier_payments.create',
  SUPPLIER_INVOICES_READ: 'supplier_invoices.read',
  SUPPLIER_INVOICES_CREATE: 'supplier_invoices.create',
  SUPPLIER_INVOICES_FINALIZE: 'supplier_invoices.finalize',
  // Users module
  USERS_READ: 'users.read',
  USERS_CREATE: 'users.create',
  USERS_UPDATE: 'users.update',
  USERS_DELETE: 'users.delete',

  // Customers module
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_CREATE: 'customers.create',
  CUSTOMERS_UPDATE: 'customers.update',
  CUSTOMERS_DELETE: 'customers.delete',

  // Products module
  PRODUCTS_READ: 'products.read',
  PRODUCTS_CREATE: 'products.create',
  PRODUCTS_UPDATE: 'products.update',
  PRODUCTS_DELETE: 'products.delete',

  // Inventory module
  INVENTORY_READ: 'inventory.read',
  INVENTORY_CREATE: 'inventory.create',
  INVENTORY_UPDATE: 'inventory.update',
  INVENTORY_DELETE: 'inventory.delete',
  INVENTORY_ADJUST: 'inventory.adjust',
  INVENTORY_TRANSFER: 'inventory.transfer',

  // Warehouses module
  WAREHOUSES_READ: 'warehouses.read',
  WAREHOUSES_CREATE: 'warehouses.create',
  WAREHOUSES_UPDATE: 'warehouses.update',
  WAREHOUSES_DELETE: 'warehouses.delete',

  // Stock movements module
  STOCK_MOVEMENTS_READ: 'stock_movements.read',

  // Invoices module
  INVOICES_READ: 'invoices.read',
  INVOICES_CREATE: 'invoices.create',
  INVOICES_UPDATE: 'invoices.update',
  INVOICES_DELETE: 'invoices.delete',

  // Suppliers module
  SUPPLIERS_READ: 'suppliers.read',
  SUPPLIERS_CREATE: 'suppliers.create',
  SUPPLIERS_UPDATE: 'suppliers.update',
  SUPPLIERS_DELETE: 'suppliers.delete',

  // Product Categories module
  CATEGORIES_READ: 'categories.read',
  CATEGORIES_CREATE: 'categories.create',
  CATEGORIES_UPDATE: 'categories.update',
  CATEGORIES_DELETE: 'categories.delete',

  // Units of Measure module
  UNITS_READ: 'units.read',
  UNITS_CREATE: 'units.create',
  UNITS_UPDATE: 'units.update',
  UNITS_DELETE: 'units.delete',

  // Reports module
  REPORTS_READ: 'reports.read',

  // Settings module
  SETTINGS_MANAGE: 'settings.manage',

  // Sales Orders module
  SALES_READ: 'sales.read',
  SALES_CREATE: 'sales.create',
  SALES_UPDATE: 'sales.update',
  SALES_DELETE: 'sales.delete',
  // Purchases module
  PURCHASE_ORDERS_READ: 'purchase_orders.read',
  PURCHASE_ORDERS_CREATE: 'purchase_orders.create',
  PURCHASE_ORDERS_UPDATE: 'purchase_orders.update',
  PURCHASE_ORDERS_CONFIRM: 'purchase_orders.confirm',
  PURCHASE_ORDERS_CANCEL: 'purchase_orders.cancel',

  // Phase 4B-3: Payments
  PAYMENTS_READ: 'payments.read',
  PAYMENTS_CREATE: 'payments.create',
  PAYMENTS_UPDATE: 'payments.update',
  PAYMENTS_DELETE: 'payments.delete',

  // Phase 4C: Tax Engine
  TAX_READ: 'tax.read',
  TAX_CALCULATE: 'tax.calculate',
  TAX_MANAGE: 'tax.manage',
} as const;

export type PermissionName = (typeof Permissions)[keyof typeof Permissions];

export interface PermissionDefinition {
  name: string;
  module: string;
  description: string;
}

export const INITIAL_PERMISSIONS: PermissionDefinition[] = [
  { name: Permissions.ACCOUNTING_READ, module: 'accounting', description: 'View Chart of Accounts and General Ledger' },
  { name: Permissions.ACCOUNTING_CREATE, module: 'accounting', description: 'Create Accounts and Draft Journal Entries' },
  { name: Permissions.ACCOUNTING_UPDATE, module: 'accounting', description: 'Update Accounts and Draft Journals' },
  { name: Permissions.ACCOUNTING_POST, module: 'accounting', description: 'Post Journal Entries to General Ledger' },
  { name: Permissions.EXPENSES_READ, module: 'expenses', description: 'Read company expenses and categories' },
  { name: Permissions.EXPENSES_CREATE, module: 'expenses', description: 'Record company expenses and create categories' },
  { name: Permissions.EXPENSES_UPDATE, module: 'expenses', description: 'Edit recorded company expenses with audit history' },
  { name: Permissions.SUPPLIER_PAYMENTS_READ, module: 'purchases', description: 'Read supplier payments and accounts payable' },
  { name: Permissions.SUPPLIER_PAYMENTS_CREATE, module: 'purchases', description: 'Record supplier payments' },
  { name: Permissions.SUPPLIER_INVOICES_READ, module: 'purchases', description: 'View supplier bills' },
  { name: Permissions.SUPPLIER_INVOICES_CREATE, module: 'purchases', description: 'Create supplier bill drafts' },
  { name: Permissions.SUPPLIER_INVOICES_FINALIZE, module: 'purchases', description: 'Finalize supplier bills and recognize payables' },
  { name: Permissions.USERS_READ, module: 'users', description: 'View company users' },
  { name: Permissions.USERS_CREATE, module: 'users', description: 'Create new company users' },
  { name: Permissions.USERS_UPDATE, module: 'users', description: 'Edit existing company users' },
  { name: Permissions.USERS_DELETE, module: 'users', description: 'Deactivate or delete users' },

  { name: Permissions.CUSTOMERS_READ, module: 'customers', description: 'View customer accounts' },
  { name: Permissions.CUSTOMERS_CREATE, module: 'customers', description: 'Register new customers' },
  { name: Permissions.CUSTOMERS_UPDATE, module: 'customers', description: 'Update customer details' },
  { name: Permissions.CUSTOMERS_DELETE, module: 'customers', description: 'Remove customer records' },

  { name: Permissions.SUPPLIERS_READ, module: 'suppliers', description: 'View supplier accounts' },
  { name: Permissions.SUPPLIERS_CREATE, module: 'suppliers', description: 'Register new suppliers' },
  { name: Permissions.SUPPLIERS_UPDATE, module: 'suppliers', description: 'Update supplier details' },
  { name: Permissions.SUPPLIERS_DELETE, module: 'suppliers', description: 'Remove supplier records' },

  { name: Permissions.PRODUCTS_READ, module: 'products', description: 'View catalog products' },
  { name: Permissions.PRODUCTS_CREATE, module: 'products', description: 'Add catalog products' },
  { name: Permissions.PRODUCTS_UPDATE, module: 'products', description: 'Modify catalog products' },
  { name: Permissions.PRODUCTS_DELETE, module: 'products', description: 'Remove catalog products' },

  { name: Permissions.CATEGORIES_READ, module: 'products', description: 'View product categories' },
  { name: Permissions.CATEGORIES_CREATE, module: 'products', description: 'Create product categories' },
  { name: Permissions.CATEGORIES_UPDATE, module: 'products', description: 'Update product categories' },
  { name: Permissions.CATEGORIES_DELETE, module: 'products', description: 'Deactivate product categories' },

  { name: Permissions.UNITS_READ, module: 'products', description: 'View units of measure' },
  { name: Permissions.UNITS_CREATE, module: 'products', description: 'Create units of measure' },
  { name: Permissions.UNITS_UPDATE, module: 'products', description: 'Update units of measure' },
  { name: Permissions.UNITS_DELETE, module: 'products', description: 'Deactivate units of measure' },

  { name: Permissions.INVENTORY_READ, module: 'inventory', description: 'View stock levels' },
  { name: Permissions.INVENTORY_CREATE, module: 'inventory', description: 'Add inventory entries' },
  { name: Permissions.INVENTORY_UPDATE, module: 'inventory', description: 'Update inventory records' },
  { name: Permissions.INVENTORY_DELETE, module: 'inventory', description: 'Delete inventory entries' },
  { name: Permissions.INVENTORY_ADJUST, module: 'inventory', description: 'Perform stock adjustments' },
  { name: Permissions.INVENTORY_TRANSFER, module: 'inventory', description: 'Perform inter-warehouse transfers' },

  { name: Permissions.WAREHOUSES_READ, module: 'inventory', description: 'View company warehouses' },
  { name: Permissions.WAREHOUSES_CREATE, module: 'inventory', description: 'Create new warehouses' },
  { name: Permissions.WAREHOUSES_UPDATE, module: 'inventory', description: 'Update warehouse details' },
  { name: Permissions.WAREHOUSES_DELETE, module: 'inventory', description: 'Deactivate warehouses' },

  { name: Permissions.STOCK_MOVEMENTS_READ, module: 'stock_movement', description: 'View immutable stock ledger' },

  { name: Permissions.INVOICES_READ, module: 'invoices', description: 'View billing invoices' },
  { name: Permissions.INVOICES_CREATE, module: 'invoices', description: 'Generate invoices' },
  { name: Permissions.INVOICES_UPDATE, module: 'invoices', description: 'Modify pending invoices' },
  { name: Permissions.INVOICES_DELETE, module: 'invoices', description: 'Cancel/void invoices' },

  { name: Permissions.REPORTS_READ, module: 'reports', description: 'View financial and audit reports' },
  { name: Permissions.SETTINGS_MANAGE, module: 'settings', description: 'Manage company settings and configuration' },

  // Phase 4B-3: Sales Orders
  { name: Permissions.SALES_READ, module: 'sales', description: 'View sales orders' },
  { name: Permissions.SALES_CREATE, module: 'sales', description: 'Create sales orders' },
  { name: Permissions.SALES_UPDATE, module: 'sales', description: 'Update sales orders' },
  { name: Permissions.SALES_DELETE, module: 'sales', description: 'Cancel sales orders' },

  { name: Permissions.PURCHASE_ORDERS_READ, module: 'purchases', description: 'View purchase orders' },
  { name: Permissions.PURCHASE_ORDERS_CREATE, module: 'purchases', description: 'Create purchase orders' },
  { name: Permissions.PURCHASE_ORDERS_UPDATE, module: 'purchases', description: 'Update purchase orders' },
  { name: Permissions.PURCHASE_ORDERS_CONFIRM, module: 'purchases', description: 'Confirm purchase orders' },
  { name: Permissions.PURCHASE_ORDERS_CANCEL, module: 'purchases', description: 'Cancel purchase orders' },

  // Phase 4B-3: Payments
  { name: Permissions.PAYMENTS_READ, module: 'payments', description: 'View customer payments' },
  { name: Permissions.PAYMENTS_CREATE, module: 'payments', description: 'Record customer payments' },
  { name: Permissions.PAYMENTS_UPDATE, module: 'payments', description: 'Update payment records' },
  { name: Permissions.PAYMENTS_DELETE, module: 'payments', description: 'Void payment records' },

  // Phase 4C: Tax Engine
  { name: Permissions.TAX_READ, module: 'settings', description: 'View company tax configuration' },
  { name: Permissions.TAX_CALCULATE, module: 'invoices', description: 'Perform tax calculations' },
  { name: Permissions.TAX_MANAGE, module: 'settings', description: 'Manage company tax settings and categories' },
];
