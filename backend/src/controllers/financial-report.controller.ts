import { Request, Response, NextFunction } from 'express';
import { FinancialReportService } from '../services/financial-report.service';
import { ResponseFormatter } from '../utils/api-response';
import {
  trialBalanceQuerySchema,
  profitAndLossQuerySchema,
  balanceSheetQuerySchema,
} from '../validators/financial-report.validator';

export class FinancialReportController {
  /**
   * GET /api/v1/accounting/reports/trial-balance
   */
  static async getTrialBalance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = trialBalanceQuerySchema.parse(req.query);

      const report = await FinancialReportService.getTrialBalance(companyId, query.asOfDate);

      if (query.format === 'csv') {
        const csv = FinancialReportService.exportTrialBalanceCsv(report);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="trial-balance-${report.asOfDate}.csv"`);
        res.status(200).send(csv);
        return;
      }

      ResponseFormatter.success(res, report);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/accounting/reports/profit-loss
   */
  static async getProfitAndLoss(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = profitAndLossQuerySchema.parse(req.query);

      const report = await FinancialReportService.getProfitAndLoss(
        companyId,
        query.startDate,
        query.endDate
      );

      if (query.format === 'csv') {
        const csv = FinancialReportService.exportProfitAndLossCsv(report);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="profit-and-loss-${report.endDate}.csv"`);
        res.status(200).send(csv);
        return;
      }

      ResponseFormatter.success(res, report);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/accounting/reports/balance-sheet
   */
  static async getBalanceSheet(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = balanceSheetQuerySchema.parse(req.query);

      const report = await FinancialReportService.getBalanceSheet(companyId, query.asOfDate);

      if (query.format === 'csv') {
        const csv = FinancialReportService.exportBalanceSheetCsv(report);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="balance-sheet-${report.asOfDate}.csv"`);
        res.status(200).send(csv);
        return;
      }

      ResponseFormatter.success(res, report);
    } catch (error) {
      next(error);
    }
  }
}
