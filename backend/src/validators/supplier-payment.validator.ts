import {z} from 'zod';
import {businessDate,supplierInvoiceId} from './supplier-invoice.validator';
export const supplierPaymentMethods=['BANK_TRANSFER','CASH','CHEQUE','UPI','CARD','OTHER'] as const;
export const createSupplierPaymentSchema=z.object({requestId:supplierInvoiceId,supplierInvoiceId,supplierId:supplierInvoiceId,
 amount:z.string().regex(/^\d{1,13}(\.\d{1,2})?$/).refine(v=>/[1-9]/.test(v),'Amount must be positive'),
 expectedBalance:z.string().regex(/^\d{1,13}(\.\d{1,2})?$/).optional(),
 currency:z.enum(['INR','AED']),paymentDate:businessDate,paymentMethod:z.enum(supplierPaymentMethods),
 referenceNumber:z.string().trim().max(100).nullable().optional(),notes:z.string().trim().max(1000).nullable().optional()}).strict();
export type CreateSupplierPaymentInput=z.infer<typeof createSupplierPaymentSchema>;
export const listSupplierPaymentsSchema=z.object({supplierId:supplierInvoiceId.optional(),supplierInvoiceId:supplierInvoiceId.optional(),
 search:z.string().trim().max(100).optional(),from:businessDate.optional(),to:businessDate.optional(),
 page:z.coerce.number().int().min(1).max(1000000).default(1),limit:z.coerce.number().int().min(1).max(100).default(20)}).strict();
