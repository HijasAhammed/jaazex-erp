import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { goodsReceiptSchema } from '../validators/goods-receipt.validator';
import { GoodsReceiptService } from '../services/goods-receipt.service';
import { ResponseFormatter } from '../utils/api-response';

export async function createGoodsReceipt(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id).toLowerCase();
    const input = goodsReceiptSchema.parse(req.body);
    const result = await GoodsReceiptService.create(req.company!.id, req.user!.id, id, input);
    const { payloadHash: _hash, ...receipt } = result.receipt;
    ResponseFormatter.success(res, { receipt, replayed: result.replayed }, 'Goods receipt recorded', result.replayed ? 200 : 201);
  } catch (error) { next(error); }
}
export async function listGoodsReceipts(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id).toLowerCase();
    ResponseFormatter.success(res, await GoodsReceiptService.list(req.company!.id, id));
  } catch (error) { next(error); }
}
