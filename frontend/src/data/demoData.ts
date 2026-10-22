/**
 * Jaazex ERP — Phase 3 Demo & Mock Data Layer
 * 
 * NOTE: This file isolates demo business datasets used strictly for Phase 3 UI/UX presentation.
 * Real Phase 4 modules will replace these data structures with authenticated API calls.
 */

export interface KpiMetric {
  id: string;
  title: string;
  value: number;
  isCurrency: boolean;
  trendPercentage: number;
  trendDirection: 'up' | 'down' | 'neutral';
  timeframe: string;
}

export interface CustomerDemoRecord {
  id: string;
  name: string;
  companyName: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  outstandingBalance: number;
  totalOrders: number;
  createdAt: string;
}

export interface ProductDemoRecord {
  id: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  cost: number;
  stock: number;
  lowStockThreshold: number;
  status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  warehouse: string;
}

export interface InventoryItemDemoRecord {
  id: string;
  productName: string;
  sku: string;
  warehouse: string;
  available: number;
  reserved: number;
  onOrder: number;
  status: 'OPTIMAL' | 'LOW' | 'CRITICAL';
  unitValue: number;
}

export interface InvoiceDemoRecord {
  id: string;
  invoiceNumber: string;
  customerName: string;
  issueDate: string;
  dueDate: string;
  amount: number;
  taxAmount: number;
  status: 'PAID' | 'PENDING' | 'OVERDUE' | 'DRAFT' | 'PARTIALLY_PAID';
}

export interface SalesOrderDemoRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  orderDate: string;
  deliveryDate: string;
  totalAmount: number;
  status: 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
  itemsCount: number;
}

export interface ExpenseDemoRecord {
  id: string;
  expenseNumber: string;
  category: string;
  payee: string;
  date: string;
  amount: number;
  paymentMethod: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
}

export interface ReportCategoryDemo {
  id: string;
  title: string;
  description: string;
  category: 'Sales' | 'Invoices' | 'Customers' | 'Inventory' | 'Expenses' | 'Financial';
  frequency: string;
  lastGenerated: string;
}

export interface UserTeamDemoRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE' | 'INVITED';
  lastLogin: string;
}

export interface ActivityItemDemo {
  id: string;
  title: string;
  description: string;
  category: 'sale' | 'invoice' | 'inventory' | 'customer' | 'security' | 'user';
  timestamp: string;
  actor: string;
}

/**
 * Currency formatter respecting Indian Lakh/Crore grouping or UAE standard grouping
 */
export function formatCurrency(amount: number, currency: string = 'INR'): string {
  const isUae = currency.toUpperCase() === 'AED';

  if (isUae) {
    return `AED ${amount.toLocaleString('en-AE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  // India formatting (en-IN gives 2,45,000.00 standard Indian notation)
  return `₹ ${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const DEMO_KPIS: KpiMetric[] = [
  {
    id: 'kpi-sales',
    title: 'Total Sales (MTD)',
    value: 284500,
    isCurrency: true,
    trendPercentage: 14.8,
    trendDirection: 'up',
    timeframe: 'vs last month',
  },
  {
    id: 'kpi-invoices',
    title: 'Outstanding Invoices',
    value: 52400,
    isCurrency: true,
    trendPercentage: 5.2,
    trendDirection: 'down',
    timeframe: '5 pending collection',
  },
  {
    id: 'kpi-customers',
    title: 'Active Customers',
    value: 48,
    isCurrency: false,
    trendPercentage: 8.5,
    trendDirection: 'up',
    timeframe: '4 new this week',
  },
  {
    id: 'kpi-products',
    title: 'Products in Catalog',
    value: 124,
    isCurrency: false,
    trendPercentage: 2.1,
    trendDirection: 'neutral',
    timeframe: 'Across 6 categories',
  },
  {
    id: 'kpi-inventory-val',
    title: 'Total Inventory Value',
    value: 840250,
    isCurrency: true,
    trendPercentage: 3.4,
    trendDirection: 'up',
    timeframe: '3 warehouses',
  },
  {
    id: 'kpi-expenses',
    title: 'Operating Expenses',
    value: 46200,
    isCurrency: true,
    trendPercentage: 2.8,
    trendDirection: 'down',
    timeframe: 'Within monthly budget',
  },
];

export const DEMO_MONTHLY_SALES = [
  { month: 'Apr', current: 145000, previous: 128000 },
  { month: 'May', current: 172000, previous: 142000 },
  { month: 'Jun', current: 198000, previous: 165000 },
  { month: 'Jul', current: 224000, previous: 184000 },
  { month: 'Aug', current: 258000, previous: 215000 },
  { month: 'Sep', current: 284500, previous: 247000 },
];

export const DEMO_INVOICE_STATUS_BREAKDOWN = [
  { status: 'Paid', count: 42, percentage: 65, color: '#10b981' },
  { status: 'Pending', count: 14, percentage: 22, color: '#3b82f6' },
  { status: 'Overdue', count: 5, percentage: 8, color: '#f43f5e' },
  { status: 'Draft', count: 3, percentage: 5, color: '#94a3b8' },
];

export const DEMO_CUSTOMERS: CustomerDemoRecord[] = [
  {
    id: 'cust-1',
    name: 'Vikram Mehra',
    companyName: 'Apex Logistics India Ltd',
    email: 'vikram.m@apexindia.com',
    phone: '+91 98201 44512',
    country: 'India',
    city: 'Mumbai',
    status: 'ACTIVE',
    outstandingBalance: 14200,
    totalOrders: 18,
    createdAt: '2026-08-12',
  },
  {
    id: 'cust-2',
    name: 'Rashid Al-Nuaimi',
    companyName: 'Emirates Freight Solutions',
    email: 'rashid@efs-uae.ae',
    phone: '+971 50 892 1144',
    country: 'UAE',
    city: 'Dubai',
    status: 'ACTIVE',
    outstandingBalance: 28500,
    totalOrders: 24,
    createdAt: '2026-07-28',
  },
  {
    id: 'cust-3',
    name: 'Sunita Rao',
    companyName: 'Deccan Retailers Pvt Ltd',
    email: 'sunita@deccanretail.in',
    phone: '+91 80 4123 7890',
    country: 'India',
    city: 'Bengaluru',
    status: 'ACTIVE',
    outstandingBalance: 0,
    totalOrders: 9,
    createdAt: '2026-09-04',
  },
  {
    id: 'cust-4',
    name: 'Zayed bin Sultan',
    companyName: 'Gulf Coast Trading LLC',
    email: 'zayed@gctrading.ae',
    phone: '+971 4 332 9988',
    country: 'UAE',
    city: 'Abu Dhabi',
    status: 'ACTIVE',
    outstandingBalance: 9700,
    totalOrders: 14,
    createdAt: '2026-08-19',
  },
  {
    id: 'cust-5',
    name: 'Arjun Singhania',
    companyName: 'Imperial Spares & Hardware',
    email: 'arjun@imperialspares.com',
    phone: '+91 11 2689 3322',
    country: 'India',
    city: 'New Delhi',
    status: 'PENDING',
    outstandingBalance: 0,
    totalOrders: 2,
    createdAt: '2026-10-01',
  },
];

export const DEMO_PRODUCTS: ProductDemoRecord[] = [
  {
    id: 'prod-1',
    name: 'Industrial Valve Assembly Pro 400',
    sku: 'JZX-VLV-400',
    category: 'Hardware',
    price: 4500,
    cost: 2900,
    stock: 148,
    lowStockThreshold: 30,
    status: 'IN_STOCK',
    warehouse: 'Main Hub - Mumbai',
  },
  {
    id: 'prod-2',
    name: 'High-Density Hydraulic Seal Ring (Pack of 50)',
    sku: 'JZX-SEAL-050',
    category: 'Hydraulics',
    price: 1850,
    cost: 1100,
    stock: 22,
    lowStockThreshold: 25,
    status: 'LOW_STOCK',
    warehouse: 'Al Quoz Warehouse - Dubai',
  },
  {
    id: 'prod-3',
    name: 'Precision Pressure Sensor Modbus RTU',
    sku: 'JZX-SENS-RTU',
    category: 'Electronics',
    price: 8900,
    cost: 5400,
    stock: 64,
    lowStockThreshold: 15,
    status: 'IN_STOCK',
    warehouse: 'Main Hub - Mumbai',
  },
  {
    id: 'prod-4',
    name: 'Heavy Duty Flange Gasket 12-inch',
    sku: 'JZX-GSK-12IN',
    category: 'Hardware',
    price: 950,
    cost: 450,
    stock: 0,
    lowStockThreshold: 20,
    status: 'OUT_OF_STOCK',
    warehouse: 'Jebel Ali Freezone - UAE',
  },
  {
    id: 'prod-5',
    name: 'Digital Flow Meter calibrated IP67',
    sku: 'JZX-FLW-IP67',
    category: 'Instrumentation',
    price: 16400,
    cost: 10200,
    stock: 35,
    lowStockThreshold: 10,
    status: 'IN_STOCK',
    warehouse: 'Main Hub - Mumbai',
  },
];

export const DEMO_INVENTORY: InventoryItemDemoRecord[] = [
  {
    id: 'inv-1',
    productName: 'Industrial Valve Assembly Pro 400',
    sku: 'JZX-VLV-400',
    warehouse: 'Main Hub - Mumbai',
    available: 130,
    reserved: 18,
    onOrder: 50,
    status: 'OPTIMAL',
    unitValue: 4500,
  },
  {
    id: 'inv-2',
    productName: 'High-Density Hydraulic Seal Ring',
    sku: 'JZX-SEAL-050',
    warehouse: 'Al Quoz Warehouse - Dubai',
    available: 15,
    reserved: 7,
    onOrder: 100,
    status: 'LOW',
    unitValue: 1850,
  },
  {
    id: 'inv-3',
    productName: 'Heavy Duty Flange Gasket 12-inch',
    sku: 'JZX-GSK-12IN',
    warehouse: 'Jebel Ali Freezone - UAE',
    available: 0,
    reserved: 0,
    onOrder: 250,
    status: 'CRITICAL',
    unitValue: 950,
  },
  {
    id: 'inv-4',
    productName: 'Precision Pressure Sensor Modbus RTU',
    sku: 'JZX-SENS-RTU',
    warehouse: 'Main Hub - Mumbai',
    available: 54,
    reserved: 10,
    onOrder: 25,
    status: 'OPTIMAL',
    unitValue: 8900,
  },
];

export const DEMO_INVOICES: InvoiceDemoRecord[] = [
  {
    id: 'inv-1001',
    invoiceNumber: 'INV-2026-00104',
    customerName: 'Apex Logistics India Ltd',
    issueDate: '2026-09-28',
    dueDate: '2026-10-28',
    amount: 14200,
    taxAmount: 2556,
    status: 'PENDING',
  },
  {
    id: 'inv-1002',
    invoiceNumber: 'INV-2026-00103',
    customerName: 'Reliance Retail Ventures',
    issueDate: '2026-09-15',
    dueDate: '2026-10-15',
    amount: 28500,
    taxAmount: 1425,
    status: 'PAID',
  },
  {
    id: 'inv-1003',
    invoiceNumber: 'INV-2026-00098',
    customerName: 'Tata Consultancy Enterprise',
    issueDate: '2026-08-30',
    dueDate: '2026-09-30',
    amount: 9700,
    taxAmount: 485,
    status: 'OVERDUE',
  },
  {
    id: 'inv-1004',
    invoiceNumber: 'INV-2026-00105',
    customerName: 'Deccan Retailers Pvt Ltd',
    issueDate: '2026-10-02',
    dueDate: '2026-11-02',
    amount: 32600,
    taxAmount: 5868,
    status: 'DRAFT',
  },
];

export const DEMO_RECENT_ACTIVITY: ActivityItemDemo[] = [
  {
    id: 'act-1',
    title: 'Invoice Issued: INV-2026-00104',
    description: 'Amount billed: ₹ 14,200.00 to Apex Logistics India Ltd',
    category: 'invoice',
    timestamp: '18 minutes ago',
    actor: 'Hijas (Admin)',
  },
  {
    id: 'act-2',
    title: 'Inventory Alert: JZX-SEAL-050 Low Stock',
    description: 'Stock dropped below reorder threshold (22 units remaining)',
    category: 'inventory',
    timestamp: '1 hour ago',
    actor: 'System Automation',
  },
  {
    id: 'act-3',
    title: 'Customer Onboarded',
    description: 'Imperial Spares & Hardware registered under India accounts',
    category: 'customer',
    timestamp: '3 hours ago',
    actor: 'Hijas (Admin)',
  },
  {
    id: 'act-4',
    title: 'Payment Received for INV-2026-00103',
    description: 'Settled via Wire Transfer (₹ 28,500.00 confirmed)',
    category: 'sale',
    timestamp: '5 hours ago',
    actor: 'Finance Gateway',
  },
  {
    id: 'act-5',
    title: 'Tenant Security Policy Verified',
    description: 'Argon2id cryptographic salt and 22 RBAC permissions active',
    category: 'security',
    timestamp: 'Yesterday at 18:40',
    actor: 'Jaazex Security Core',
  },
];

export const DEMO_REPORTS: ReportCategoryDemo[] = [
  {
    id: 'rep-1',
    title: 'Monthly Sales & Revenue Breakdown',
    description: 'Consolidated sales volume, average order values, and gross revenue by channel.',
    category: 'Sales',
    frequency: 'Monthly',
    lastGenerated: '2026-10-01',
  },
  {
    id: 'rep-2',
    title: 'Accounts Receivable Aging Analysis',
    description: 'Outstanding invoices classified by 30, 60, and 90+ days payment delays.',
    category: 'Invoices',
    frequency: 'Weekly',
    lastGenerated: '2026-10-04',
  },
  {
    id: 'rep-3',
    title: 'Inventory Valuation & Velocity Report',
    description: 'Stock turnover ratios, low-stock forecasts, and total warehouse valuation.',
    category: 'Inventory',
    frequency: 'Weekly',
    lastGenerated: '2026-10-05',
  },
  {
    id: 'rep-4',
    title: 'Regional Tax Filing Summary (GST & VAT)',
    description: 'Input/Output tax audit tables pre-formatted for regional compliance.',
    category: 'Financial',
    frequency: 'Monthly',
    lastGenerated: '2026-09-30',
  },
  {
    id: 'rep-5',
    title: 'Customer Lifetime Value & Margin Matrix',
    description: 'Top profitable customer accounts and lifetime revenue trajectories.',
    category: 'Customers',
    frequency: 'Quarterly',
    lastGenerated: '2026-09-15',
  },
  {
    id: 'rep-6',
    title: 'Operational Cost & Expense Ledger',
    description: 'Category-wise overhead, supplier disbursements, and budget variance.',
    category: 'Expenses',
    frequency: 'Monthly',
    lastGenerated: '2026-10-02',
  },
];

export interface DemoNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'success' | 'critical';
  timestamp: string;
  read: boolean;
}

export const demoNotifications: DemoNotification[] = [
  {
    id: 'notif-1',
    title: 'Low Stock Alert',
    message: 'JZX-SEAL-050 is below safety reorder threshold (22 units remaining)',
    type: 'warning',
    timestamp: '15m ago',
    read: false,
  },
  {
    id: 'notif-2',
    title: 'Payment Received',
    message: 'Invoice INV-2026-00103 settled via wire transfer (₹ 28,500.00)',
    type: 'success',
    timestamp: '1h ago',
    read: false,
  },
  {
    id: 'notif-3',
    title: 'Statutory GST Deadline',
    message: 'GSTR-3B return for previous month is due in 4 days',
    type: 'info',
    timestamp: '3h ago',
    read: true,
  },
  {
    id: 'notif-4',
    title: 'New Team Member Joined',
    message: 'Fatima Al-Nuaimi onboarded under Sales Manager role',
    type: 'info',
    timestamp: '1d ago',
    read: true,
  },
];

// Region-aware notification generator
export function getDemoNotifications(currency: string = 'INR'): DemoNotification[] {
  const isUae = currency.toUpperCase() === 'AED';
  return [
    {
      id: 'notif-1',
      title: 'Low Stock Alert',
      message: 'JZX-SEAL-050 is below safety reorder threshold (22 units remaining)',
      type: 'warning',
      timestamp: '15m ago',
      read: false,
    },
    {
      id: 'notif-2',
      title: 'Payment Received',
      message: isUae
        ? 'Invoice INV-2026-00103 settled via wire transfer (AED 28,500.00)'
        : 'Invoice INV-2026-00103 settled via wire transfer (₹ 28,500.00)',
      type: 'success',
      timestamp: '1h ago',
      read: false,
    },
    {
      id: 'notif-3',
      title: isUae ? 'Statutory VAT Deadline' : 'Statutory GST Deadline',
      message: isUae
        ? 'VAT 201 return filing for the current period is due in 4 days'
        : 'GSTR-3B return for previous month is due in 4 days',
      type: 'info',
      timestamp: '3h ago',
      read: true,
    },
    {
      id: 'notif-4',
      title: 'New Team Member Joined',
      message: 'Fatima Al-Nuaimi onboarded under Sales Manager role',
      type: 'info',
      timestamp: '1d ago',
      read: true,
    },
  ];
}

// Aliases for unified module consumption
export interface DemoCustomer extends CustomerDemoRecord {
  outstanding: number;
  taxId?: string;
}

export interface DemoProduct extends ProductDemoRecord {
  minStock: number;
}

export interface DemoInvoice extends InvoiceDemoRecord {
  total: number;
  tax: number;
}

export type DemoReport = ReportCategoryDemo;

export const demoCustomers: DemoCustomer[] = DEMO_CUSTOMERS.map((c) => ({
  ...c,
  outstanding: c.outstandingBalance,
  taxId: c.country === 'India' ? '27AABCT3521M1Z1' : '100293847500003',
}));

export const demoProducts: DemoProduct[] = DEMO_PRODUCTS.map((p) => ({
  ...p,
  minStock: p.lowStockThreshold,
}));

export const demoInventory = DEMO_INVENTORY;

export const demoInvoices: DemoInvoice[] = DEMO_INVOICES.map((inv) => ({
  ...inv,
  total: inv.amount,
  tax: inv.taxAmount,
}));

// Region-aware invoices getter
export function getDemoInvoices(currency: string = 'INR'): DemoInvoice[] {
  const isUae = currency.toUpperCase() === 'AED';
  if (isUae) {
    return [
      {
        id: 'inv-1001',
        invoiceNumber: 'INV-2026-00104',
        customerName: 'Apex Logistics FZE',
        issueDate: '2026-09-28',
        dueDate: '2026-10-28',
        amount: 14200,
        taxAmount: 710,
        total: 14200,
        tax: 710,
        status: 'PENDING',
      },
      {
        id: 'inv-1002',
        invoiceNumber: 'INV-2026-00103',
        customerName: 'Emirates Freight Solutions',
        issueDate: '2026-09-15',
        dueDate: '2026-10-15',
        amount: 28500,
        taxAmount: 1425,
        total: 28500,
        tax: 1425,
        status: 'PAID',
      },
      {
        id: 'inv-1003',
        invoiceNumber: 'INV-2026-00098',
        customerName: 'Gulf Coast Trading LLC',
        issueDate: '2026-08-30',
        dueDate: '2026-09-30',
        amount: 9700,
        taxAmount: 485,
        total: 9700,
        tax: 485,
        status: 'OVERDUE',
      },
      {
        id: 'inv-1004',
        invoiceNumber: 'INV-2026-00105',
        customerName: 'Al-Mansoor Trading LLC',
        issueDate: '2026-10-02',
        dueDate: '2026-11-02',
        amount: 32600,
        taxAmount: 1630,
        total: 32600,
        tax: 1630,
        status: 'DRAFT',
      },
    ];
  }

  return demoInvoices;
}

export const demoReports = DEMO_REPORTS;

export const demoMonthlySales = DEMO_MONTHLY_SALES;
export const demoInvoiceStatusBreakdown = DEMO_INVOICE_STATUS_BREAKDOWN;

export const demoKpis = {
  totalRevenue: 2845000,
  revenueGrowth: 14.8,
  receivables: 524000,
  payables: 312000,
  activeCustomers: 48,
  totalProducts: 124,
  lowStockCount: 4,
};

// Region-aware activity stream generator
export function getDemoActivities(currency: string = 'INR') {
  const isUae = currency.toUpperCase() === 'AED';
  return [
    {
      id: 'act-1',
      user: 'Hijas (Admin)',
      action: 'Invoice Issued: INV-2026-00104',
      details: isUae
        ? 'Amount billed: AED 14,200.00 to Apex Logistics FZE'
        : 'Amount billed: ₹ 14,200.00 to Apex Logistics India Ltd',
      timestamp: '18 minutes ago',
    },
    {
      id: 'act-2',
      user: 'System Automation',
      action: 'Inventory Alert: JZX-SEAL-050 Low Stock',
      details: 'Stock dropped below reorder threshold (22 units remaining)',
      timestamp: '1 hour ago',
    },
    {
      id: 'act-3',
      user: 'Hijas (Admin)',
      action: 'Customer Onboarded',
      details: isUae
        ? 'Imperial Spares & Hardware registered under UAE accounts'
        : 'Imperial Spares & Hardware registered under India accounts',
      timestamp: '3 hours ago',
    },
    {
      id: 'act-4',
      user: 'Finance Gateway',
      action: 'Payment Received for INV-2026-00103',
      details: isUae
        ? 'Settled via Wire Transfer (AED 28,500.00 confirmed)'
        : 'Settled via Wire Transfer (₹ 28,500.00 confirmed)',
      timestamp: '5 hours ago',
    },
    {
      id: 'act-5',
      user: 'Jaazex Security Core',
      action: 'Tenant Security Policy Verified',
      details: 'Argon2id cryptographic salt and 22 RBAC permissions active',
      timestamp: 'Yesterday at 18:40',
    },
  ];
}

export const demoActivities = getDemoActivities('INR');

