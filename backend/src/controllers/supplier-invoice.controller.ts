import { Request, Response, NextFunction } from 'express';
import { createSupplierInvoiceSchema, listSupplierInvoicesSchema, receivingOptionsSchema, supplierInvoiceId } from '../validators/supplier-invoice.validator';
import { SupplierInvoiceService } from '../services/supplier-invoice.service';
import { AppError } from '../utils/app-error';
import { ResponseFormatter } from '../utils/api-response';

export async function createSupplierInvoice(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await SupplierInvoiceService.create(req.company!.id, req.user!.id, createSupplierInvoiceSchema.parse(req.body));
    ResponseFormatter.success(res, result, 'Supplier invoice draft saved', result.replayed ? 200 : 201);
  } catch (error) { next(error); }
}
export async function getSupplierInvoice(req: Request, res: Response, next: NextFunction) {
  try { ResponseFormatter.success(res, await SupplierInvoiceService.get(req.company!.id, supplierInvoiceId.parse(req.params.id))); }
  catch (error) { next(error); }
}
export async function listSupplierInvoices(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await SupplierInvoiceService.list(req.company!.id, listSupplierInvoicesSchema.parse(req.query));
    ResponseFormatter.success(res, result.data, 'Supplier invoice drafts retrieved', 200, result.meta);
  } catch (error) { next(error); }
}

export async function finalizeSupplierInvoice(req: Request, res: Response, next: NextFunction) {
  try {
    if (req.body && Object.keys(req.body).length) {
      throw AppError.badRequest('Finalization accepts no financial overrides', 'INVALID_FINALIZATION_PAYLOAD');
    }
    const result = await SupplierInvoiceService.finalize(req.company!.id, req.user!.id, supplierInvoiceId.parse(req.params.id));
    ResponseFormatter.success(res, result, result.replayed ? 'Supplier invoice already finalized' : 'Supplier invoice finalized');
  } catch (error) { next(error); }
}

export async function previewSupplierInvoice(req:Request,res:Response,next:NextFunction){try{ResponseFormatter.success(res,await SupplierInvoiceService.preview(req.company!.id,createSupplierInvoiceSchema.parse(req.body)));}catch(e){next(e);}}
export async function supplierReceivingOptions(req:Request,res:Response,next:NextFunction){try{const result=await SupplierInvoiceService.receivingOptions(req.company!.id,receivingOptionsSchema.parse(req.query));ResponseFormatter.success(res,result.data,undefined,200,result.meta);}catch(e){next(e);}}

export async function previewExistingSupplierInvoice(req:Request,res:Response,next:NextFunction){try{ResponseFormatter.success(res,await SupplierInvoiceService.previewExisting(req.company!.id,supplierInvoiceId.parse(req.params.id)));}catch(e){next(e);}}
