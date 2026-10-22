export const INVENTORY_CHANGED = 'jaazex:inventory-changed';
export function announceInventoryChange(companyId: string) {
  window.dispatchEvent(new CustomEvent(INVENTORY_CHANGED, { detail: { companyId } }));
}
