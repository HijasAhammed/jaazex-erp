export type SalesOrderStatus = 'DRAFT' | 'CONFIRMED' | 'INVOICED' | 'CANCELLED';
export type QuotationStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CONVERTED';
export type InvoiceStatus = 'DRAFT' | 'FINALIZED' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED' | 'OVERDUE';
export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'CHEQUE' | 'UPI' | 'CARD' | 'OTHER';

export interface QuotationLine {
  id?: string;
  productId: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    sellingPrice?: number;
  };
  description?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  lineTotal?: number;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  customerId: string;
  customer?: {
    id: string;
    name: string;
    customerCode: string;
  };
  quotationDate: string;
  validUntil?: string | null;
  status: QuotationStatus;
  currency: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  notes?: string | null;
  convertedSalesOrderId?: string | null;
  convertedSalesOrder?: {
    id: string;
    orderNumber: string;
    status: string;
  } | null;
  lines: QuotationLine[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateQuotationPayload {
  customerId: string;
  quotationDate?: string;
  validUntil?: string | null;
  currency?: 'INR' | 'AED';
  notes?: string | null;
  lines: Array<{
    productId: string;
    description?: string;
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
  }>;
}

export interface ConvertQuotationPayload {
  warehouseId?: string | null;
  orderDate?: string;
  notes?: string | null;
}

export interface SalesOrderLine {
  id?: string;
  productId: string;
  product?: {
    id: string;
    name: string;
    sku: string;
    sellingPrice?: number;
  };
  description?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  lineTotal?: number;
}

export interface SalesOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customer?: {
    id: string;
    name: string;
    customerCode: string;
    paymentTermsDays?: number;
  };
  orderDate: string;
  status: SalesOrderStatus;
  warehouseId?: string | null;
  warehouse?: {
    id: string;
    name: string;
    warehouseCode?: string;
  } | null;
  currency: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  notes?: string | null;
  lines: SalesOrderLine[];
  createdBy?: {
    id: string;
    fullName: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CreateSalesOrderPayload {
  customerId: string;
  orderDate?: string;
  warehouseId?: string | null;
  currency?: string;
  notes?: string | null;
  lines: {
    productId: string;
    description?: string;
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
  }[];
}

export interface SalesInvoiceLine {
  id?: string;
  productId: string;
  product?: {
    id: string;
    name: string;
    sku: string;
  };
  description?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  // Phase 4C: Tax breakdown fields
  hsnSac?: string | null;
  taxCategory?: string | null;
  taxRate?: number;
  taxableAmount?: number;
  cgstRate?: number;
  cgstAmount?: number;
  sgstRate?: number;
  sgstAmount?: number;
  igstRate?: number;
  igstAmount?: number;
  vatRate?: number;
  vatAmount?: number;
  totalTax?: number;
  lineTotal?: number;
}

export interface CustomerPaymentRecord {
  id: string;
  paymentNumber: string;
  customerId: string;
  customer?: {
    id: string;
    name: string;
    customerCode?: string;
  };
  salesInvoiceId: string;
  salesInvoice?: {
    id: string;
    invoiceNumber: string;
    totalAmount: number;
    status: string;
  };
  paymentDate: string;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
  createdBy?: {
    id: string;
    fullName: string;
  };
  createdAt: string;
}

export interface SalesInvoice {
  id: string;
  companyId?: string;
  invoiceNumber: string;
  customerId: string;
  customer?: {
    id: string;
    name: string;
    customerCode: string;
    paymentTermsDays?: number;
  };
  salesOrderId?: string | null;
  salesOrder?: {
    id: string;
    orderNumber: string;
    status: string;
  } | null;
  invoiceDate: string;
  dueDate: string;
  status: InvoiceStatus;
  computedStatus?: InvoiceStatus;
  warehouseId?: string | null;
  warehouse?: {
    id: string;
    name: string;
    warehouseCode?: string;
  } | null;
  currency: string;
  subtotal: number;
  discountAmount: number;
  // Phase 4C: Tax summary fields
  taxRegime?: string | null;
  taxTreatment?: string | null;
  pricingMode?: string;
  taxableAmount?: number;
  totalTax?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  vatTotal?: number;
  sellerGstin?: string | null;
  sellerTrn?: string | null;
  customerGstin?: string | null;
  customerTrn?: string | null;
  totalAmount: number;
  paidAmount: number;
  balanceAmount: number;
  notes?: string | null;
  finalizedAt?: string | null;
  lines: SalesInvoiceLine[];
  payments?: CustomerPaymentRecord[];
  createdBy?: {
    id: string;
    fullName: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CreateSalesInvoicePayload {
  customerId: string;
  salesOrderId?: string | null;
  invoiceDate?: string;
  dueDate: string;
  warehouseId?: string | null;
  currency?: string;
  notes?: string | null;
  lines: {
    productId: string;
    description?: string;
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
  }[];
}

export interface CreateCustomerPaymentPayload {
  customerId: string;
  salesInvoiceId: string;
  paymentDate?: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface CustomerTransactionHistory {
  customer: {
    id: string;
    customerCode: string;
    name: string;
    currency: string;
    creditLimit?: number | null;
    paymentTermsDays: number;
  };
  summary: {
    totalInvoiced: string;
    totalPaid: string;
    outstandingBalance: string;
    overdueBalance: string;
    invoiceCount: number;
    paymentCount: number;
  };
  invoices: SalesInvoice[];
  payments: CustomerPaymentRecord[];
}

