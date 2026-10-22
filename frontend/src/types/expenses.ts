export interface ExpenseCategory { id: string; companyId: string; code: string; name: string }
export interface Expense {
  id: string; companyId: string; expenseNumber: string;
  category: { id: string; code: string; name: string };
  supplier: { id: string; name: string; supplierCode: string } | null;
  amount: string; currency: string; expenseDate: string; description: string; reference: string | null;
  version: number; createdById: string; createdAt: string; updatedAt: string;
}
export interface ExpenseInput {
  categoryId: string; supplierId: string | null; amount: string; expenseDate: string; description: string; reference: string | null;
}
export interface ExpenseFilters { page: number; search?: string; categoryId?: string; from?: string; to?: string }
export interface ExpenseHistory {
  id: string; event: string; userId: string | null; createdAt: string;
  details: { expenseId: string; before?: Expense; after?: Expense };
}
export interface ExpenseDetail { expense: Expense; history: ExpenseHistory[]; hasMoreHistory: boolean }
