import {createHash,randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {Decimal} from '@prisma/client/runtime/library';
import {prisma} from '../config/database';
import {AppError} from '../utils/app-error';
import {transactionLock} from './stock-write.service';
import {TenantSequenceService} from './tenant-sequence.service';
import {createSupplierPaymentSchema,CreateSupplierPaymentInput,listSupplierPaymentsSchema} from '../validators/supplier-payment.validator';
import {z} from 'zod';
const include={supplier:{select:{id:true,companyId:true,name:true,supplierCode:true}},supplierInvoice:{select:{id:true,companyId:true,supplierId:true,internalRefNumber:true,currency:true}}} as const;
function serialize(p:Prisma.SupplierPaymentGetPayload<{include:typeof include}>,companyId:string){
 if(p.companyId!==companyId||p.supplier.companyId!==companyId||p.supplierInvoice.companyId!==companyId||p.supplierInvoice.supplierId!==p.supplierId||p.supplierInvoice.currency!==p.currency)throw AppError.internal('Supplier payment relationships are inconsistent','SUPPLIER_PAYMENT_INTEGRITY_ERROR');
 // Explicit DTO never exposes hashes, raw actor credentials or newly added metadata.
 return {id:p.id,companyId:p.companyId,paymentNumber:p.paymentNumber,supplierId:p.supplierId,supplierInvoiceId:p.supplierInvoiceId,paymentDate:p.paymentDate,amount:p.amount.toFixed(2),currency:p.currency,paymentMethod:p.paymentMethod,referenceNumber:p.referenceNumber,notes:p.notes,createdByUserId:p.createdByUserId,createdAt:p.createdAt,supplier:p.supplier,supplierInvoice:p.supplierInvoice};
}
export class SupplierPaymentService {
 static async create(companyId:string,userId:string,raw:CreateSupplierPaymentInput){
  const input=createSupplierPaymentSchema.parse(raw),amount=new Decimal(input.amount);const canonical={expectedBalance:input.expectedBalance===undefined?null:new Decimal(input.expectedBalance).toFixed(2),supplierInvoiceId:input.supplierInvoiceId,supplierId:input.supplierId,amount:amount.toFixed(2),currency:input.currency,paymentDate:input.paymentDate,paymentMethod:input.paymentMethod,referenceNumber:input.referenceNumber||null,notes:input.notes||null};
  const payloadHash=createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
  return prisma.$transaction(async tx=>{
   await transactionLock(tx,`jaazex:supplier-payment:${companyId}:${input.requestId}`);
   // Parameterized metadata SQL permits safe separate-output Client generation while a running DLL is locked.
   const replay=await tx.$queryRaw<{id:string;payloadHash:string}[]>`SELECT id,"payloadHash" FROM "SupplierPayment" WHERE "companyId"=${companyId} AND "requestId"=${input.requestId}`;
   if(replay.length){if(replay[0].payloadHash!==payloadHash)throw AppError.conflict('Request identifier has another payment payload','SUPPLIER_PAYMENT_REQUEST_CONFLICT');const p=await tx.supplierPayment.findFirstOrThrow({where:{id:replay[0].id,companyId},include});return {payment:serialize(p,companyId),replayed:true};}
   await tx.$queryRaw`SELECT id FROM "SupplierInvoice" WHERE id=${input.supplierInvoiceId} AND "companyId"=${companyId} FOR UPDATE`;
   const invoice=await tx.supplierInvoice.findFirst({where:{id:input.supplierInvoiceId,companyId}});
   if(!invoice)throw AppError.notFound('Supplier invoice not found','SUPPLIER_INVOICE_NOT_FOUND');
   if(!['FINALIZED','PARTIALLY_PAID'].includes(invoice.status)||!invoice.finalizedAt)throw AppError.conflict('Only a finalized outstanding bill can be paid','SUPPLIER_INVOICE_NOT_PAYABLE');
   if(invoice.supplierId!==input.supplierId)throw AppError.badRequest('Supplier does not match bill','SUPPLIER_PAYMENT_SUPPLIER_MISMATCH');
   const supplier=await tx.supplier.findFirst({where:{id:input.supplierId,companyId}}),company=await tx.company.findUniqueOrThrow({where:{id:companyId}});
   if(!supplier)throw AppError.notFound('Supplier not found','SUPPLIER_NOT_FOUND');
   if(input.currency!==company.currency||invoice.currency!==company.currency||supplier.currency!==company.currency)throw AppError.badRequest('Payment currency must match company and bill','CURRENCY_MISMATCH');
   if(input.paymentDate<invoice.invoiceDate.toISOString().slice(0,10))throw AppError.badRequest('Payment date cannot precede invoice date','INVALID_PAYMENT_DATE');
   const history=await tx.supplierPayment.findMany({where:{supplierInvoiceId:invoice.id}});let paid=new Decimal(0);
   for(const p of history){if(p.companyId!==companyId||p.supplierId!==invoice.supplierId||p.currency!==company.currency||p.amount.lte(0))throw AppError.internal('Payment ledger is inconsistent','SUPPLIER_PAYMENT_INTEGRITY_ERROR');paid=paid.add(p.amount);}
   const balance=invoice.totalAmount.sub(paid);
   if(!invoice.paidAmount.eq(paid)||!invoice.balanceAmount.eq(balance)||balance.lt(0)||invoice.totalAmount.lt(0)|| (invoice.status==='PARTIALLY_PAID'&&paid.lte(0)))throw AppError.internal('Stored payable does not match payment ledger','SUPPLIER_PAYMENT_INTEGRITY_ERROR');
   if(input.expectedBalance!==undefined&&!balance.eq(input.expectedBalance))throw AppError.conflict('Bill balance changed. Refresh the bill before confirming another payment.','SUPPLIER_PAYABLE_CHANGED');
   if(amount.gt(balance))throw AppError.conflict('Payment exceeds outstanding balance','SUPPLIER_OVERPAYMENT');
   const sequence=await TenantSequenceService.generateCode(companyId,'SUPPLIER_PAYMENT',tx);
   const paymentNumber=company.companyCode+'-SPAY-'+sequence.replace('JZX-SPAY-',''),id=randomUUID();
   // paymentDate is a calendar date: bind text as date, never a timestamptz converted by the session timezone.
   // Prisma exposes the stored midnight as an ISO UTC-midnight value; createdAt remains an instant.
   await tx.$executeRaw`INSERT INTO "SupplierPayment" (id,"companyId","paymentNumber","supplierId","supplierInvoiceId","paymentDate",amount,currency,"paymentMethod","referenceNumber",notes,"createdByUserId","createdAt","requestId","payloadHash") VALUES (${id},${companyId},${paymentNumber},${invoice.supplierId},${invoice.id},${input.paymentDate}::date::timestamp,${amount},${input.currency},${input.paymentMethod},${canonical.referenceNumber},${canonical.notes},${userId},NOW(),${input.requestId},${payloadHash})`;
   const nextPaid=paid.add(amount),nextBalance=invoice.totalAmount.sub(nextPaid);
   await tx.supplierInvoice.update({where:{id:invoice.id},data:{paidAmount:nextPaid,balanceAmount:nextBalance,status:nextBalance.eq(0)?'PAID':'PARTIALLY_PAID'}});
   await tx.auditLog.create({data:{companyId,userId,event:'SUPPLIER_PAYMENT_RECORDED',details:{paymentId:id,invoiceId:invoice.id,requestId:input.requestId,amount:amount.toFixed(2),currency:input.currency}}});
   return {payment:serialize(await tx.supplierPayment.findFirstOrThrow({where:{id,companyId},include}),companyId),replayed:false};
  },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted,maxWait:10000,timeout:20000});
 }
 static async byRequest(companyId:string,requestId:string){const rows=await prisma.$queryRaw<{id:string}[]>`SELECT id FROM "SupplierPayment" WHERE "companyId"=${companyId} AND "requestId"=${requestId}`;if(!rows.length)throw AppError.notFound('Payment outcome is not recorded','SUPPLIER_PAYMENT_NOT_FOUND');return this.get(companyId,rows[0].id);}
 static async get(companyId:string,id:string){const p=await prisma.supplierPayment.findFirst({where:{id,companyId},include});if(!p)throw AppError.notFound('Supplier payment not found','SUPPLIER_PAYMENT_NOT_FOUND');return serialize(p,companyId);}
 static async list(companyId:string,query:z.infer<typeof listSupplierPaymentsSchema>){const {page,limit,from,to,search,...filters}=query;if(from&&to&&from>to)throw AppError.badRequest('Invalid date range','INVALID_DATE_RANGE');
  const where:Prisma.SupplierPaymentWhereInput={companyId,...filters,...(from||to?{paymentDate:{...(from?{gte:new Date(from+'T00:00:00Z')}:{ }),...(to?{lt:new Date(new Date(to+'T00:00:00Z').getTime()+86400000)}:{})}}:{}),...(search?{OR:[{paymentNumber:{contains:search,mode:'insensitive'}},{referenceNumber:{contains:search,mode:'insensitive'}},{supplier:{companyId,name:{contains:search,mode:'insensitive'}}}]}:{})};
  return prisma.$transaction(async tx=>{const [rows,totalCount]=await Promise.all([tx.supplierPayment.findMany({where,include,orderBy:[{paymentDate:'desc'},{id:'desc'}],skip:(page-1)*limit,take:limit}),tx.supplierPayment.count({where})]);return {data:rows.map(p=>serialize(p,companyId)),meta:{page,limit,totalCount,totalPages:Math.ceil(totalCount/limit)}};},{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 }
}
