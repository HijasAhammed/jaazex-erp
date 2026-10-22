type Subject = { role?: string; permissions?: string[] } | null | undefined;
export function reportPermissions(user: Subject, ...permissions: string[]): boolean {
  return !!user && (user.role === 'SUPER_ADMIN' || permissions.every(permission => user.permissions?.includes(permission)));
}
export function operationalReportPermissions(user: Subject, kind: string, purchasing = 'purchase_orders', inventory = 'balances'): boolean {
  const required = kind === 'sales' ? ['invoices.read', 'payments.read']
    : kind === 'tax' ? ['invoices.read', 'tax.read']
    : kind === 'inventory' ? ['inventory.read', ...(inventory === 'movements' ? ['stock_movements.read'] : [])]
    : kind === 'purchasing' ? purchasing === 'supplier_bills' ? ['supplier_invoices.read']
      : purchasing === 'supplier_payments' ? ['supplier_payments.read', 'supplier_invoices.read'] : ['purchase_orders.read']
    : kind === 'expenses' ? ['expenses.read'] : ['__unsupported_report__'];
  return reportPermissions(user, 'reports.read', ...required);
}
export function reportErrorMessage(error: any, fallback: string): string {
  if (error?.response?.status === 413) return 'Report exceeds export limits. Narrow the date range or filters.';
  if (error?.response?.status === 400) return 'Check the report dates and filters; no report was produced.';
  if (error?.response?.status === 409) return 'Report data could not be reconciled; no export was produced.';
  if (error?.response?.status === 403) return 'You do not have permission to access this report.';
  if (error?.response?.status === 401) return 'Please sign in to access this report.';
  return error?.response?.data?.error?.message || error?.response?.data?.message || fallback;
}
