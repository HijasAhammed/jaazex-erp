import { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '../config/database';

export type MasterEntityType =
  | 'EXPENSE'
  | 'CUSTOMER'
  | 'SUPPLIER'
  | 'PRODUCT_CATEGORY'
  | 'UNIT'
  | 'PRODUCT'
  | 'WAREHOUSE'
  | 'STOCK_TRANSFER'
  | 'SALES_ORDER'
  | 'SALES_INVOICE'
  | 'CUSTOMER_PAYMENT'
  | 'PURCHASE_ORDER'
  | 'GOODS_RECEIPT'
  | 'SUPPLIER_INVOICE'
  | 'SUPPLIER_PAYMENT'
  | 'QUOTATION'
  | 'JOURNAL_ENTRY';

const PREFIX_MAP: Record<MasterEntityType, string> = {
  EXPENSE: 'EXP',
  CUSTOMER: 'CUS',
  SUPPLIER: 'SUP',
  PRODUCT_CATEGORY: 'CAT',
  UNIT: 'UNT',
  PRODUCT: 'PRD',
  WAREHOUSE: 'WH',
  STOCK_TRANSFER: 'TRF',
  SALES_ORDER: 'SO',
  SALES_INVOICE: 'INV',
  CUSTOMER_PAYMENT: 'PAY',
  PURCHASE_ORDER: 'PO',
  GOODS_RECEIPT: 'GRN',
  SUPPLIER_INVOICE: 'SINV',
  SUPPLIER_PAYMENT: 'SPAY',
  QUOTATION: 'QTN',
  JOURNAL_ENTRY: 'JRN',
};

export class TenantSequenceService {
  /**
   * Generates an atomic, concurrency-safe sequential code for a company.
   * Example: JZX-CUS-000001, JZX-SUP-000001, JZX-JRN-000001
   */
  static async generateCode(
    companyId: string,
    entityType: MasterEntityType,
    tx?: Prisma.TransactionClient
  ): Promise<string> {
    const client = tx || prisma;
    const prefix = PREFIX_MAP[entityType];

    const result = await client.$queryRaw<{ lastSequence: number }[]>`
      INSERT INTO "tenant_sequences" ("id", "companyId", "entityType", "lastSequence", "updatedAt")
      VALUES (gen_random_uuid()::text, ${companyId}, ${entityType}, 1, NOW())
      ON CONFLICT ("companyId", "entityType")
      DO UPDATE SET "lastSequence" = "tenant_sequences"."lastSequence" + 1, "updatedAt" = NOW()
      RETURNING "lastSequence";
    `;

    const seqNumber = result[0]?.lastSequence ?? 1;
    const padded = String(seqNumber).padStart(6, '0');
    return `JZX-${prefix}-${padded}`;
  }
}
