import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { CreateExpenseInput, UpdateExpenseInput, expenseQuery } from '../validators/expense.validator';

const include = { category: true, supplier: { select: { id: true, companyId: true, name: true, supplierCode: true } } } as const;
type Row = Prisma.ExpenseGetPayload<{ include: typeof include }>;
function dto(row: Row, companyId: string) {
  if (row.companyId !== companyId || row.category.companyId !== companyId || (row.supplier && row.supplier.companyId !== companyId)) {
    throw AppError.forbidden('Expense ownership is inconsistent', 'TENANT_ISOLATION_VIOLATION');
  }
  return { id: row.id, companyId: row.companyId, expenseNumber: row.expenseNumber,
    category: { id: row.category.id, code: row.category.code, name: row.category.name },
    supplier: row.supplier ? { id: row.supplier.id, name: row.supplier.name, supplierCode: row.supplier.supplierCode } : null,
    amount: row.amount.toFixed(2), currency: row.currency, expenseDate: row.expenseDate.toISOString().slice(0, 10),
    description: row.description, reference: row.reference, version: row.version, createdById: row.createdById,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
function editable(input: CreateExpenseInput | UpdateExpenseInput) {
  return { categoryId: input.categoryId, supplierId: input.supplierId ?? null,
    amount: new Prisma.Decimal(input.amount), expenseDate: new Date(input.expenseDate + 'T00:00:00.000Z'),
    description: input.description, reference: input.reference || null };
}
async function references(tx: Prisma.TransactionClient, companyId: string, input: CreateExpenseInput | UpdateExpenseInput) {
  const category = await tx.expenseCategory.findFirst({ where: { id: input.categoryId, companyId, isActive: true } });
  if (!category) throw AppError.notFound('Active company expense category not found', 'EXPENSE_CATEGORY_NOT_FOUND');
  if (input.supplierId) {
    const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, companyId, isActive: true } });
    if (!supplier) throw AppError.notFound('Active company supplier not found', 'SUPPLIER_NOT_FOUND');
  }
}
async function companyLock(tx: Prisma.TransactionClient, companyId: string, actorId: string) {
  await tx.$queryRaw`SELECT "id" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
  const company = await tx.company.findUnique({ where: { id: companyId } });
  if (!company || company.status !== 'ACTIVE') throw AppError.forbidden('Active company required', 'COMPANY_INACTIVE');
  if (!['INR', 'AED'].includes(company.currency)) throw AppError.badRequest('Expense currency must be INR or AED', 'EXPENSE_CURRENCY_UNSUPPORTED');
  if (!await tx.user.findFirst({ where: { id: actorId, companyId, status: 'ACTIVE' }, select: { id: true } })) {
    throw AppError.forbidden('Active company user required', 'ACCOUNT_INACTIVE');
  }
  return company;
}

export class ExpenseService {
  static async categories(companyId: string) {
    return prisma.expenseCategory.findMany({ where: { companyId, isActive: true },
      select: { id: true, companyId: true, code: true, name: true }, orderBy: { name: 'asc' } });
  }
  static async createCategory(companyId: string, actorId: string, input: { code: string; name: string }) {
    try {
      return await prisma.$transaction(async tx => {
        await companyLock(tx, companyId, actorId);
        const category = await tx.expenseCategory.create({ data: { companyId, ...input } });
        await tx.auditLog.create({ data: { companyId, userId: actorId, event: 'EXPENSE_CATEGORY_CREATED', details: { categoryId: category.id, ...input } } });
        return { id: category.id, companyId, code: category.code, name: category.name };
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw AppError.conflict('Category code already exists', 'EXPENSE_CATEGORY_DUPLICATE');
      throw error;
    }
  }
  static async create(companyId: string, actorId: string, input: CreateExpenseInput) {
    return prisma.$transaction(async tx => {
      const company = await companyLock(tx, companyId, actorId);
      const data = editable(input);
      const payloadHash = createHash('sha256').update(JSON.stringify({ categoryId: data.categoryId, supplierId: data.supplierId,
        amount: data.amount.toFixed(2), currency: company.currency, expenseDate: input.expenseDate,
        description: data.description, reference: data.reference })).digest('hex');
      const existing = await tx.expense.findUnique({ where: { companyId_requestId: { companyId, requestId: input.requestId } }, include });
      if (existing) {
        if (existing.payloadHash !== payloadHash) throw AppError.conflict('Request ID already used for another expense payload', 'EXPENSE_REQUEST_CONFLICT');
        return { expense: dto(existing, companyId), replayed: true };
      }
      await references(tx, companyId, input);
      const expenseNumber = await TenantSequenceService.generateCode(companyId, 'EXPENSE', tx);
      const row = await tx.expense.create({ data: { companyId, createdById: actorId, currency: company.currency,
        expenseNumber, requestId: input.requestId, payloadHash, ...data }, include });
      const expense = dto(row, companyId);
      await tx.auditLog.create({ data: { companyId, userId: actorId, event: 'EXPENSE_CREATED',
        details: { expenseId: row.id, after: expense } } });
      return { expense, replayed: false };
    });
  }
  static async update(companyId: string, actorId: string, id: string, input: UpdateExpenseInput) {
    return prisma.$transaction(async tx => {
      const company = await companyLock(tx, companyId, actorId);
      const row = await tx.expense.findFirst({ where: { id, companyId }, include });
      if (!row) throw AppError.notFound('Company expense not found', 'EXPENSE_NOT_FOUND');
      if (row.version !== input.version) throw AppError.conflict('Expense changed; reload before editing', 'EXPENSE_VERSION_CONFLICT');
      if (row.currency !== company.currency) throw AppError.conflict('Company currency no longer matches the recorded expense', 'EXPENSE_CURRENCY_CONFLICT');
      await references(tx, companyId, input);
      const before = dto(row, companyId);
      const changed = await tx.expense.updateMany({ where: { id, companyId, version: input.version }, data: { ...editable(input), version: { increment: 1 } } });
      if (changed.count !== 1) throw AppError.conflict('Expense changed; reload before editing', 'EXPENSE_VERSION_CONFLICT');
      const updated = await tx.expense.findFirst({ where: { id, companyId }, include });
      if (!updated) throw AppError.internal('Updated expense could not be read');
      const expense = dto(updated, companyId);
      await tx.auditLog.create({ data: { companyId, userId: actorId, event: 'EXPENSE_UPDATED', details: { expenseId: id, before, after: expense } } });
      return expense;
    });
  }
  static async list(companyId: string, query: z.infer<typeof expenseQuery>) {
    const where: Prisma.ExpenseWhereInput = { companyId,
      ...(query.categoryId ? { categoryId: query.categoryId } : {}), ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.from || query.to ? { expenseDate: { ...(query.from ? { gte: new Date(query.from + 'T00:00:00Z') } : {}),
        ...(query.to ? { lte: new Date(query.to + 'T00:00:00Z') } : {}) } } : {}),
      ...(query.search ? { OR: ['expenseNumber', 'description', 'reference'].map(field => ({ [field]: { contains: query.search, mode: 'insensitive' } })) } : {}) };
    return prisma.$transaction(async tx => {
      const rows = await tx.expense.findMany({ where, include, orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.limit, take: query.limit });
      const total = await tx.expense.count({ where });
      return { data: rows.map(row => dto(row, companyId)), meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
    }, { isolationLevel: 'RepeatableRead' });
  }
  static async detail(companyId: string, id: string) {
    return prisma.$transaction(async tx => {
      const row = await tx.expense.findFirst({ where: { id, companyId }, include });
      if (!row) throw AppError.notFound('Company expense not found', 'EXPENSE_NOT_FOUND');
      const history = await tx.auditLog.findMany({ where: { companyId, event: { in: ['EXPENSE_CREATED', 'EXPENSE_UPDATED'] },
        details: { path: ['expenseId'], equals: id } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 51,
        select: { id: true, event: true, userId: true, createdAt: true, details: true } });
      return { expense: dto(row, companyId), history: history.slice(0, 50), hasMoreHistory: history.length > 50 };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
