import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Decimal } from '@prisma/client/runtime/library';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { transactionLock } from './stock-write.service';
import { TenantSequenceService } from './tenant-sequence.service';
import { TaxEngine } from './tax.engine';
import { CreateSupplierInvoiceInput, createSupplierInvoiceSchema, listSupplierInvoicesSchema, receivingOptionsSchema } from '../validators/supplier-invoice.validator';
import { z } from 'zod';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const include = { supplier: { select: { id: true, companyId: true, name: true, supplierCode: true } },
  purchaseOrder: { select: { id: true, companyId: true, supplierId: true, poNumber: true } },
  goodsReceipt: { select: { id: true, companyId: true, purchaseOrderId: true, grnNumber: true } },
  lines: { include: { product: { select: { id: true, companyId: true, name: true, sku: true } },
    goodsReceiptLine: { select: { id: true, goodsReceiptId: true, purchaseOrderLineId: true, receivedQuantity: true } } }, orderBy: { id: 'asc' as const } },
} as const;
type Invoice = Prisma.SupplierInvoiceGetPayload<{ include: typeof include }>;
const amounts = ['subtotal', 'discountAmount', 'taxableAmount', 'totalTax', 'cgstTotal', 'sgstTotal', 'igstTotal', 'vatTotal', 'totalAmount', 'paidAmount', 'balanceAmount'] as const;
const lineAmounts = ['unitPrice', 'discountAmount', 'taxableAmount', 'cgstAmount', 'sgstAmount', 'igstAmount', 'vatAmount', 'totalTax', 'lineTotal'] as const;
const rates = ['taxRate', 'cgstRate', 'sgstRate', 'igstRate', 'vatRate'] as const;

function serialize(invoice: Invoice, companyId: string) {
  // Legacy relations are not assumed tenant-safe just because the header is scoped.
  if (invoice.supplier.companyId !== companyId || (invoice.purchaseOrder && (invoice.purchaseOrder.companyId !== companyId || invoice.purchaseOrder.supplierId !== invoice.supplierId))
    || (invoice.goodsReceipt && (invoice.goodsReceipt.companyId !== companyId || invoice.goodsReceipt.purchaseOrderId !== invoice.purchaseOrderId))
    || invoice.lines.some(line => line.product.companyId !== companyId
      || (line.goodsReceiptLine && line.goodsReceiptLine.goodsReceiptId !== invoice.goodsReceiptId))) {
    throw AppError.internal('Supplier invoice relationships are inconsistent', 'SUPPLIER_INVOICE_INTEGRITY_ERROR');
  }
  const { payloadHash: _hash, ...data } = invoice;
  return { ...data, ...Object.fromEntries(amounts.map(key => [key, invoice[key].toFixed(2)])),
    lines: invoice.lines.map(line => ({ ...line, quantity: line.quantity.toFixed(4), receivingUnitCost: line.receivingUnitCost?.toFixed(4) ?? null,
      ...Object.fromEntries([...lineAmounts, ...rates].map(key => [key, line[key].toFixed(2)])),
      goodsReceiptLine: line.goodsReceiptLine ? { ...line.goodsReceiptLine, receivedQuantity: line.goodsReceiptLine.receivedQuantity.toFixed(4) } : null })) };
}
function capacity(value: Decimal) {
  if (value.lt(0) || value.gt('9999999999999.99')) throw AppError.badRequest('Invoice amount exceeds supported capacity', 'INVALID_INVOICE_AMOUNT');
}

type BillingInput = Omit<CreateSupplierInvoiceInput, 'lines'> & {
  lines: (Omit<CreateSupplierInvoiceInput['lines'][number], 'unitPrice'> & { unitPrice: string | null })[];
};
// Shared validation and tax calculation for draft creation and finalization.
async function calculateBill(tx: Prisma.TransactionClient, companyId: string, input: BillingInput, lockReceipt = false) {
  const company = await tx.company.findUniqueOrThrow({ where: { id: companyId } });
  if (!['INR', 'AED'].includes(company.currency) || input.currency !== company.currency
    || (company.country === 'INDIA' ? company.currency !== 'INR' : company.country === 'UAE' ? company.currency !== 'AED' : true)) {
    throw AppError.badRequest('Invoice currency must match the supported company base currency', 'CURRENCY_MISMATCH');
  }
  await tx.$queryRaw`SELECT "id" FROM "suppliers" WHERE "id" = ${input.supplierId} AND "companyId" = ${companyId} FOR SHARE`;
  const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, companyId, isActive: true } });
  if (!supplier) throw AppError.notFound('Supplier not found', 'SUPPLIER_NOT_FOUND');
  await tx.$queryRaw`SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${input.purchaseOrderId} AND "companyId" = ${companyId} FOR SHARE`;
  const po = await tx.purchaseOrder.findFirst({ where: { id: input.purchaseOrderId, companyId }, include: { lines: true } });
  if (lockReceipt) {
    await tx.$queryRaw`SELECT "id" FROM "GoodsReceipt" WHERE "id" = ${input.goodsReceiptId} AND "companyId" = ${companyId} FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT "id" FROM "GoodsReceipt" WHERE "id" = ${input.goodsReceiptId} AND "companyId" = ${companyId} FOR SHARE`;
  }
  const grn = await tx.goodsReceipt.findFirst({ where: { id: input.goodsReceiptId, companyId }, include: { lines: { include: { product: true } } } });
  if (!po || !grn) throw AppError.notFound('Purchase order or goods receipt not found', 'RECEIVING_RECORD_NOT_FOUND');
  if (po.supplierId !== supplier.id || grn.purchaseOrderId !== po.id || grn.status !== 'COMPLETED' || po.status === 'CANCELLED') {
    throw AppError.badRequest('Supplier, purchase order and completed GRN must match', 'INVALID_RECEIVING_RELATIONSHIP');
  }
  if (po.currency !== company.currency || supplier.currency !== company.currency) throw AppError.badRequest('Receiving currency mismatch', 'CURRENCY_MISMATCH');
  const config = await tx.companyTaxConfig.findUnique({ where: { companyId } });
  const india = company.country === 'INDIA'; const regime = india ? 'GST' : 'VAT';
  if (supplier.country !== company.country || !config || config.taxRegime !== regime || !config.isRegistered
    || config.taxRegistrationStatus !== 'ACTIVE' || config.taxRegistrationType !== 'REGULAR' || supplier.taxRegistrationType !== 'REGULAR'
    || (india ? !TaxEngine.validateGSTIN(supplier.taxRegistrationNumber || undefined) || !TaxEngine.validateGSTIN(config.gstin || undefined)
      || !supplier.state?.trim() || !(config.state || company.state)?.trim()
      : !TaxEngine.validateTRN(supplier.taxRegistrationNumber || undefined) || !TaxEngine.validateTRN(config.trn || undefined))) {
    throw AppError.badRequest('Only explicitly configured regular domestic GST/VAT purchases are supported', 'UNSUPPORTED_PURCHASE_TAX');
  }
  const prepared = input.lines.map(line => {
    const received = grn.lines.find(row => row.id === line.goodsReceiptLineId);
    const poLine = received && po.lines.find(row => row.id === received.purchaseOrderLineId);
    if (!received || !poLine || received.productId !== line.productId || poLine.productId !== line.productId
      || received.product.companyId !== companyId || !received.product.isActive || received.product.productType !== 'GOODS') {
      throw AppError.badRequest('Invoice lines must match tenant-owned received goods and PO lines', 'INVALID_SUPPLIER_INVOICE_LINE');
    }
    if (received.product.currency !== company.currency) throw AppError.badRequest('Product currency mismatch', 'CURRENCY_MISMATCH');
    const qty = new D(line.quantity); const cost = new D(received.unitCost);
    if (!qty.isFinite() || qty.lte(0) || qty.gt(received.receivedQuantity) || cost.lt(0)) throw AppError.badRequest('Draft quantity exceeds this GRN line quantity', 'INVALID_DRAFT_QUANTITY');
    const price = line.unitPrice === null ? cost.toDecimalPlaces(2) : new D(line.unitPrice);
    const discount = new D(line.discountAmount); const gross = qty.mul(price);
    capacity(price); capacity(gross.toDecimalPlaces(2));
    if (discount.gt(gross)) throw AppError.badRequest('Discount exceeds line value', 'INVALID_INVOICE_DISCOUNT');
    const allowed: Record<string, string> = india ? { GST_STANDARD: '18', GST_REDUCED_12: '12', GST_REDUCED_5: '5', GST_HIGH_28: '28', GST_ZERO_RATED: '0', GST_EXEMPT: '0' }
      : { VAT_STANDARD: '5', VAT_ZERO_RATED: '0', VAT_EXEMPT: '0' };
    const category = received.product.taxCategory || '';
    if (!(category in allowed) || !new D(received.product.defaultTaxRate).eq(allowed[category])) {
      throw AppError.badRequest('Product tax category/rate is unsupported or inconsistent', 'UNSUPPORTED_PURCHASE_TAX');
    }
    return { line, received, price, qty, discount, category };
  });
  // For this restricted domestic mode, registered GST state codes determine treatment;
  // never classify taxes from spelling/casing differences in free-text state names.
  // Existing validators trim/case-normalize; use that same form for state prefixes
  // and persisted tax identifiers so accepted surrounding whitespace cannot change GST treatment.
  const supplierRegistration = supplier.taxRegistrationNumber!.trim().toUpperCase();
  const companyGstin = config.gstin?.trim().toUpperCase() ?? null;
  const companyTrn = config.trn?.trim() ?? null;
  const tax = TaxEngine.calculate({ sellerCountry: supplier.country, sellerState: india ? supplierRegistration.slice(0, 2) : supplier.state,
    sellerGstin: india ? supplierRegistration : null, sellerTrn: india ? null : supplierRegistration,
    customerCountry: company.country, customerState: india ? companyGstin!.slice(0, 2) : config.state || company.state,
    customerGstin: companyGstin, customerTrn: companyTrn, pricingMode: input.pricingMode },
  prepared.map(row => ({ quantity: row.qty, unitPrice: row.price, discountAmount: row.discount,
    taxRate: row.received.product.defaultTaxRate, taxCategory: row.category, hsnSac: row.received.product.hsnSac })));
  const subtotal = prepared.reduce((sum, row) => sum.add(row.qty.mul(row.price).toDecimalPlaces(2)), new D(0));
  capacity(subtotal);
  for (const key of ['subtotal', 'discountAmount', 'taxableAmount', 'totalTax', 'totalAmount'] as const) capacity(tax[key]);
  return { company, supplier, po, grn, prepared, tax, subtotal };
}
function financialData(bill: Awaited<ReturnType<typeof calculateBill>>) {
  const { tax, subtotal } = bill;
  return { subtotal, discountAmount: tax.discountAmount, taxableAmount: tax.taxableAmount, totalTax: tax.totalTax,
    cgstTotal: tax.cgstTotal, sgstTotal: tax.sgstTotal, igstTotal: tax.igstTotal, vatTotal: tax.vatTotal, totalAmount: tax.totalAmount,
    taxRegime: tax.taxRegime, taxTreatment: tax.taxTreatment, pricingMode: tax.pricingMode,
    supplierGstin: tax.sellerGstin, supplierTrn: tax.sellerTrn, companyGstin: tax.customerGstin, companyTrn: tax.customerTrn,
    paidAmount: 0, balanceAmount: tax.totalAmount };
}

function persistedDraftInput(invoice: Invoice) {
  const parsed = createSupplierInvoiceSchema.safeParse({
    requestId: invoice.requestId, supplierInvoiceNumber: invoice.supplierInvoiceNumber,
    supplierId: invoice.supplierId, purchaseOrderId: invoice.purchaseOrderId, goodsReceiptId: invoice.goodsReceiptId,
    invoiceDate: invoice.invoiceDate.toISOString().slice(0, 10), dueDate: invoice.dueDate.toISOString().slice(0, 10),
    currency: invoice.currency, taxMode: 'STANDARD_DOMESTIC', pricingMode: invoice.pricingMode, notes: invoice.notes,
    lines: invoice.lines.map(line => ({ goodsReceiptLineId: line.goodsReceiptLineId, productId: line.productId,
      quantity: line.quantity.toFixed(4), unitPrice: line.unitPrice.toFixed(2), discountAmount: line.discountAmount.toFixed(2) })),
  });
  if (!parsed.success) throw AppError.badRequest('Persisted draft inputs or GRN allocations are invalid', 'INVALID_SUPPLIER_INVOICE_DRAFT');
  return parsed.data;
}

export class SupplierInvoiceService {
  static async previewExisting(companyId:string,id:string){
    const invoice=await prisma.supplierInvoice.findFirst({where:{id,companyId},include});
    if(!invoice)throw AppError.notFound("Supplier invoice not found","SUPPLIER_INVOICE_NOT_FOUND");
    if(invoice.status!=="DRAFT")throw AppError.conflict("Only drafts can be previewed for finalization","INVALID_SUPPLIER_INVOICE_STATUS");
    return this.preview(companyId,persistedDraftInput(invoice));
  }
  static async preview(companyId: string, input: CreateSupplierInvoiceInput) {
    return prisma.$transaction(async tx => {
      const bill = await calculateBill(tx,companyId,{...input,lines:input.lines.map(l=>({...l,unitPrice:l.unitPrice ?? null}))});
      return { currency:bill.company.currency, ...Object.fromEntries(Object.entries(financialData(bill)).map(([k,v])=>[k,v instanceof Decimal?v.toFixed(2):v])),
        lines:bill.tax.lines.map(l=>({...Object.fromEntries(Object.entries(l).map(([k,v])=>[k,v instanceof Decimal?v.toFixed(k==='quantity'?4:2):v]))})) };
    });
  }
  static async receivingOptions(companyId:string,query:z.infer<typeof receivingOptionsSchema>) {
    return prisma.$transaction(async tx=>{
      const supplier=await tx.supplier.findFirst({where:{id:query.supplierId,companyId,isActive:true}});
      if(!supplier)throw AppError.notFound('Supplier not found','SUPPLIER_NOT_FOUND');
      const where:Prisma.GoodsReceiptWhereInput={companyId,status:'COMPLETED',purchaseOrder:{companyId,supplierId:supplier.id,status:{not:'CANCELLED'}},
        ...(query.search?{grnNumber:{contains:query.search,mode:'insensitive' as const}}:{})};
      const [rows,totalCount]=await Promise.all([tx.goodsReceipt.findMany({where,include:{purchaseOrder:{select:{id:true,poNumber:true,supplierId:true,currency:true}},
        lines:{include:{product:{select:{id:true,name:true,sku:true,companyId:true}}}}},orderBy:[{receiptDate:'desc'},{id:'desc'}],skip:(query.page-1)*query.limit,take:query.limit}),tx.goodsReceipt.count({where})]);
      const data=[];
      for(const row of rows){const lines=[];for(const line of row.lines){
        if(line.product.companyId!==companyId)throw AppError.internal('Receipt relationships are inconsistent','SUPPLIER_INVOICE_INTEGRITY_ERROR');
        const billed=await tx.supplierInvoiceLine.aggregate({where:{goodsReceiptLineId:line.id,supplierInvoice:{companyId,status:{in:['FINALIZED','PARTIALLY_PAID','PAID']}}},_sum:{quantity:true}});
        const remaining=new D(line.receivedQuantity).sub(billed._sum.quantity??0);
        if(remaining.lt(0))throw AppError.internal('Receipt billing allocations are inconsistent','SUPPLIER_INVOICE_INTEGRITY_ERROR');
        lines.push({id:line.id,productId:line.productId,product:line.product,receivedQuantity:line.receivedQuantity.toFixed(4),billedQuantity:new D(billed._sum.quantity??0).toFixed(4),remainingQuantity:remaining.toFixed(4),unitCost:line.unitCost.toFixed(4)});
      }data.push({id:row.id,companyId,grnNumber:row.grnNumber,purchaseOrderId:row.purchaseOrderId,poNumber:row.purchaseOrder.poNumber,currency:row.purchaseOrder.currency,lines});}
      return {data,meta:{page:query.page,limit:query.limit,totalCount,totalPages:Math.ceil(totalCount/query.limit)}};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }

  static async finalize(companyId: string, userId: string, id: string) {
    return prisma.$transaction(async tx => {
      // The invoice lock makes same-invoice retries safe; the GRN lock below serializes
      // competing invoices. No inventory service or nested transaction is called.
      await tx.$queryRaw`SELECT "id" FROM "SupplierInvoice" WHERE "id" = ${id} AND "companyId" = ${companyId} FOR UPDATE`;
      const invoice = await tx.supplierInvoice.findFirst({ where: { id, companyId }, include });
      if (!invoice) throw AppError.notFound('Supplier invoice not found', 'SUPPLIER_INVOICE_NOT_FOUND');
      if (['FINALIZED', 'PARTIALLY_PAID', 'PAID'].includes(invoice.status)) {
        if (!invoice.finalizedAt) throw AppError.conflict('Finalization metadata is inconsistent', 'SUPPLIER_INVOICE_INTEGRITY_ERROR');
        return { invoice: serialize(invoice, companyId), replayed: true };
      }
      if (invoice.status !== 'DRAFT' || invoice.finalizedAt || !invoice.paidAmount.eq(0)
        || await tx.supplierPayment.count({ where: { supplierInvoiceId: id } })) {
        throw AppError.conflict('Only an unpaid draft may be finalized', 'INVALID_SUPPLIER_INVOICE_STATUS');
      }
      // Revalidate persisted input; legacy/incomplete allocations cannot be finalized.
      const input = persistedDraftInput(invoice);
      const bill = await calculateBill(tx, companyId, { ...input, lines: input.lines.map(line => ({ ...line, unitPrice: line.unitPrice ?? null })) }, true);
      for (const row of bill.prepared) {
        const billed = await tx.supplierInvoiceLine.aggregate({
          where: { goodsReceiptLineId: row.received.id, supplierInvoice: { companyId,
            OR: [{ status: { in: ['FINALIZED', 'PARTIALLY_PAID', 'PAID'] } },
              { finalizedAt: { not: null }, status: { not: 'CANCELLED' } }] } },
          _sum: { quantity: true },
        });
        if (new D(billed._sum.quantity ?? 0).add(row.qty).gt(row.received.receivedQuantity)) {
          throw AppError.conflict('Invoice quantity exceeds the remaining unbilled receipt quantity', 'SUPPLIER_INVOICE_OVERBILLING');
        }
      }
      for (let index = 0; index < invoice.lines.length; index++) {
        await tx.supplierInvoiceLine.update({ where: { id: invoice.lines[index].id }, data: bill.tax.lines[index] });
      }
      const finalized = await tx.supplierInvoice.update({ where: { id }, data: {
        ...financialData(bill), status: 'FINALIZED', finalizedAt: new Date(),
      }, include });
      await tx.auditLog.create({ data: { companyId, userId, event: 'SUPPLIER_INVOICE_FINALIZED',
        details: { invoiceId: id, goodsReceiptId: invoice.goodsReceiptId, totalAmount: finalized.totalAmount.toFixed(2), currency: invoice.currency } } });
      return { invoice: serialize(finalized, companyId), replayed: false };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 10000, timeout: 20000 });
  }

  static async create(companyId: string, userId: string, input: CreateSupplierInvoiceInput) {
    const canonical = { ...input, notes: input.notes || null,
      lines: input.lines.map(line => ({ ...line, quantity: new D(line.quantity).toFixed(4),
        unitPrice: line.unitPrice === undefined ? null : new D(line.unitPrice).toFixed(2),
        discountAmount: new D(line.discountAmount).toFixed(2) })).sort((a, b) => a.goodsReceiptLineId.localeCompare(b.goodsReceiptLineId)) };
    const { requestId: _id, ...hashInput } = canonical;
    const payloadHash = createHash('sha256').update(JSON.stringify(hashInput)).digest('hex');
    try {
      return await prisma.$transaction(async tx => {
        await transactionLock(tx, `jaazex:supplier-invoice-request:${companyId}:${input.requestId}`);
        const replay = await tx.supplierInvoice.findUnique({ where: { companyId_requestId: { companyId, requestId: input.requestId } }, include });
        if (replay) {
          if (replay.payloadHash !== payloadHash) throw AppError.conflict('Request identifier already used with another payload', 'SUPPLIER_INVOICE_REQUEST_CONFLICT');
          return { invoice: serialize(replay, companyId), replayed: true };
        }
        await transactionLock(tx, `jaazex:supplier-invoice-reference:${companyId}:${input.supplierId}:${input.supplierInvoiceNumber}`);
        const duplicate = await tx.supplierInvoice.findUnique({ where: { companyId_supplierId_supplierInvoiceReferenceNormalized: {
          companyId, supplierId: input.supplierId, supplierInvoiceReferenceNormalized: input.supplierInvoiceNumber } } });
        if (duplicate) throw AppError.conflict('Supplier invoice reference already exists for this supplier', 'DUPLICATE_SUPPLIER_INVOICE_REFERENCE');
        const bill = await calculateBill(tx, companyId, { ...input, lines: canonical.lines });
        const { company, supplier, po, grn, prepared, tax } = bill;
        const internalRefNumber = await TenantSequenceService.generateCode(companyId, 'SUPPLIER_INVOICE', tx);
        const invoice = await tx.supplierInvoice.create({ data: {
          companyId, supplierId: supplier.id, purchaseOrderId: po.id, goodsReceiptId: grn.id,
          supplierInvoiceNumber: input.supplierInvoiceNumber, supplierInvoiceReferenceNormalized: input.supplierInvoiceNumber,
          requestId: input.requestId, payloadHash, internalRefNumber, createdByUserId: userId, status: 'DRAFT', currency: company.currency,
          invoiceDate: new Date(`${input.invoiceDate}T00:00:00.000Z`), dueDate: new Date(`${input.dueDate}T00:00:00.000Z`), notes: input.notes || null,
          ...financialData(bill),
          lines: { create: prepared.map((row, index) => ({ ...tax.lines[index], productId: row.line.productId,
            goodsReceiptLineId: row.received.id, receivingUnitCost: row.received.unitCost })) },
        }, include });
        // Strict write: failure aborts invoice, lines, allocations and numbering together.
        await tx.auditLog.create({ data: { companyId, userId, event: 'SUPPLIER_INVOICE_DRAFT_CREATED',
          details: { invoiceId: invoice.id, requestId: input.requestId, goodsReceiptId: grn.id, internalRefNumber } } });
        return { invoice: serialize(invoice, companyId), replayed: false };
      }, { maxWait: 10000, timeout: 20000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AppError.conflict('Supplier invoice uniqueness conflict', 'SUPPLIER_INVOICE_CONFLICT');
      }
      throw error;
    }
  }
  static async get(companyId: string, id: string) {
    const invoice = await prisma.supplierInvoice.findFirst({ where: { id, companyId }, include });
    if (!invoice) throw AppError.notFound('Supplier invoice not found', 'SUPPLIER_INVOICE_NOT_FOUND');
    return serialize(invoice, companyId);
  }
  static async list(companyId: string, query: z.infer<typeof listSupplierInvoicesSchema>) {
    const { page, limit, search, from, to, ...filters } = query;
    if(from && to && from>to)throw AppError.badRequest('Date range is invalid','INVALID_DATE_RANGE');
    const where:Prisma.SupplierInvoiceWhereInput = { companyId, ...filters,
      ...(from||to?{invoiceDate:{...(from?{gte:new Date(from+'T00:00:00.000Z')}:{ }),...(to?{lt:new Date(new Date(to+'T00:00:00.000Z').getTime()+86400000)}:{})}}:{}),
      ...(search?{OR:[{internalRefNumber:{contains:search,mode:'insensitive'}},{supplierInvoiceNumber:{contains:search,mode:'insensitive'}},{supplier:{companyId,name:{contains:search,mode:'insensitive'}}}]}:{}) };
    return prisma.$transaction(async tx => {
      const invoices = await tx.supplierInvoice.findMany({ where, include, orderBy: [{ invoiceDate: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit });
      const totalCount = await tx.supplierInvoice.count({ where });
      return { data: invoices.map(invoice => serialize(invoice, companyId)), meta: { page, limit, totalCount, totalPages: Math.ceil(totalCount / limit) } };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }
}
