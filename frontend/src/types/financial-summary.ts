export interface ReportingPeriod {
  year: number;
  startDate: string;
  endDate: string;
}

export interface InvoicedSalesSummary {
  netSales: string;
  tax: string;
  gross: string;
  invoiceCount: number;
}

export interface AccountsReceivableSummary {
  totalOutstanding: string;
  current: string;
  overdue: string;
  invoiceCount: number;
}

export interface MonthlySalesEntry {
  month: number;
  monthName: string;
  netSales: string;
  tax: string;
  gross: string;
  invoiceCount: number;
}

export interface InvoiceStatusDistribution {
  DRAFT: number;
  FINALIZED: number;
  PARTIALLY_PAID: number;
  PAID: number;
  CANCELLED: number;
  total: number;
}

export type AccountsPayableSummary = {available:false;amount:null} | {available:true;amount:string;overdue:string};

export interface FinancialSummaryData {
  currency: string;
  timezone: string;
  asOf: string;
  reportingPeriod: ReportingPeriod;
  invoicedSales: InvoicedSalesSummary;
  accountsReceivable: AccountsReceivableSummary;
  monthlySales: MonthlySalesEntry[];
  invoiceStatusDistribution: InvoiceStatusDistribution;
  overdueCount: number;
  accountsPayable: AccountsPayableSummary;
}

