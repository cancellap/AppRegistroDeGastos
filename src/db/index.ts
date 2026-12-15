export { initializeDatabase } from './schema';
export {
  archiveCategory,
  createCategory,
  getActiveCategories,
  getCategories,
  getLastCategoryId,
  getSavingsCategoryIds,
  reorderCategories,
  renameCategory,
  restoreCategory,
  setCategorySavings,
  updateCategory,
  updateCategoryAppearance,
} from './categories';
export type { Category, ManagedCategory } from './categories';
export {
  deleteTransaction,
  getDescriptionSuggestions,
  getTransactions,
  getTransactionsForMonth,
  insertTransaction,
  updateTransaction,
} from './transactions';
export type { DescriptionSuggestion, Transaction } from './transactions';
export { getCategoryUsage, getMonthlyReport, getMonthSummary, getSpendingHistory } from './reports';
export type { MonthHistoryPoint, MonthlyCategoryTotal, MonthlyReport } from './reports';
export {
  copyPlanFromPreviousMonth,
  getMonth,
  getOrCreateMonth,
  previewMonth,
  setMonthlyBudget,
  updateMonthlyIncome,
} from './months';
export type { MonthlyBudget, MonthlyPlan } from './months';
export {
  applyRecurringExpenses,
  endRecurringExpense,
  getRecurringExpenses,
  insertRecurringTransaction,
  pauseRecurringExpense,
  resumeRecurringExpense,
  updateRecurringExpense,
} from './recurring';
export type { RecurringExpense, RecurringExpenseInput, RecurringStatus } from './recurring';
export {
  cancelInstallmentPlan,
  getInstallmentPlans,
  insertInstallmentPurchase,
} from './installments';
export type { InstallmentPlan, InstallmentPurchaseInput, InstallmentStatus } from './installments';
export {
  deleteDebt,
  getDebtPeople,
  getDebts,
  insertDebt,
  reopenDebt,
  settleDebt,
  updateDebt,
} from './debts';
export type { Debt, DebtInput } from './debts';
export {
  archiveInvestment,
  createInvestment,
  deleteMovement,
  deleteValuation,
  getInvestment,
  getInvestments,
  insertMovement,
  insertValuation,
  renameInvestment,
  restoreInvestment,
  updateMovement,
} from './investments';
export type {
  Investment,
  InvestmentDetail,
  InvestmentMovement,
  InvestmentMovementInput,
  InvestmentValuation,
} from './investments';
export { MIGRATION_NAMES } from './schema';
export { checkDatabaseSchema, EXPECTED_SCHEMA } from './schema-check';
export {
  getExpenseImportContext,
  getMovementImportContext,
  importExpenses,
  importMovements,
  rowsToImport,
} from './import';
export type {
  ExpenseImportContext,
  ExpenseImportResult,
  MovementImportContext,
  MovementImportResult,
} from './import';
export { exportBackup, restoreBackup } from './backup';
