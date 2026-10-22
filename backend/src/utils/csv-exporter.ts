/**
 * CSV Exporter with Formula-Injection Prevention (RFC 4180 compliant)
 *
 * Security Requirements:
 * - Sanitizes cells starting with formula trigger characters: '=', '+', '-', '@', '\t', '\r'
 * - Prefixes dangerous characters with an apostrophe/single quote (') to neutralize spreadsheet execution.
 * - Escapes double quotes by doubling them ("").
 * - Wraps fields in double quotes if they contain commas, newlines, or quotes.
 * - Does not expose internal sensitive fields (passwords, tokens, hashes).
 */

import { AppError } from './app-error';
import { MAX_CSV_BYTES, MAX_EXPORT_ROWS, assertReportRows } from './report-bounds';
export class CsvExporter {
  /**
   * Escape and sanitize a single CSV cell value
   */
  static sanitizeCell(val: unknown): string {
    if (val === null || val === undefined) {
      return '';
    }

    let str = String(val);

    // Prevent formula injection (CSV injection / CWE-1236)
    // If string begins with =, +, -, @, tab, or carriage return, prepend a single quote
    if (/^(?:[\s\u0000-\u001f]*[=+\-@]|[\t\r\n])/.test(str)) {
      str = `'${str}`;
    }

    // Escape internal double quotes
    const needsQuotes = /[",\r\n]/.test(str) || str.startsWith(' ');
    const escaped = str.replace(/"/g, '""');

    return needsQuotes ? `"${escaped}"` : escaped;
  }

  /**
   * Build a CSV string from headers and data rows
   */
  static buildCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
    assertReportRows(rows, MAX_EXPORT_ROWS);
    const headerLine = headers.map((h) => CsvExporter.sanitizeCell(h)).join(',');
    const dataLines = rows.map((row) =>
      row.map((cell) => CsvExporter.sanitizeCell(cell)).join(',')
    );

    const csv = [headerLine, ...dataLines].join('\r\n');
    if (Buffer.byteLength(csv, 'utf8') > MAX_CSV_BYTES) {
      throw new AppError('CSV exceeds the 8 MiB limit; narrow the filters', 413, 'REPORT_TOO_LARGE');
    }
    return csv;
  }
}

