import type { SQLiteDatabase } from 'expo-sqlite';
import { monthDateRange, shiftMonthString } from '../domain/month';
import { withArchivedFlag, type WithArchivedFlag } from './rows';

export type MonthlyCategoryTotal = {
  categoryId: number;
  categoryName: string;
  categoryArchived: boolean;
  totalCents: number;
};

export type MonthlyReport = {
  month: string;
  totalCents: number;
  categories: MonthlyCategoryTotal[];
};

/**
 * Busca somente os lançamentos do mês. Datas são comparadas como texto para
 * não introduzir conversões de fuso horário.
 */
export async function getMonthlyReport(db: SQLiteDatabase, month: string): Promise<MonthlyReport> {
  const { start: firstDay, end: firstDayOfNextMonth } = monthDateRange(month);
  const total = await db.getFirstAsync<{ totalCents: number | null }>(
    `SELECT COALESCE(SUM(value_cents), 0) AS totalCents
       FROM transactions
      WHERE date >= ? AND date < ?`,
    firstDay,
    firstDayOfNextMonth,
  );
  const rows = await db.getAllAsync<WithArchivedFlag<MonthlyCategoryTotal>>(
    `SELECT t.category_id AS categoryId,
            c.name AS categoryName,
            CASE WHEN c.archived_at IS NULL THEN 0 ELSE 1 END AS categoryArchived,
            SUM(t.value_cents) AS totalCents
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      WHERE t.date >= ? AND t.date < ?
      GROUP BY t.category_id, c.name, c.archived_at
      ORDER BY totalCents DESC, c.name COLLATE NOCASE`,
    firstDay,
    firstDayOfNextMonth,
  );

  return {
    month,
    totalCents: total?.totalCents ?? 0,
    categories: rows.map(withArchivedFlag),
  };
}

// Nome explícito para consumidores que preferem a terminologia "resumo".
export const getMonthSummary = getMonthlyReport;

export type MonthHistoryPoint = {
  month: string;
  spentCents: number;
};

/**
 * Total gasto em cada um dos `count` meses que terminam em `lastMonth`
 * (meses sem gasto vêm com zero), do mais antigo para o mais recente.
 */
export async function getSpendingHistory(
  db: SQLiteDatabase,
  lastMonth: string,
  count: number,
): Promise<MonthHistoryPoint[]> {
  const months = Array.from({ length: count }, (_, index) =>
    shiftMonthString(lastMonth, index - count + 1),
  );
  const { start } = monthDateRange(months[0]);
  const { end } = monthDateRange(lastMonth);
  const rows = await db.getAllAsync<{ month: string; spentCents: number }>(
    `SELECT substr(date, 1, 7) AS month, SUM(value_cents) AS spentCents
       FROM transactions
      WHERE date >= ? AND date < ?
      GROUP BY substr(date, 1, 7)`,
    start,
    end,
  );
  const byMonth = new Map(rows.map((row) => [row.month, row.spentCents]));
  return months.map((month) => ({ month, spentCents: byMonth.get(month) ?? 0 }));
}

/** Planejado e gasto de uma categoria num mês; null se o mês não tem plano para ela. */
export async function getCategoryUsage(
  db: SQLiteDatabase,
  categoryId: number,
  month: string,
): Promise<{ plannedCents: number; spentCents: number } | null> {
  const budget = await db.getFirstAsync<{ plannedCents: number }>(
    'SELECT planned_cents AS plannedCents FROM monthly_budgets WHERE month = ? AND category_id = ?',
    month,
    categoryId,
  );
  if (!budget || budget.plannedCents <= 0) return null;
  const { start, end } = monthDateRange(month);
  const spent = await db.getFirstAsync<{ spentCents: number | null }>(
    `SELECT COALESCE(SUM(value_cents), 0) AS spentCents
       FROM transactions
      WHERE category_id = ? AND date >= ? AND date < ?`,
    categoryId,
    start,
    end,
  );
  return { plannedCents: budget.plannedCents, spentCents: spent?.spentCents ?? 0 };
}
