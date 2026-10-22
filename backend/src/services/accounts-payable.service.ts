import {Prisma} from '@prisma/client';
import {Decimal} from '@prisma/client/runtime/library';
import {prisma} from '../config/database';
import {AppError} from '../utils/app-error';
import {z} from 'zod';
export const accountsPayableQuery=z.object({page:z.coerce.number().int().min(1).max(1000000).default(1),billPage:z.coerce.number().int().min(1).max(1000000).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),supplierSearch:z.string().trim().max(100).default(''),billWindow:z.enum(['overdue','upcoming','all']).default('overdue')}).strict();
const amount=(v:unknown)=>new Decimal(String(v??0)).toFixed(2);
const count=(v:unknown)=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw AppError.internal('Report count exceeds supported capacity','SUPPLIER_PAYABLE_INTEGRITY_ERROR');return n;};
export function tenantReportingDate(asOf:Date,country:string){const timezone=country==='INDIA'?'Asia/Kolkata':country==='UAE'?'Asia/Dubai':null;if(!timezone||!Number.isFinite(asOf.getTime()))throw AppError.internal('Unsupported company reporting configuration','SUPPLIER_PAYABLE_INTEGRITY_ERROR');const p=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(asOf);const part=(type:string)=>p.find(v=>v.type===type)!.value;return {timezone,date:`${part('year')}-${part('month')}-${part('day')}`};}
async function context(tx:Prisma.TransactionClient,companyId:string,asOf:Date){const company=await tx.company.findUnique({where:{id:companyId}});if(!company)throw AppError.notFound('Company not found','COMPANY_NOT_FOUND');if(company.currency!==(company.country==='INDIA'?'INR':company.country==='UAE'?'AED':''))throw AppError.internal('Unsupported company currency','SUPPLIER_PAYABLE_INTEGRITY_ERROR');const local=tenantReportingDate(asOf,company.country);
 if(await tx.supplierInvoice.count({where:{companyId,status:{notIn:['DRAFT','FINALIZED','PARTIALLY_PAID','PAID','CANCELLED']}}}))throw AppError.internal('Unknown supplier invoice status','SUPPLIER_PAYABLE_INTEGRITY_ERROR');
 const cte=Prisma.sql`WITH ledger AS (
  SELECT p."supplierInvoiceId",sum(p.amount) paid,bool_or(p."companyId"<>scope."companyId" OR p."supplierId"<>scope."supplierId" OR p.currency<>scope.currency OR p.amount<=0) bad
  FROM "SupplierPayment" p JOIN "SupplierInvoice" scope ON scope.id=p."supplierInvoiceId" WHERE scope."companyId"=${companyId} GROUP BY p."supplierInvoiceId"
 ), eligible AS (
  SELECT i.*,s.name "supplierName",s."supplierCode",s."companyId" "supplierCompanyId",s.currency "supplierCurrency",coalesce(l.paid,0) "ledgerPaid",coalesce(l.bad,false) "badLedger",i."totalAmount"-coalesce(l.paid,0) outstanding,(${local.date}::date-i."dueDate"::date) "overdueDays"
  FROM "SupplierInvoice" i JOIN suppliers s ON s.id=i."supplierId" LEFT JOIN ledger l ON l."supplierInvoiceId"=i.id
  WHERE i."companyId"=${companyId} AND i.status IN ('FINALIZED','PARTIALLY_PAID','PAID')
 )`;
 const invalid=await tx.$queryRaw<{count:bigint}[]>(Prisma.sql`${cte} SELECT count(*) FROM eligible WHERE currency<>${company.currency} OR "supplierCurrency"<>${company.currency} OR "supplierCompanyId"<>${companyId} OR "badLedger" OR "finalizedAt" IS NULL OR "dueDate" IS NULL OR "totalAmount"<0 OR outstanding<0 OR "paidAmount"<>"ledgerPaid" OR "balanceAmount"<>outstanding OR (status='PAID' AND outstanding<>0) OR (status='PARTIALLY_PAID' AND ("ledgerPaid"<=0 OR outstanding<=0)) OR (status='FINALIZED' AND "ledgerPaid"<>0)`);
 if(count(invalid[0].count)>0)throw AppError.internal('Supplier payable records do not reconcile with the payment ledger','SUPPLIER_PAYABLE_INTEGRITY_ERROR');return {company,local,cte};
}
async function totals(tx:Prisma.TransactionClient,cte:Prisma.Sql){const [r]=await tx.$queryRaw<any[]>(Prisma.sql`${cte} SELECT coalesce(sum(outstanding),0) total,coalesce(sum(outstanding) FILTER(WHERE "overdueDays">0),0) overdue,coalesce(sum(outstanding) FILTER(WHERE "overdueDays" BETWEEN -7 AND 0),0) "dueSoon",count(*) FILTER(WHERE outstanding>0) "outstandingCount",count(*) FILTER(WHERE status='FINALIZED' AND outstanding>0) "unpaidCount",count(*) FILTER(WHERE status='PARTIALLY_PAID') "partialCount",count(*) FILTER(WHERE status='PAID') "paidCount" FROM eligible`);return {totalOutstanding:amount(r.total),overdueAmount:amount(r.overdue),dueSoonAmount:amount(r.dueSoon),outstandingBillCount:count(r.outstandingCount),unpaidBillCount:count(r.unpaidCount),partiallyPaidBillCount:count(r.partialCount),paidBillCount:count(r.paidCount)};}
export class AccountsPayableService {
 static async summaryTx(tx:Prisma.TransactionClient,companyId:string,asOf=new Date()){const {cte}=await context(tx,companyId,asOf);return totals(tx,cte);}
 static async report(companyId:string,query:z.infer<typeof accountsPayableQuery>,asOf=new Date()){
  return prisma.$transaction(async tx=>{await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');const {company,local,cte}=await context(tx,companyId,asOf);const summary=await totals(tx,cte);
   const agingRows=await tx.$queryRaw<any[]>(Prisma.sql`${cte} SELECT CASE WHEN "overdueDays"<=0 THEN 'current' WHEN "overdueDays"<=30 THEN '1-30' WHEN "overdueDays"<=60 THEN '31-60' WHEN "overdueDays"<=90 THEN '61-90' ELSE '90+' END bucket,sum(outstanding) amount,count(*) count FROM eligible WHERE outstanding>0 GROUP BY bucket`);
   const aging=['current','1-30','31-60','61-90','90+'].map(bucket=>{const r=agingRows.find(a=>a.bucket===bucket);return {bucket,amount:amount(r?.amount),billCount:count(r?.count??0)};});
   const search=Prisma.sql`("supplierName" ILIKE ${'%'+query.supplierSearch+'%'} OR "supplierCode" ILIKE ${'%'+query.supplierSearch+'%'})`;
   const supplierRows=await tx.$queryRaw<any[]>(Prisma.sql`${cte} SELECT "supplierId","supplierName","supplierCode",count(*) "outstandingBills",sum(outstanding) outstanding,coalesce(sum(outstanding) FILTER(WHERE "overdueDays">0),0) overdue FROM eligible WHERE outstanding>0 AND ${search} GROUP BY "supplierId","supplierName","supplierCode" ORDER BY sum(outstanding) DESC,"supplierId" LIMIT ${query.limit} OFFSET ${(query.page-1)*query.limit}`);
   const supplierCount=await tx.$queryRaw<any[]>(Prisma.sql`${cte} SELECT count(*) count FROM (SELECT "supplierId" FROM eligible WHERE outstanding>0 AND ${search} GROUP BY "supplierId") s`);
   const window= query.billWindow==='overdue'?Prisma.sql`"overdueDays">0`:query.billWindow==='upcoming'?Prisma.sql`"overdueDays" BETWEEN -7 AND 0`:Prisma.sql`true`;
   const billRows=await tx.$queryRaw<any[]>(Prisma.sql`${cte} SELECT id,"internalRefNumber","supplierInvoiceNumber","supplierId","supplierName","invoiceDate","dueDate",status,"totalAmount","ledgerPaid",outstanding,"overdueDays" FROM eligible WHERE outstanding>0 AND ${window} AND ${search} ORDER BY "dueDate",id LIMIT ${query.limit} OFFSET ${(query.billPage-1)*query.limit}`);
   const billCount=await tx.$queryRaw<any[]>(Prisma.sql`${cte} SELECT count(*) count FROM eligible WHERE outstanding>0 AND ${window} AND ${search}`);
   const suppliersTotal=count(supplierCount[0].count),billsTotal=count(billCount[0].count);
   return {companyId,currency:company.currency,timezone:local.timezone,asOf:asOf.toISOString(),reportingDate:local.date,summary,aging,
    trend:{available:false,reason:'Historical payable snapshots and reversal history are not implemented.'},
    suppliers:{data:supplierRows.map(r=>({supplierId:r.supplierId,supplierName:r.supplierName,supplierCode:r.supplierCode,outstandingBills:count(r.outstandingBills),outstanding:amount(r.outstanding),overdue:amount(r.overdue),currency:company.currency})),meta:{page:query.page,limit:query.limit,totalCount:suppliersTotal,totalPages:Math.ceil(suppliersTotal/query.limit)}},
    bills:{data:billRows.map(r=>({id:r.id,internalRefNumber:r.internalRefNumber,supplierInvoiceNumber:r.supplierInvoiceNumber,supplierId:r.supplierId,supplierName:r.supplierName,invoiceDate:r.invoiceDate,dueDate:r.dueDate,status:r.status,totalAmount:amount(r.totalAmount),paidAmount:amount(r.ledgerPaid),outstanding:amount(r.outstanding),overdueDays:r.overdueDays,currency:company.currency})),meta:{page:query.billPage,limit:query.limit,totalCount:billsTotal,totalPages:Math.ceil(billsTotal/query.limit)}}};
  },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:30000});
 }
}
