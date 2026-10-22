import {moneyMinorUnits} from '../utils/financial-format';
import { apiClient } from './api';
import type { SupplierBill,DraftBill,ReceiptOption,Page,BillPreview,SupplierPayment,PaymentRequest,AccountsPayableReport } from '../types/supplier-finance';
export const SupplierFinanceService={
 async payables(params:Record<string,unknown>,signal?:AbortSignal){const response=(await apiClient.get<{success:boolean;data:AccountsPayableReport}>('/dashboard/accounts-payable',{params,signal})).data;const d=response.data;
 if(!response.success||!d||!['INR','AED'].includes(d.currency)||!d.summary||!Array.isArray(d.aging)||d.aging.length!==5||!Array.isArray(d.suppliers?.data)||!Array.isArray(d.bills?.data))throw Error('Incomplete payable response');
 for(const value of [d.summary.totalOutstanding,d.summary.overdueAmount,d.summary.dueSoonAmount,...d.aging.map(a=>a.amount),...d.suppliers.data.flatMap(s=>[s.outstanding,s.overdue]),...d.bills.data.map(b=>b.outstanding)])moneyMinorUnits(value);
 for(const value of [d.summary.outstandingBillCount,d.summary.unpaidBillCount,d.summary.partiallyPaidBillCount,d.summary.paidBillCount,d.suppliers.meta.totalCount,d.bills.meta.totalCount])if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid payable count');
 return response;},
 async payments(params:Record<string,unknown>,signal?:AbortSignal){return (await apiClient.get<Page<SupplierPayment>>('/supplier-payments',{params,signal})).data;},
 async payment(id:string,signal?:AbortSignal){return (await apiClient.get<{data:SupplierPayment}>(`/supplier-payments/${encodeURIComponent(id)}`,{signal})).data.data;},
 async recordPayment(body:PaymentRequest){return (await apiClient.post<{data:{payment:SupplierPayment;replayed:boolean}}>('/supplier-payments',body)).data.data;},
 async paymentOutcome(requestId:string){return (await apiClient.get<{data:SupplierPayment}>(`/supplier-payments/request/${encodeURIComponent(requestId)}`)).data.data;},
 async bills(params:Record<string,unknown>,signal?:AbortSignal){return (await apiClient.get<Page<SupplierBill>>('/supplier-invoices',{params,signal})).data;},
 async bill(id:string,signal?:AbortSignal){return (await apiClient.get<{data:SupplierBill}>(`/supplier-invoices/${encodeURIComponent(id)}`,{signal})).data.data;},
 async receipts(params:Record<string,unknown>,signal?:AbortSignal){return (await apiClient.get<Page<ReceiptOption>>('/supplier-invoices/receiving-options',{params,signal})).data;},
 async preview(body:DraftBill){return (await apiClient.post<{data:BillPreview}>('/supplier-invoices/preview',body)).data.data;},
 async create(body:DraftBill){return (await apiClient.post<{data:{invoice:SupplierBill;replayed:boolean}}>('/supplier-invoices',body)).data.data;},
 async finalizationPreview(id:string){return (await apiClient.get<{data:BillPreview}>(`/supplier-invoices/${encodeURIComponent(id)}/finalization-preview`)).data.data;},
 async finalize(id:string){return (await apiClient.post<{data:{invoice:SupplierBill;replayed:boolean}}>(`/supplier-invoices/${encodeURIComponent(id)}/finalize`,{})).data.data;},
};
