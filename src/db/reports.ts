import type { SQLiteDatabase } from 'expo-sqlite';

export type MonthlyCategoryTotal = {
  categoryId: number;
  categoryName: string;
  categoryArchived: number;
  totalCents: number;
};

export type MonthlyReport = {
  month: string;
  totalCents: number;
  categories: MonthlyCategoryTotal[];
};

function nextMonth(month: string): string {
  const [yearText, monthText] = month.split('-');
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  return monthNumber === 12
    ? `${year + 1}-01`
    : `${yearText}-${String(monthNumber + 1).padStart(2, '0')}`;
}

/**
 * Busca somente os lançamentos do mês. Datas são comparadas como texto para
 * não introduzir conversões de fuso horário.
 */
export async function getMonthlyReport(
  db: SQLiteDatabase,
  month: string,
): Promise<MonthlyReport> {
  const firstDay = `${month}-01`;
  const firstDayOfNextMonth = `${nextMonth(month)}-01`;
  const total = await db.getFirstAsync<{ totalCents: number | null }>(
    `SELECT COALESCE(SUM(value_cents), 0) AS totalCents
       FROM transactions
      WHERE date >= ? AND date < ?`,
    firstDay,
    firstDayOfNextMonth,
  );
  const categories = await db.getAllAsync<MonthlyCategoryTotal>(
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
    categories,
  };
}

// Nome explícito para consumidores que preferem a terminologia "resumo".
export const getMonthSummary = getMonthlyReport;
