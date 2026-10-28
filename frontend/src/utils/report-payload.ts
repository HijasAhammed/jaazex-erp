/** Guard report UI against malformed or unexpected API data instead of rendering a white screen. */
export function isReportPayload(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const report = value as { data?: unknown; summary?: unknown };
  return Array.isArray(report.data) && report.summary !== null && typeof report.summary === 'object';
}
