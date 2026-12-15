import type { SQLiteDatabase } from 'expo-sqlite';

import { shiftMonthString } from '../domain/month';
import type { MonthlySummaryInput, SummaryCategory } from '../domain/monthly-summary';
import { getSavingsCategoryIds } from './categories';
import { getMonth } from './months';
import { getFreeToSpend } from './quick-launch';
import { getMonthlyReport } from './reports';

/** Números do resumo de um mês, comparado com o anterior. Só lê o banco. */
export async function getMonthlySummaryInput(
  db: SQLiteDatabase,
  month: string,
): Promise<MonthlySummaryInput> {
  const previousMonth = shiftMonthString(month, -1);
  const [report, previous, savingsIds, plan, free] = await Promise.all([
    getMonthlyReport(db, month),
    getMonthlyReport(db, previousMonth),
    getSavingsCategoryIds(db),
    getMonth(db, month),
    getFreeToSpend(db, month),
  ]);
  const byId = new Map<number, SummaryCategory>();
  for (const category of report.categories) {
    byId.set(category.categoryId, {
      name: category.categoryName,
      spentCents: category.totalCents,
      previousCents: 0,
      savings: savingsIds.has(category.categoryId),
    });
  }
  for (const category of previous.categories) {
    const current = byId.get(category.categoryId);
    if (current) current.previousCents = category.totalCents;
    else
      byId.set(category.categoryId, {
        name: category.categoryName,
        spentCents: 0,
        previousCents: category.totalCents,
        savings: savingsIds.has(category.categoryId),
      });
  }
  return {
    month,
    spentCents: report.totalCents,
    previousCents: previous.totalCents > 0 ? previous.totalCents : null,
    categories: [...byId.values()],
    plannedCents: plan?.budgets.reduce((total, budget) => total + budget.plannedCents, 0) ?? 0,
    freeToSpendCents: free ?? 0,
  };
}
