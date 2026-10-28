/** Guard operational reports against stale or malformed API responses. */
export function isReportPayload(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const report = value as { data?: unknown; summary?: unknown };
  return Array.isArray(report.data) &&
    report.data.every(row => row !== null && typeof row === 'object' && !Array.isArray(row)) &&
    report.summary !== null && typeof report.summary === 'object' && !Array.isArray(report.summary);
}
