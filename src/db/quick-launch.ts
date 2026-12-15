import type { SQLiteDatabase } from 'expo-sqlite';

import { shiftDateString } from '../domain/date';
import { calculateMonthSummary, monthFromDate } from '../domain/month';
import {
  pickQuickCategories,
  QUICK_USAGE_DAYS,
  type CategoryUsageRow,
} from '../domain/quick-launch';
import { getActiveCategories, getSavingsCategoryIds, type Category } from './categories';
import { getMonth } from './months';
import { getMonthlyReport } from './reports';
import { getFlag, SETTINGS } from './settings';

/** Quantos gastos cada categoria teve de `since` até `today` (inclusive). */
export async function getCategoryUsageSince(
  db: SQLiteDatabase,
  since: string,
  today: string,
): Promise<CategoryUsageRow[]> {
  return db.getAllAsync<CategoryUsageRow>(
    `SELECT category_id AS categoryId,
            COUNT(*) AS count,
            MAX(date) AS lastDate,
            MAX(id) AS lastId
       FROM transactions
      WHERE date >= ? AND date <= ?
      GROUP BY category_id`,
    since,
    today,
  );
}

/** As categorias dos atalhos e do widget, já na ordem de exibição. */
export async function getQuickCategories(db: SQLiteDatabase, today: string): Promise<Category[]> {
  const active = await getActiveCategories(db);
  const usage = await getCategoryUsageSince(
    db,
    shiftDateString(today, -(QUICK_USAGE_DAYS - 1)),
    today,
  );
  const ids = pickQuickCategories(
    usage,
    active.map((category) => category.id),
  );
  return ids
    .map((id) => active.find((category) => category.id === id))
    .filter((category): category is Category => Boolean(category));
}

/**
 * "Livre para gastar" do mês, como na aba Mês. Só lê: se o mês ainda não
 * existe (ninguém abriu o app nele), devolve null em vez de criá-lo.
 */
export async function getFreeToSpend(db: SQLiteDatabase, month: string): Promise<number | null> {
  const plan = await getMonth(db, month);
  if (!plan) return null;
  const [report, savingsIds] = await Promise.all([
    getMonthlyReport(db, month),
    getSavingsCategoryIds(db),
  ]);
  const spent = new Map(report.categories.map((category) => [category.categoryId, category]));
  const ids = new Set([...plan.budgets.map((budget) => budget.categoryId), ...spent.keys()]);
  const planned = new Map(plan.budgets.map((budget) => [budget.categoryId, budget.plannedCents]));
  const summary = calculateMonthSummary(
    plan.incomeCents,
    [...ids].map((id) => ({
      categoryId: id,
      categoryName: spent.get(id)?.categoryName ?? '',
      savings: savingsIds.has(id),
      plannedCents: planned.get(id) ?? 0,
      spentCents: spent.get(id)?.totalCents ?? 0,
    })),
  );
  return summary.freeToSpendCents;
}

export type QuickLaunchData = {
  categories: Category[];
  /** Mês (AAAA-MM) do valor mostrado. */
  month: string;
  /** null quando o widget não deve mostrar valor (desligado ou mês sem dados). */
  freeToSpendCents: number | null;
};

/** Tudo o que os atalhos e o widget mostram. */
export async function getQuickLaunchData(
  db: SQLiteDatabase,
  today: string,
): Promise<QuickLaunchData> {
  const month = monthFromDate(today);
  const categories = await getQuickCategories(db, today);
  // Com o bloqueio com digital (Card 13) ligado, nenhum valor aparece fora do app.
  const show =
    !(await getFlag(db, SETTINGS.appLockEnabled)) &&
    (await getFlag(db, SETTINGS.widgetShowsFreeToSpend));
  return {
    categories,
    month,
    freeToSpendCents: show ? await getFreeToSpend(db, month) : null,
  };
}
