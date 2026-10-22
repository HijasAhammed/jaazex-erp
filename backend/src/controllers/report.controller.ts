import { Request, Response, NextFunction } from 'express';
import { ReportService } from '../services/report.service';
import { ResponseFormatter } from '../utils/api-response';
import { CsvExporter } from '../utils/csv-exporter';
import {
  salesReportQuerySchema,
  purchasingReportQuerySchema,
  inventoryReportQuerySchema,
  taxSummaryReportQuerySchema,
} from '../validators/report.validator';

export class ReportController {
  /**
   * GET /api/v1/reports/sales
   */
  static async getSalesReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = salesReportQuerySchema.parse(req.query);

      const result = await ReportService.getSalesReport(companyId, query);

      if (query.format === 'csv') {
        const headers = [
          'Invoice Number',
          'Invoice Date',
          'Due Date',
          'Customer Code',
          'Customer Name',
          'Status',
          'Subtotal',
          'Total Tax',
          'Total Amount',
          'Paid Amount',
          'Balance Amount',
          'Payments Count',
        ];

        const rows = result.data.map((row) => [
          row.invoiceNumber,
          row.invoiceDate,
          row.dueDate,
          row.customerCode,
          row.customerName,
          row.status,
          row.subtotal,
          row.totalTax,
          row.totalAmount,
          row.paidAmount,
          row.balanceAmount,
          row.paymentCount,
        ]);

        const csvContent = CsvExporter.buildCsv(headers, rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="sales-report-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.status(200).send(csvContent);
        return;
      }

      ResponseFormatter.success(res, result, 'Sales report retrieved', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/purchasing
   */
  static async getPurchasingReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = purchasingReportQuerySchema.parse(req.query);

      const result = await ReportService.getPurchasingReport(companyId, query);

      if (query.format === 'csv') {
        let headers: string[] = [];
        let rows: (string | number | null | undefined)[][] = [];

        if (result.type === 'purchase_orders') {
          headers = ['PO Number', 'Order Date', 'Supplier Code', 'Supplier Name', 'Warehouse', 'Status', 'Total Amount', 'Lines Count'];
          rows = (result.data as any[]).map((r) => [
            r.orderNumber,
            r.orderDate,
            r.supplierCode,
            r.supplierName,
            r.warehouseName,
            r.status,
            r.totalAmount,
            r.linesCount,
          ]);
        } else if (result.type === 'goods_receipts') {
          headers = ['GRN Number', 'Received Date', 'PO Number', 'Supplier Name', 'Warehouse', 'Status', 'Lines Count'];
          rows = (result.data as any[]).map((r) => [
            r.grnNumber,
            r.receivedDate,
            r.poNumber,
            r.supplierName,
            r.warehouseName,
            r.status,
            r.linesCount,
          ]);
        } else if (result.type === 'supplier_bills') {
          headers = ['Ref Number', 'Bill Number', 'Invoice Date', 'Due Date', 'Supplier Name', 'PO Number', 'Status', 'Total Amount', 'Paid Amount', 'Balance Amount'];
          rows = (result.data as any[]).map((r) => [
            r.internalRefNumber,
            r.supplierInvoiceNumber,
            r.invoiceDate,
            r.dueDate,
            r.supplierName,
            r.poNumber,
            r.status,
            r.totalAmount,
            r.paidAmount,
            r.balanceAmount,
          ]);
        } else {
          headers = ['Payment Number', 'Payment Date', 'Supplier Name', 'Bill Ref', 'Amount', 'Payment Method', 'Reference Number'];
          rows = (result.data as any[]).map((r) => [
            r.paymentNumber,
            r.paymentDate,
            r.supplierName,
            r.billRefNumber,
            r.amount,
            r.paymentMethod,
            r.referenceNumber,
          ]);
        }

        const csvContent = CsvExporter.buildCsv(headers, rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="purchasing-report-${result.type}-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.status(200).send(csvContent);
        return;
      }

      ResponseFormatter.success(res, result, 'Purchasing report retrieved', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/inventory
   */
  static async getInventoryReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = inventoryReportQuerySchema.parse(req.query);

      const result = await ReportService.getInventoryReport(companyId, query);

      if (query.format === 'csv') {
        let headers: string[] = [];
        let rows: (string | number | null | undefined)[][] = [];

        if (result.type === 'balances') {
          headers = ['Product Name', 'SKU', 'Category', 'Unit', 'Warehouse', 'Location', 'Quantity', 'Unit Cost', 'Total Value', 'Status'];
          rows = (result.data as any[]).map((r) => [
            r.productName,
            r.sku,
            r.categoryName,
            r.unit,
            r.warehouseName,
            r.locationCode,
            r.quantity,
            r.unitCost,
            r.totalValue,
            r.stockStatus,
          ]);
        } else {
          headers = ['Date', 'Product Name', 'SKU', 'Warehouse', 'Location', 'Movement Type', 'Quantity', 'Balance After', 'Ref Type', 'Ref Number', 'Performed By'];
          rows = (result.data as any[]).map((r) => [
            r.date,
            r.productName,
            r.sku,
            r.warehouseName,
            r.locationCode,
            r.movementType,
            r.quantity,
            r.balanceAfter,
            r.referenceType,
            r.referenceNumber,
            r.performedByName,
          ]);
        }

        const csvContent = CsvExporter.buildCsv(headers, rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="inventory-report-${result.type}-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.status(200).send(csvContent);
        return;
      }

      ResponseFormatter.success(res, result, 'Inventory report retrieved', 200, result.meta);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/reports/tax-summary
   */
  static async getTaxSummaryReport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const companyId = req.company!.id;
      const query = taxSummaryReportQuerySchema.parse(req.query);

      const result = await ReportService.getTaxSummaryReport(companyId, query);

      if (query.format === 'csv') {
        const headers = [
          'Invoice Number',
          'Invoice Date',
          'Tax Treatment',
          'Taxable Amount',
          'CGST Amount',
          'SGST Amount',
          'IGST Amount',
          'VAT Amount',
          'Total Tax',
          'Total Amount',
        ];

        const rows = result.data.map((r) => [
          r.invoiceNumber,
          r.invoiceDate,
          r.taxTreatment,
          r.taxableAmount,
          r.cgstAmount,
          r.sgstAmount,
          r.igstAmount,
          r.vatAmount,
          r.totalTax,
          r.totalAmount,
        ]);

        const csvContent = CsvExporter.buildCsv(headers, rows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="tax-summary-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.status(200).send(csvContent);
        return;
      }

      ResponseFormatter.success(res, result, 'Tax summary report retrieved', 200);
    } catch (err) {
      next(err);
    }
  }
}

