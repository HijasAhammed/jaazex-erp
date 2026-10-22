import { createHash } from 'node:crypto';
import { accountingMoney } from '../utils/accounting-money';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { AppError } from '../utils/app-error';
import { TenantSequenceService } from './tenant-sequence.service';
import { AuditEvents } from '../constants/audit-events';
import {
  CreateAccountInput,
  UpdateAccountInput,
  AccountQuery,
  CreateJournalEntryInput,
  UpdateJournalEntryInput,
  JournalEntryQuery,
  JournalLineInput,
  CreateAccountingPeriodInput,
  UpdateCompanyAccountMappingsInput,
} from '../validators/accounting.validator';

type JournalLineValues = Omit<JournalLineInput, 'debit' | 'credit'> & { debit: Prisma.Decimal.Value; credit: Prisma.Decimal.Value };

export class AccountingService {
  private static async journalTransaction<T>(companyId: string, operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    try {
      return await prisma.$transaction(async tx => {
        // Serialize journal writes per tenant before replay/state reads, including draft edits.
        await tx.$queryRaw`SELECT "id" FROM "companies" WHERE "id" = ${companyId} FOR UPDATE`;
        return operation(tx);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const target = error.meta?.target;
        const journalTargets = ['companyId,requestId', 'companyId,sourceType,sourceId', 'companyId,entryNumber'];
        const journalIndexes = ['journal_entries_companyId_requestId_key', 'journal_entries_companyId_sourceType_sourceId_key', 'journal_entries_companyId_entryNumber_key'];
        if ((!error.meta?.modelName || error.meta.modelName === 'JournalEntry') &&
          ((Array.isArray(target) && journalTargets.includes(target.join(','))) ||
            (typeof target === 'string' && journalIndexes.includes(target)))) {
          throw AppError.conflict('Journal uniqueness conflict; reload the original record', 'JOURNAL_UNIQUE_CONFLICT');
        }
      }
      throw error;
    }
  }

  private static checkRequestId(requestId?: string) {
    if (requestId !== undefined && (!requestId.trim() || requestId.length > 200)) {
      throw AppError.badRequest('Invalid journal request ID', 'INVALID_REQUEST_ID');
    }
  }

  private static journalFingerprint(input: CreateJournalEntryInput, currency: string) {
    return createHash('sha256').update(JSON.stringify({
      entryDate: input.entryDate, description: input.description, reference: input.reference || null,
      status: input.status, currency, sourceType: input.sourceType || null, sourceId: input.sourceId || null,
      lines: input.lines.map(line => ({ accountId: line.accountId, debit: accountingMoney(line.debit).toFixed(2),
        credit: accountingMoney(line.credit).toFixed(2), description: line.description || null })),
    })).digest('hex');
  }

  private static async sourceReplay(tx: Prisma.TransactionClient, companyId: string, sourceType: string, sourceId: string, requestId?: string) {
    this.checkRequestId(requestId);
    if (requestId) {
      const byRequest = await tx.journalEntry.findFirst({ where: { companyId, requestId }, include: { lines: true } });
      if (byRequest) {
        if (byRequest.status !== 'POSTED' || byRequest.sourceType !== sourceType || byRequest.sourceId !== sourceId) {
          throw AppError.conflict('Request ID belongs to a different journal operation', 'JOURNAL_REQUEST_CONFLICT');
        }
        return byRequest;
      }
    }
    const bySource = await tx.journalEntry.findFirst({ where: { companyId, sourceType, sourceId }, include: { lines: true } });
    if (bySource && bySource.status !== 'POSTED') {
      throw AppError.conflict('Source is linked to an unposted journal', 'JOURNAL_SOURCE_CONFLICT');
    }
    return bySource;
  }

  private static async validateSourceJournal(tx: Prisma.TransactionClient, companyId: string, currency: string, lines: JournalLineValues[], expected: Prisma.Decimal) {
    const company = await tx.company.findUnique({ where: { id: companyId }, select: { currency: true } });
    if (!company || !['INR', 'AED'].includes(currency) || company.currency !== currency) {
      throw AppError.badRequest('Journal currency must match company currency', 'CURRENCY_MISMATCH');
    }
    const validated = await this.validateJournalLines(tx, companyId, lines, true);
    if (!validated.totalDebit.eq(expected) || !validated.totalCredit.eq(expected)) {
      throw AppError.badRequest('Journal lines disagree with header totals', 'JOURNAL_TOTAL_MISMATCH');
    }
  }
  // Mandatory audit writes stay on the caller's transaction and propagate failures.
  // This typed boundary also checks payloads when legacy transaction callers use any.
  private static async writeAudit(
    tx: Pick<Prisma.TransactionClient, 'auditLog'>,
    args: Prisma.AuditLogCreateArgs
  ) {
    return tx.auditLog.create(args);
  }
  // ==========================================
  // CHART OF ACCOUNTS
  // ==========================================

  static async listAccounts(companyId: string, query: AccountQuery) {
    const where: any = { companyId };

    if (query.type) {
      where.type = query.type;
    }
    if (query.isGroup !== undefined) {
      where.isGroup = query.isGroup;
    }
    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }
    if (query.parentId !== undefined) {
      where.parentId = query.parentId === '' ? null : query.parentId;
    }
    if (query.search) {
      where.OR = [
        { code: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const accounts = await (prisma as any).account.findMany({
      where,
      orderBy: [{ code: 'asc' }],
      include: {
        parent: {
          select: { id: true, code: true, name: true },
        },
      },
    });

    return accounts;
  }

  static async getAccount(companyId: string, accountId: string) {
    const account = await (prisma as any).account.findFirst({
      where: { id: accountId, companyId },
      include: {
        parent: {
          select: { id: true, code: true, name: true },
        },
        children: {
          select: { id: true, code: true, name: true, type: true, isGroup: true, isActive: true },
          orderBy: { code: 'asc' },
        },
      },
    });

    if (!account) {
      throw AppError.notFound('Account not found', 'ACCOUNT_NOT_FOUND');
    }

    return account;
  }

  static async createAccount(companyId: string, actorId: string, input: CreateAccountInput) {
    return prisma.$transaction(async (tx: any) => {
      // 1. Check duplicate code within company
      const existing = await tx.account.findFirst({
        where: { companyId, code: input.code },
      });
      if (existing) {
        throw AppError.conflict(
          `Account with code '${input.code}' already exists for this company`,
          'ACCOUNT_CODE_EXISTS'
        );
      }

      // 2. Validate parent account if provided
      if (input.parentId) {
        const parent = await tx.account.findFirst({
          where: { id: input.parentId, companyId },
        });
        if (!parent) {
          throw AppError.notFound('Parent account not found', 'PARENT_ACCOUNT_NOT_FOUND');
        }
        if (!parent.isGroup) {
          throw AppError.badRequest(
            'Parent account must be configured as a grouping account',
            'PARENT_MUST_BE_GROUP'
          );
        }
        if (parent.type !== input.type) {
          throw AppError.badRequest(
            `Child account type '${input.type}' must match parent account type '${parent.type}'`,
            'ACCOUNT_TYPE_MISMATCH'
          );
        }
      }

      const account = await tx.account.create({
        data: {
          companyId,
          code: input.code,
          name: input.name,
          type: input.type,
          parentId: input.parentId || null,
          isGroup: input.isGroup,
          isActive: input.isActive,
          description: input.description || null,
        },
      });

      // Audit Log
      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.GL_ACCOUNT_CREATED,
          details: { entity: 'ACCOUNT', entityId: account.id,
            code: account.code,
            name: account.name,
            type: account.type,
            isGroup: account.isGroup,
          },
        },
      });

      return account;
    });
  }

  static async updateAccount(
    companyId: string,
    actorId: string,
    accountId: string,
    input: UpdateAccountInput
  ) {
    return prisma.$transaction(async (tx: any) => {
      const account = await tx.account.findFirst({
        where: { id: accountId, companyId },
      });
      if (!account) {
        throw AppError.notFound('Account not found', 'ACCOUNT_NOT_FOUND');
      }

      // Check if account is used in any posted journal entries
      const usedInPosted = await tx.journalLine.findFirst({
        where: {
          accountId,
          journalEntry: {
            companyId,
            status: 'POSTED',
          },
        },
      });

      if (usedInPosted) {
        if (input.type && input.type !== account.type) {
          throw AppError.badRequest(
            'Cannot change account type because it is already used in posted journal entries',
            'ACCOUNT_IMMUTABLE_ONCE_POSTED'
          );
        }
        if (input.isGroup === true && !account.isGroup) {
          throw AppError.badRequest(
            'Cannot convert a posting account with posted entries into a grouping account',
            'CANNOT_CONVERT_POSTED_ACCOUNT_TO_GROUP'
          );
        }
      }

      // Validate parent if updating parentId
      if (input.parentId !== undefined) {
        if (input.parentId === accountId) {
          throw AppError.badRequest('An account cannot be its own parent', 'CIRCULAR_PARENT_REFERENCE');
        }
        if (input.parentId) {
          const parent = await tx.account.findFirst({
            where: { id: input.parentId, companyId },
          });
          if (!parent) {
            throw AppError.notFound('Parent account not found', 'PARENT_ACCOUNT_NOT_FOUND');
          }
          if (!parent.isGroup) {
            throw AppError.badRequest('Parent account must be a grouping account', 'PARENT_MUST_BE_GROUP');
          }
          const targetType = input.type || account.type;
          if (parent.type !== targetType) {
            throw AppError.badRequest(
              `Child account type '${targetType}' must match parent account type '${parent.type}'`,
              'ACCOUNT_TYPE_MISMATCH'
            );
          }
        }
      }

      // If making inactive, verify no active child accounts exist
      if (input.isActive === false && account.isGroup) {
        const activeChildren = await tx.account.count({
          where: { parentId: accountId, companyId, isActive: true },
        });
        if (activeChildren > 0) {
          throw AppError.badRequest(
            'Cannot deactivate a grouping account that has active child accounts',
            'CANNOT_DEACTIVATE_GROUP_WITH_CHILDREN'
          );
        }
      }

      const updated = await tx.account.update({
        where: { id: accountId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.parentId !== undefined ? { parentId: input.parentId || null } : {}),
          ...(input.isGroup !== undefined ? { isGroup: input.isGroup } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.GL_ACCOUNT_UPDATED,
          details: { entity: 'ACCOUNT', entityId: accountId,
            changes: input,
          },
        },
      });

      return updated;
    });
  }

  // ==========================================
  // GENERAL LEDGER & JOURNAL ENTRIES
  // ==========================================

  static async listJournalEntries(companyId: string, query: JournalEntryQuery) {
    const where: any = { companyId };

    if (query.status) {
      where.status = query.status;
    }
    if (query.sourceType) {
      where.sourceType = query.sourceType;
    }
    if (query.sourceId) {
      where.sourceId = query.sourceId;
    }
    if (query.startDate || query.endDate) {
      where.entryDate = {};
      if (query.startDate) {
        where.entryDate.gte = new Date(query.startDate + 'T00:00:00.000Z');
      }
      if (query.endDate) {
        where.entryDate.lte = new Date(query.endDate + 'T23:59:59.999Z');
      }
    }
    if (query.search) {
      where.OR = [
        { entryNumber: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
        { reference: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;

    const [entries, total] = await Promise.all([
      (prisma as any).journalEntry.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ entryDate: 'desc' }, { entryNumber: 'desc' }],
        include: {
          createdBy: { select: { id: true, name: true, email: true } },
          postedBy: { select: { id: true, name: true, email: true } },
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      }),
      (prisma as any).journalEntry.count({ where }),
    ]);

    return {
      entries,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  static async getJournalEntry(companyId: string, id: string) {
    const entry = await (prisma as any).journalEntry.findFirst({
      where: { id, companyId },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        postedBy: { select: { id: true, name: true, email: true } },
        lines: {
          include: {
            account: { select: { id: true, code: true, name: true, type: true, isGroup: true } },
          },
        },
      },
    });

    if (!entry) {
      throw AppError.notFound('Journal entry not found', 'JOURNAL_ENTRY_NOT_FOUND');
    }

    return entry;
  }

  static async createJournalEntry(
    companyId: string,
    actorId: string,
    input: CreateJournalEntryInput
  ) {
    return this.journalTransaction(companyId, async (tx: any) => {
      // 1. Company check and lock
      const company = await tx.company.findUnique({
        where: { id: companyId },
        select: { id: true, currency: true, status: true },
      });
      if (!company || company.status !== 'ACTIVE') {
        throw AppError.forbidden('Active company required', 'COMPANY_INACTIVE');
      }

      // Idempotency check if requestId is provided
      this.checkRequestId(input.requestId);
      if (!['INR', 'AED'].includes(company.currency)) {
        throw AppError.badRequest('Unsupported accounting currency', 'CURRENCY_MISMATCH');
      }
      if (input.sourceType && input.sourceType !== 'MANUAL') {
        throw AppError.badRequest('Use the source-document posting endpoint', 'RESERVED_JOURNAL_SOURCE');
      }
      const payloadHash = this.journalFingerprint(input, company.currency);
      if (input.requestId) {
        const existing = await tx.journalEntry.findFirst({
          where: { companyId, requestId: input.requestId },
          include: { lines: true },
        });
        if (existing) {
          if (!existing.payloadHash || existing.payloadHash !== payloadHash) {
            throw AppError.conflict('Request ID payload does not match its original journal', 'JOURNAL_REQUEST_CONFLICT');
          }
          return { ...existing, replayed: true };
        }
      }

      // Period Validation: Enforce closed period lockout if posting
      const entryDate = new Date(input.entryDate + 'T00:00:00.000Z');
      if (input.status === 'POSTED') {
        await this.assertPeriodOpen(tx, companyId, entryDate);
      }

      // 2. Validate Lines & Balanced Accounting
      const { totalDebit, totalCredit, validatedLines } = await this.validateJournalLines(
        tx,
        companyId,
        input.lines,
        input.status === 'POSTED'
      );

      // Generate sequence code
      const entryNumber = await TenantSequenceService.generateCode(
        companyId,
        'JOURNAL_ENTRY' as any,
        tx
      );

      const isPosting = input.status === 'POSTED';

      const journalEntry = await tx.journalEntry.create({
        data: {
          companyId,
          entryNumber,
          entryDate,
          status: input.status,
          currency: company.currency,
          description: input.description,
          reference: input.reference || null,
          totalDebit: new Prisma.Decimal(totalDebit.toFixed(2)),
          totalCredit: new Prisma.Decimal(totalCredit.toFixed(2)),
          createdById: actorId,
          postedById: isPosting ? actorId : null,
          postedAt: isPosting ? new Date() : null,
          requestId: input.requestId || null,
          payloadHash: input.requestId ? payloadHash : null,
          sourceType: input.sourceType || null,
          sourceId: input.sourceId || null,
          lines: {
            create: validatedLines.map((l) => ({
              accountId: l.accountId,
              debit: accountingMoney(l.debit),
              credit: accountingMoney(l.credit),
              description: l.description || null,
            })),
          },
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      // Audit Log
      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: isPosting ? AuditEvents.JOURNAL_ENTRY_POSTED : AuditEvents.JOURNAL_ENTRY_CREATED,
          details: { entity: 'JOURNAL_ENTRY', entityId: journalEntry.id,
            entryNumber: journalEntry.entryNumber,
            status: journalEntry.status,
            totalDebit: totalDebit.toFixed(2),
            totalCredit: totalCredit.toFixed(2),
            sourceType: input.sourceType,
            sourceId: input.sourceId,
          },
        },
      });

      return journalEntry;
    });
  }

  static async updateJournalEntry(
    companyId: string,
    actorId: string,
    id: string,
    input: UpdateJournalEntryInput
  ) {
    return this.journalTransaction(companyId, async (tx: any) => {
      const entry = await tx.journalEntry.findFirst({
        where: { id, companyId },
        include: { lines: true },
      });

      if (!entry) {
        throw AppError.notFound('Journal entry not found', 'JOURNAL_ENTRY_NOT_FOUND');
      }

      // Check immutable posted rule
      if (entry.status === 'POSTED') {
        throw AppError.badRequest(
          'Posted journal entries are strictly immutable and cannot be updated or deleted',
          'POSTED_JOURNAL_IMMUTABLE'
        );
      }

      const existingTotals = await this.validateJournalLines(tx, companyId, entry.lines, false);
      let totalDebit = existingTotals.totalDebit;
      let totalCredit = existingTotals.totalCredit;
      let validatedLines: any[] | null = null;

      if (input.lines) {
        const val = await this.validateJournalLines(tx, companyId, input.lines, false);
        totalDebit = val.totalDebit;
        totalCredit = val.totalCredit;
        validatedLines = val.validatedLines;

        await tx.journalLine.deleteMany({
          where: { journalEntryId: id },
        });
      }

      const updated = await tx.journalEntry.update({
        where: { id },
        data: {
          ...(input.entryDate ? { entryDate: new Date(input.entryDate + 'T00:00:00.000Z') } : {}),
          ...(input.description ? { description: input.description } : {}),
          ...(input.reference !== undefined ? { reference: input.reference || null } : {}),
          totalDebit: new Prisma.Decimal(totalDebit.toFixed(2)),
          totalCredit: new Prisma.Decimal(totalCredit.toFixed(2)),
          ...(validatedLines
            ? {
                lines: {
                  create: validatedLines.map((l) => ({
                    accountId: l.accountId,
                    debit: accountingMoney(l.debit),
                    credit: accountingMoney(l.credit),
                    description: l.description || null,
                  })),
                },
              }
            : {}),
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.JOURNAL_ENTRY_UPDATED,
          details: { entity: 'JOURNAL_ENTRY', entityId: id, changes: input },
        },
      });

      return updated;
    });
  }

  static async postJournalEntry(companyId: string, actorId: string, id: string) {
    return this.journalTransaction(companyId, async (tx: any) => {
      const entry = await tx.journalEntry.findFirst({
        where: { id, companyId },
        include: { lines: true },
      });

      if (!entry) {
        throw AppError.notFound('Journal entry not found', 'JOURNAL_ENTRY_NOT_FOUND');
      }

      // Check replay / duplicate posting
      if (entry.status === 'POSTED') {
        return { ...entry, replayed: true };
      }

      // Enforce open period for entryDate
      await this.assertPeriodOpen(tx, companyId, entry.entryDate);

      // Re-validate all lines at posting time
      const linesInput: JournalLineValues[] = entry.lines.map((l: any) => ({
        accountId: l.accountId,
        debit: accountingMoney(l.debit),
        credit: accountingMoney(l.credit),
        description: l.description,
      }));

      const { totalDebit, totalCredit } = await this.validateJournalLines(
        tx,
        companyId,
        linesInput,
        true // strict posting validation
      );

      const posted = await tx.journalEntry.update({
        where: { id },
        data: {
          status: 'POSTED',
          totalDebit: new Prisma.Decimal(totalDebit.toFixed(2)),
          totalCredit: new Prisma.Decimal(totalCredit.toFixed(2)),
          postedById: actorId,
          postedAt: new Date(),
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.JOURNAL_ENTRY_POSTED,
          details: { entity: 'JOURNAL_ENTRY', entityId: id,
            entryNumber: posted.entryNumber,
            totalDebit: totalDebit.toFixed(2),
            totalCredit: totalCredit.toFixed(2),
            postedAt: posted.postedAt?.toISOString() ?? null,
          },
        },
      });

      return posted;
    });
  }

  // ==========================================
  // TASK 6B-1: ACCOUNTING PERIODS
  // ==========================================

  static async listAccountingPeriods(companyId: string) {
    return (prisma as any).accountingPeriod.findMany({
      where: { companyId },
      orderBy: [{ startDate: 'desc' }],
      include: {
        closedBy: { select: { id: true, name: true, email: true } },
      },
    });
  }

  static async createAccountingPeriod(
    companyId: string,
    actorId: string,
    input: CreateAccountingPeriodInput
  ) {
    return prisma.$transaction(async (tx: any) => {
      const newStart = new Date(input.startDate + 'T00:00:00.000Z');
      const newEnd = new Date(input.endDate + 'T23:59:59.999Z');

      // Check non-overlapping periods within the company
      const overlapping = await tx.accountingPeriod.findFirst({
        where: {
          companyId,
          AND: [
            { startDate: { lte: newEnd } },
            { endDate: { gte: newStart } },
          ],
        },
      });

      if (overlapping) {
        throw AppError.conflict(
          `Accounting period dates overlap with existing period '${overlapping.name}' (${overlapping.startDate.toISOString().slice(0, 10)} to ${overlapping.endDate.toISOString().slice(0, 10)})`,
          'ACCOUNTING_PERIOD_OVERLAP'
        );
      }

      const period = await tx.accountingPeriod.create({
        data: {
          companyId,
          name: input.name,
          startDate: newStart,
          endDate: newEnd,
          status: 'OPEN',
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.ACCOUNTING_PERIOD_CREATED,
          details: { entity: 'ACCOUNTING_PERIOD', entityId: period.id,
            name: period.name,
            startDate: input.startDate,
            endDate: input.endDate,
          },
        },
      });

      return period;
    });
  }

  static async closeAccountingPeriod(companyId: string, actorId: string, periodId: string) {
    return prisma.$transaction(async (tx: any) => {
      const period = await tx.accountingPeriod.findFirst({
        where: { id: periodId, companyId },
      });

      if (!period) {
        throw AppError.notFound('Accounting period not found', 'PERIOD_NOT_FOUND');
      }

      if (period.status === 'CLOSED') {
        return { ...period, replayed: true };
      }

      const closed = await tx.accountingPeriod.update({
        where: { id: periodId },
        data: {
          status: 'CLOSED',
          closedById: actorId,
          closedAt: new Date(),
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.ACCOUNTING_PERIOD_CLOSED,
          details: { entity: 'ACCOUNTING_PERIOD', entityId: periodId,
            name: period.name,
            closedAt: closed.closedAt?.toISOString() ?? null,
          },
        },
      });

      return closed;
    });
  }

  /**
   * Period assertion: rejects posting if transaction date falls inside a CLOSED period.
   */
  static async assertPeriodOpen(tx: any, companyId: string, transactionDate: Date) {
    const closedPeriod = await tx.accountingPeriod.findFirst({
      where: {
        companyId,
        status: 'CLOSED',
        startDate: { lte: transactionDate },
        endDate: { gte: transactionDate },
      },
    });

    if (closedPeriod) {
      throw AppError.badRequest(
        `Cannot post financial entry: transaction date ${transactionDate.toISOString().slice(0, 10)} falls within closed accounting period '${closedPeriod.name}'`,
        'ACCOUNTING_PERIOD_CLOSED'
      );
    }
  }

  // ==========================================
  // TASK 6B-1: ACCOUNT MAPPINGS CONFIGURATION
  // ==========================================

  static async getAccountMappings(companyId: string) {
    const mappings = await (prisma as any).companyAccountMapping.findUnique({
      where: { companyId },
      include: {
        accountsReceivable: { select: { id: true, code: true, name: true, type: true, isActive: true } },
        salesRevenue: { select: { id: true, code: true, name: true, type: true, isActive: true } },
        outputTaxLiability: { select: { id: true, code: true, name: true, type: true, isActive: true } },
        defaultBankAccount: { select: { id: true, code: true, name: true, type: true, isActive: true } },
      },
    });

    return mappings;
  }

  static async updateAccountMappings(
    companyId: string,
    actorId: string,
    input: UpdateCompanyAccountMappingsInput
  ) {
    return prisma.$transaction(async (tx: any) => {
      // Validate all accounts belong to the same company, are active, non-grouping, and have appropriate classifications
      const accounts = await tx.account.findMany({
        where: {
          id: {
            in: [
              input.accountsReceivableId,
              input.salesRevenueId,
              input.outputTaxLiabilityId,
              input.defaultBankAccountId,
            ],
          },
          companyId,
        },
      });

      const accMap = new Map<string, any>(accounts.map((a: any) => [a.id, a]));

      const ar = accMap.get(input.accountsReceivableId);
      if (!ar || !ar.isActive || ar.isGroup || ar.type !== 'ASSET') {
        throw AppError.badRequest(
          'Accounts Receivable must be an active, non-grouping ASSET account belonging to this company',
          'INVALID_AR_ACCOUNT'
        );
      }

      const rev = accMap.get(input.salesRevenueId);
      if (!rev || !rev.isActive || rev.isGroup || rev.type !== 'INCOME') {
        throw AppError.badRequest(
          'Sales Revenue must be an active, non-grouping INCOME account belonging to this company',
          'INVALID_REVENUE_ACCOUNT'
        );
      }

      const tax = accMap.get(input.outputTaxLiabilityId);
      if (!tax || !tax.isActive || tax.isGroup || tax.type !== 'LIABILITY') {
        throw AppError.badRequest(
          'Output Tax Liability must be an active, non-grouping LIABILITY account belonging to this company',
          'INVALID_TAX_ACCOUNT'
        );
      }

      const bank = accMap.get(input.defaultBankAccountId);
      if (!bank || !bank.isActive || bank.isGroup || bank.type !== 'ASSET') {
        throw AppError.badRequest(
          'Default Bank/Cash account must be an active, non-grouping ASSET account belonging to this company',
          'INVALID_BANK_ACCOUNT'
        );
      }

      if (input.accountsPayableId) {
        const ap = await tx.account.findFirst({ where: { id: input.accountsPayableId, companyId, isActive: true, isGroup: false, type: 'LIABILITY' } });
        if (!ap) throw AppError.badRequest('Accounts Payable must be an active, non-grouping LIABILITY account', 'INVALID_AP_ACCOUNT');
      }

      if (input.inputTaxCreditId) {
        const itc = await tx.account.findFirst({ where: { id: input.inputTaxCreditId, companyId, isActive: true, isGroup: false, type: 'ASSET' } });
        if (!itc) throw AppError.badRequest('Input Tax Credit must be an active, non-grouping ASSET account', 'INVALID_INPUT_TAX_ACCOUNT');
      }

      if (input.inventoryClearingAccountId) {
        const inv = await tx.account.findFirst({ where: { id: input.inventoryClearingAccountId, companyId, isActive: true, isGroup: false, type: 'ASSET' } });
        if (!inv) throw AppError.badRequest('Inventory Clearing must be an active, non-grouping ASSET account', 'INVALID_INVENTORY_CLEARING_ACCOUNT');
      }

      const mapping = await tx.companyAccountMapping.upsert({
        where: { companyId },
        create: {
          companyId,
          accountsReceivableId: input.accountsReceivableId,
          salesRevenueId: input.salesRevenueId,
          outputTaxLiabilityId: input.outputTaxLiabilityId,
          defaultBankAccountId: input.defaultBankAccountId,
          accountsPayableId: input.accountsPayableId || null,
          inputTaxCreditId: input.inputTaxCreditId || null,
          inventoryClearingAccountId: input.inventoryClearingAccountId || null,
        },
        update: {
          accountsReceivableId: input.accountsReceivableId,
          salesRevenueId: input.salesRevenueId,
          outputTaxLiabilityId: input.outputTaxLiabilityId,
          defaultBankAccountId: input.defaultBankAccountId,
          ...(input.accountsPayableId !== undefined ? { accountsPayableId: input.accountsPayableId || null } : {}),
          ...(input.inputTaxCreditId !== undefined ? { inputTaxCreditId: input.inputTaxCreditId || null } : {}),
          ...(input.inventoryClearingAccountId !== undefined ? { inventoryClearingAccountId: input.inventoryClearingAccountId || null } : {}),
        },
        include: {
          accountsReceivable: true,
          salesRevenue: true,
          outputTaxLiability: true,
          defaultBankAccount: true,
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.ACCOUNT_MAPPINGS_UPDATED,
          details: { entity: 'ACCOUNT_MAPPING', entityId: mapping.id, input },
        },
      });

      return mapping;
    });
  }

  // ==========================================
  // TASK 6B-1: SALES INVOICE POSTING
  // ==========================================

  static async postSalesInvoiceToLedger(
    companyId: string,
    actorId: string,
    invoiceId: string,
    requestId?: string
  ) {
    return this.journalTransaction(companyId, async (tx: any) => {
      // 1. Check if journal entry already exists for this invoice (replay protection)
      const existingJournal = await this.sourceReplay(tx, companyId, 'SALES_INVOICE', invoiceId, requestId);

      if (existingJournal) {
        return { journal: existingJournal, replayed: true };
      }

      // 2. Fetch and lock invoice
      const invoice = await tx.salesInvoice.findFirst({
        where: { id: invoiceId, companyId },
        include: { customer: true },
      });

      if (!invoice) {
        throw AppError.notFound('Sales invoice not found', 'INVOICE_NOT_FOUND');
      }

      if (invoice.status !== 'FINALIZED' && invoice.status !== 'PARTIALLY_PAID' && invoice.status !== 'PAID') {
        throw AppError.badRequest(
          `Only finalized or paid invoices can be posted to General Ledger (current status: ${invoice.status})`,
          'INVOICE_NOT_FINALIZED'
        );
      }

      // 3. Fetch account mappings
      const mappings = await tx.companyAccountMapping.findUnique({
        where: { companyId },
      });

      if (!mappings) {
        throw AppError.badRequest(
          'Company account mappings not configured. Please configure Accounts Receivable, Sales Revenue, and Tax accounts first.',
          'ACCOUNT_MAPPINGS_NOT_CONFIGURED'
        );
      }

      // 4. Validate accounting period for invoiceDate
      await this.assertPeriodOpen(tx, companyId, invoice.invoiceDate);

      // 5. Build authoritative double-entry lines
      // Debit: Accounts Receivable (totalAmount)
      // Credit: Sales Revenue (taxableAmount or subtotal - discount)
      // Credit: Output Tax Liability (totalTax)
      const totalAmount = accountingMoney(invoice.totalAmount);
      const totalTax = accountingMoney(invoice.totalTax ?? 0);
      const netRevenue = accountingMoney(totalAmount.minus(totalTax));

      if (totalAmount.lte(0)) {
        throw AppError.badRequest('Invoice total must be greater than zero to post to General Ledger', 'INVALID_INVOICE_TOTAL');
      }

      const lines: JournalLineValues[] = [
        {
          accountId: mappings.accountsReceivableId,
          debit: totalAmount,
          credit: 0,
          description: `A/R for Invoice ${invoice.invoiceNumber} - ${invoice.customer?.name || ''}`,
        },
        {
          accountId: mappings.salesRevenueId,
          debit: 0,
          credit: netRevenue,
          description: `Sales Revenue for Invoice ${invoice.invoiceNumber}`,
        },
      ];

      if (totalTax.gt(0)) {
        lines.push({
          accountId: mappings.outputTaxLiabilityId,
          debit: 0,
          credit: totalTax,
          description: `Output Tax Liability for Invoice ${invoice.invoiceNumber}`,
        });
      }

      // 6. Create POSTED journal entry
      await this.validateSourceJournal(tx, companyId, invoice.currency, lines, totalAmount);
      const entryNumber = await TenantSequenceService.generateCode(companyId, 'JOURNAL_ENTRY' as any, tx);

      const journalEntry = await tx.journalEntry.create({
        data: {
          companyId,
          entryNumber,
          entryDate: invoice.invoiceDate,
          status: 'POSTED',
          currency: invoice.currency,
          description: `Sales Invoice ${invoice.invoiceNumber}`,
          reference: invoice.invoiceNumber,
          totalDebit: new Prisma.Decimal(totalAmount.toFixed(2)),
          totalCredit: new Prisma.Decimal(totalAmount.toFixed(2)),
          createdById: actorId,
          postedById: actorId,
          postedAt: new Date(),
          requestId: requestId || null,
          sourceType: 'SALES_INVOICE',
          sourceId: invoiceId,
          lines: {
            create: lines.map((l) => ({
              accountId: l.accountId,
              debit: accountingMoney(l.debit),
              credit: accountingMoney(l.credit),
              description: l.description,
            })),
          },
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.INVOICE_POSTED_TO_LEDGER,
          details: { entity: 'JOURNAL_ENTRY', entityId: journalEntry.id,
            invoiceId,
            invoiceNumber: invoice.invoiceNumber,
            entryNumber: journalEntry.entryNumber,
            totalAmount: totalAmount.toFixed(2),
          },
        },
      });

      return { journal: journalEntry, replayed: false };
    });
  }

  // ==========================================
  // TASK 6B-1: CUSTOMER PAYMENT POSTING
  // ==========================================

  static async postCustomerPaymentToLedger(
    companyId: string,
    actorId: string,
    paymentId: string,
    requestId?: string
  ) {
    return this.journalTransaction(companyId, async (tx: any) => {
      // 1. Replay check
      const existingJournal = await this.sourceReplay(tx, companyId, 'CUSTOMER_PAYMENT', paymentId, requestId);

      if (existingJournal) {
        return { journal: existingJournal, replayed: true };
      }

      // 2. Fetch payment
      const payment = await tx.customerPayment.findFirst({
        where: { id: paymentId, companyId },
        include: {
          customer: true,
          salesInvoice: true,
        },
      });

      if (!payment) {
        throw AppError.notFound('Customer payment not found', 'PAYMENT_NOT_FOUND');
      }

      // 3. Fetch account mappings
      const mappings = await tx.companyAccountMapping.findUnique({
        where: { companyId },
      });

      if (!mappings) {
        throw AppError.badRequest(
          'Company account mappings not configured. Please configure Bank and Accounts Receivable accounts first.',
          'ACCOUNT_MAPPINGS_NOT_CONFIGURED'
        );
      }

      // 4. Validate accounting period
      await this.assertPeriodOpen(tx, companyId, payment.paymentDate);

      // 5. Build double-entry lines:
      // Debit: Bank/Cash account (amount)
      // Credit: Accounts Receivable (amount)
      const amount = accountingMoney(payment.amount);
      if (amount.lte(0)) {
        throw AppError.badRequest('Payment amount must be greater than zero to post to General Ledger', 'INVALID_PAYMENT_AMOUNT');
      }

      const lines: JournalLineValues[] = [
        {
          accountId: mappings.defaultBankAccountId,
          debit: amount,
          credit: 0,
          description: `Bank receipt for Payment ${payment.paymentNumber} (${payment.paymentMethod})`,
        },
        {
          accountId: mappings.accountsReceivableId,
          debit: 0,
          credit: amount,
          description: `A/R clearance for Payment ${payment.paymentNumber} against Invoice ${payment.salesInvoice?.invoiceNumber || ''}`,
        },
      ];

      // 6. Create POSTED journal entry
      await this.validateSourceJournal(tx, companyId, payment.currency, lines, amount);
      const entryNumber = await TenantSequenceService.generateCode(companyId, 'JOURNAL_ENTRY' as any, tx);

      const journalEntry = await tx.journalEntry.create({
        data: {
          companyId,
          entryNumber,
          entryDate: payment.paymentDate,
          status: 'POSTED',
          currency: payment.currency,
          description: `Customer Payment ${payment.paymentNumber}`,
          reference: payment.referenceNumber || payment.paymentNumber,
          totalDebit: new Prisma.Decimal(amount.toFixed(2)),
          totalCredit: new Prisma.Decimal(amount.toFixed(2)),
          createdById: actorId,
          postedById: actorId,
          postedAt: new Date(),
          requestId: requestId || null,
          sourceType: 'CUSTOMER_PAYMENT',
          sourceId: paymentId,
          lines: {
            create: lines.map((l) => ({
              accountId: l.accountId,
              debit: accountingMoney(l.debit),
              credit: accountingMoney(l.credit),
              description: l.description,
            })),
          },
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.PAYMENT_POSTED_TO_LEDGER,
          details: { entity: 'JOURNAL_ENTRY', entityId: journalEntry.id,
            paymentId,
            paymentNumber: payment.paymentNumber,
            entryNumber: journalEntry.entryNumber,
            amount: amount.toFixed(2),
          },
        },
      });

      return { journal: journalEntry, replayed: false };
    });
  }

  // ==========================================
  // TASK 6B-2: SUPPLIER BILL POSTING
  // ==========================================

  static async postSupplierBillToLedger(
    companyId: string,
    actorId: string,
    billId: string,
    requestId?: string
  ) {
    return this.journalTransaction(companyId, async (tx: any) => {
      const existingJournal = await this.sourceReplay(tx, companyId, 'SUPPLIER_INVOICE', billId, requestId);

      if (existingJournal) {
        return { journal: existingJournal, replayed: true };
      }

      const bill = await tx.supplierInvoice.findFirst({
        where: { id: billId, companyId },
        include: { supplier: true, goodsReceipt: true },
      });

      if (!bill) {
        throw AppError.notFound('Supplier bill not found', 'SUPPLIER_INVOICE_NOT_FOUND');
      }

      if (bill.status !== 'FINALIZED' && bill.status !== 'PARTIALLY_PAID' && bill.status !== 'PAID') {
        throw AppError.badRequest(
          'Only finalized or paid supplier bills can be posted to General Ledger',
          'SUPPLIER_INVOICE_NOT_FINALIZED'
        );
      }

      const mappings = await tx.companyAccountMapping.findUnique({
        where: { companyId },
      });

      if (!mappings || !mappings.accountsPayableId) {
        throw AppError.badRequest(
          'Accounts Payable account mapping is not configured. Please configure Accounts Payable in Subledger Account Mappings.',
          'ACCOUNTS_PAYABLE_MAPPING_NOT_CONFIGURED'
        );
      }

      if (!mappings.inventoryClearingAccountId) {
        throw AppError.badRequest(
          'Inventory Clearing account mapping is not configured. Per inventory policy, inventory purchases cannot be automatically booked to operating expenses.',
          'INVENTORY_CLEARING_MAPPING_NOT_CONFIGURED'
        );
      }

      await this.assertPeriodOpen(tx, companyId, bill.invoiceDate);

      const totalAmount = accountingMoney(bill.totalAmount);
      const totalTax = accountingMoney(bill.totalTax ?? 0);
      const netExpenseOrClearing = accountingMoney(totalAmount.minus(totalTax));

      if (totalAmount.lte(0)) {
        throw AppError.badRequest('Supplier bill total must be greater than zero to post to General Ledger', 'INVALID_BILL_TOTAL');
      }

      const lines: JournalLineValues[] = [
        {
          accountId: mappings.inventoryClearingAccountId,
          debit: netExpenseOrClearing,
          credit: 0,
          description: 'Inventory clearing for Supplier Bill ' + bill.internalRefNumber + ' (Vendor: ' + (bill.supplier?.name || '') + ')',
        },
        {
          accountId: mappings.accountsPayableId,
          debit: 0,
          credit: totalAmount,
          description: 'A/P for Supplier Bill ' + bill.internalRefNumber,
        },
      ];

      if (totalTax.gt(0)) {
        // FAIL-CLOSED GUARD: Prevent automatic balance-sheet tax credit claims without approved tax eligibility classification
        throw AppError.badRequest(
          `Taxed supplier bill ${bill.internalRefNumber} contains tax amount of ${totalTax.toFixed(2)}, but automated input tax credit recognition is blocked pending an approved corporate tax eligibility and recovery classification policy. Tax cannot be automatically debited to balance sheet asset account.`,
          'INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED'
        );
      }

      await this.validateSourceJournal(tx, companyId, bill.currency, lines, totalAmount);
      const entryNumber = await TenantSequenceService.generateCode(companyId, 'JOURNAL_ENTRY' as any, tx);

      const journalEntry = await tx.journalEntry.create({
        data: {
          companyId,
          entryNumber,
          entryDate: bill.invoiceDate,
          status: 'POSTED',
          currency: bill.currency,
          description: 'Supplier Bill ' + bill.internalRefNumber,
          reference: bill.internalRefNumber,
          totalDebit: new Prisma.Decimal(totalAmount.toFixed(2)),
          totalCredit: new Prisma.Decimal(totalAmount.toFixed(2)),
          createdById: actorId,
          postedById: actorId,
          postedAt: new Date(),
          requestId: requestId || null,
          sourceType: 'SUPPLIER_INVOICE',
          sourceId: billId,
          lines: {
            create: lines.map((l) => ({
              accountId: l.accountId,
              debit: accountingMoney(l.debit),
              credit: accountingMoney(l.credit),
              description: l.description,
            })),
          },
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.SUPPLIER_INVOICE_POSTED_TO_LEDGER,
          details: { entity: 'JOURNAL_ENTRY', entityId: journalEntry.id,
            billId,
            internalRefNumber: bill.internalRefNumber,
            entryNumber: journalEntry.entryNumber,
            totalAmount: totalAmount.toFixed(2),
          },
        },
      });

      return { journal: journalEntry, replayed: false };
    });
  }

  // ==========================================
  // TASK 6B-2: SUPPLIER PAYMENT POSTING
  // ==========================================

  static async postSupplierPaymentToLedger(
    companyId: string,
    actorId: string,
    paymentId: string,
    requestId?: string
  ) {
    return this.journalTransaction(companyId, async (tx: any) => {
      const existingJournal = await this.sourceReplay(tx, companyId, 'SUPPLIER_PAYMENT', paymentId, requestId);

      if (existingJournal) {
        return { journal: existingJournal, replayed: true };
      }

      const payment = await tx.supplierPayment.findFirst({
        where: { id: paymentId, companyId },
        include: {
          supplier: true,
          supplierInvoice: true,
        },
      });

      if (!payment) {
        throw AppError.notFound('Supplier payment not found', 'SUPPLIER_PAYMENT_NOT_FOUND');
      }

      const mappings = await tx.companyAccountMapping.findUnique({
        where: { companyId },
      });

      if (!mappings || !mappings.accountsPayableId || !mappings.defaultBankAccountId) {
        throw AppError.badRequest(
          'Accounts Payable and Default Bank account mappings must both be configured before posting supplier payments.',
          'ACCOUNT_MAPPINGS_NOT_CONFIGURED'
        );
      }

      await this.assertPeriodOpen(tx, companyId, payment.paymentDate);

      const amount = accountingMoney(payment.amount);
      if (amount.lte(0)) {
        throw AppError.badRequest('Payment amount must be greater than zero to post to General Ledger', 'INVALID_PAYMENT_AMOUNT');
      }

      const lines: JournalLineValues[] = [
        {
          accountId: mappings.accountsPayableId,
          debit: amount,
          credit: 0,
          description: 'A/P clearance for Supplier Payment ' + payment.paymentNumber,
        },
        {
          accountId: mappings.defaultBankAccountId,
          debit: 0,
          credit: amount,
          description: 'Bank disbursement for Supplier Payment ' + payment.paymentNumber,
        },
      ];

      await this.validateSourceJournal(tx, companyId, payment.currency, lines, amount);
      const entryNumber = await TenantSequenceService.generateCode(companyId, 'JOURNAL_ENTRY' as any, tx);

      const journalEntry = await tx.journalEntry.create({
        data: {
          companyId,
          entryNumber,
          entryDate: payment.paymentDate,
          status: 'POSTED',
          currency: payment.currency,
          description: 'Supplier Payment ' + payment.paymentNumber,
          reference: payment.referenceNumber || payment.paymentNumber,
          totalDebit: new Prisma.Decimal(amount.toFixed(2)),
          totalCredit: new Prisma.Decimal(amount.toFixed(2)),
          createdById: actorId,
          postedById: actorId,
          postedAt: new Date(),
          requestId: requestId || null,
          sourceType: 'SUPPLIER_PAYMENT',
          sourceId: paymentId,
          lines: {
            create: lines.map((l) => ({
              accountId: l.accountId,
              debit: accountingMoney(l.debit),
              credit: accountingMoney(l.credit),
              description: l.description,
            })),
          },
        },
        include: {
          lines: {
            include: {
              account: { select: { id: true, code: true, name: true, type: true } },
            },
          },
        },
      });

      await this.writeAudit(tx, {
        data: {
          companyId,
          userId: actorId,
          event: AuditEvents.SUPPLIER_PAYMENT_POSTED_TO_LEDGER,
          details: { entity: 'JOURNAL_ENTRY', entityId: journalEntry.id,
            paymentId,
            paymentNumber: payment.paymentNumber,
            entryNumber: journalEntry.entryNumber,
            amount: amount.toFixed(2),
          },
        },
      });

      return { journal: journalEntry, replayed: false };
    });
  }

  // ==========================================
  // TASK 6B-2: EXPENSE TO LEDGER BLOCKED STATUS
  // ==========================================

  static async postExpenseToLedger(companyId: string, expenseId: string) {
    throw AppError.badRequest(
      'Expense-to-ledger posting is currently blocked pending an approved corporate recognition policy (accrual payable vs direct disbursement, settlement evidence, and tax deduction).',
      'EXPENSE_POSTING_POLICY_BLOCKED'
    );
  }

  // ==========================================
  // ACCOUNTING LINE VALIDATION HELPER
  // ==========================================

  private static async validateJournalLines(
    tx: any,
    companyId: string,
    lines: JournalLineValues[],
    requireBalancedAndPosting: boolean
  ) {
    if (!lines || lines.length < 2) {
      throw AppError.badRequest(
        'A journal entry must contain at least 2 lines (debits and credits)',
        'MINIMUM_TWO_LINES_REQUIRED'
      );
    }

    let totalDebit = new Prisma.Decimal(0);
    let totalCredit = new Prisma.Decimal(0);
    const validatedLines: JournalLineValues[] = [];

    const accountIds = Array.from(new Set(lines.map((l) => l.accountId)));
    const accounts = await tx.account.findMany({
      where: {
        id: { in: accountIds },
        companyId,
      },
    });

    const accountMap = new Map<string, any>(accounts.map((a: any) => [a.id, a]));

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;

      const acc = accountMap.get(line.accountId);
      if (!acc) {
        throw AppError.badRequest(
          `Line ${lineNum}: Account not found or belongs to another company`,
          'CROSS_COMPANY_OR_INVALID_ACCOUNT'
        );
      }

      if (acc.isGroup) {
        throw AppError.badRequest(
          `Line ${lineNum}: Account '${acc.code} - ${acc.name}' is a grouping account and cannot have journal entries posted to it`,
          'CANNOT_POST_TO_GROUP_ACCOUNT'
        );
      }
      if (!acc.isActive) {
        throw AppError.badRequest(
          `Line ${lineNum}: Account '${acc.code} - ${acc.name}' is inactive`,
          'CANNOT_POST_TO_INACTIVE_ACCOUNT'
        );
      }

      const debit = accountingMoney(line.debit);
      const credit = accountingMoney(line.credit);

      if (debit.lt(0) || credit.lt(0)) {
        throw AppError.badRequest(
          `Line ${lineNum}: Negative amounts are not allowed`,
          'NEGATIVE_AMOUNTS_REJECTED'
        );
      }

      if (debit.isZero() && credit.isZero()) {
        throw AppError.badRequest(
          `Line ${lineNum}: Line must have either a debit or credit amount`,
          'ZERO_AMOUNT_LINE_REJECTED'
        );
      }

      if (debit.gt(0) && credit.gt(0)) {
        throw AppError.badRequest(
          `Line ${lineNum}: A single line cannot have both debit and credit amounts`,
          'LINE_CANNOT_HAVE_BOTH_DEBIT_AND_CREDIT'
        );
      }

      totalDebit = accountingMoney(totalDebit.plus(debit));
      totalCredit = accountingMoney(totalCredit.plus(credit));

      validatedLines.push({
        accountId: line.accountId,
        debit,
        credit,
        description: line.description,
      });
    }




    if (requireBalancedAndPosting) {
      if (totalDebit.lte(0) || totalCredit.lte(0)) {
        throw AppError.badRequest(
          'Total journal entry amounts must be greater than zero',
          'ALL_ZERO_JOURNAL_REJECTED'
        );
      }

      if (!totalDebit.eq(totalCredit)) {
        throw AppError.badRequest(
          `Total Debits (${totalDebit.toFixed(2)}) must equal Total Credits (${totalCredit.toFixed(2)})`,
          'UNBALANCED_JOURNAL_ENTRY'
        );
      }
    }

    return { totalDebit, totalCredit, validatedLines };
  }
}
