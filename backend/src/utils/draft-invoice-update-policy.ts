/**
 * A draft's persisted line taxes, totals and seller tax identity are snapshots.
 * Only changing the customer or invoice lines may recalculate those snapshots.
 * Editing notes, due date or dispatch warehouse must preserve them exactly.
 */
export function requiresInvoiceTaxRecalculation(input: {
  customerId?: string;
  lines?: ReadonlyArray<unknown>;
}): boolean {
  return input.customerId !== undefined || input.lines !== undefined;
}
