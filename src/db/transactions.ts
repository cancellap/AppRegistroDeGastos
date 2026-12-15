import type { SQLiteDatabase } from 'expo-sqlite';
import { monthDateRange, monthFromDate } from '../domain/month';
import { withArchivedFlag, type WithArchivedFlag } from './rows';

export type Transaction = {
  id: number;
  valueCents: number;
  date: string;
  description: string | null;
  categoryId: number;
  categoryName: string;
  categoryArchived: boolean;
  /** Mensalidade que lançou o gasto; null quando lançado à mão. */
  recurrenceId?: number | null;
  /** Parcelamento que gerou o gasto; null quando não é parcela. */
  installmentId?: number | null;
};

export type DescriptionSuggestion = {
  description: string;
  categoryId: number;
  categoryName: string;
};

export async function getTransactions(db: SQLiteDatabase): Promise<Transaction[]> {
  const rows = await db.getAllAsync<WithArchivedFlag<Transaction>>(
    `SELECT t.id, t.value_cents AS valueCents, t.date, t.description,
            t.category_id AS categoryId, c.name AS categoryName,
            CASE WHEN c.archived_at IS NULL THEN 0 ELSE 1 END AS categoryArchived,
            t.recurrence_id AS recurrenceId, t.installment_id AS installmentId
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      ORDER BY t.date DESC, t.id DESC`,
  );
  return rows.map(withArchivedFlag);
}

/** Lista somente gastos cuja data civil pertence ao mês solicitado. */
export async function getTransactionsForMonth(
  db: SQLiteDatabase,
  month: string,
): Promise<Transaction[]> {
  const { start, end } = monthDateRange(month);
  const rows = await db.getAllAsync<WithArchivedFlag<Transaction>>(
    `SELECT t.id, t.value_cents AS valueCents, t.date, t.description,
            t.category_id AS categoryId, c.name AS categoryName,
            CASE WHEN c.archived_at IS NULL THEN 0 ELSE 1 END AS categoryArchived,
            t.recurrence_id AS recurrenceId, t.installment_id AS installmentId
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      WHERE t.date >= ? AND t.date < ?
      ORDER BY t.date DESC, t.id DESC`,
    start,
    end,
  );
  return rows.map(withArchivedFlag);
}

export async function getDescriptionSuggestions(
  db: SQLiteDatabase,
  query: string,
): Promise<DescriptionSuggestion[]> {
  const search = query.trim();
  if (!search) return [];
  return db.getAllAsync<DescriptionSuggestion>(
    `SELECT t.description, t.category_id AS categoryId, c.name AS categoryName
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      WHERE t.description IS NOT NULL
        AND trim(t.description) <> ''
        AND c.archived_at IS NULL
        AND t.installment_id IS NULL
        AND instr(lower(t.description), lower(?)) > 0
        AND t.id = (
          SELECT latest.id
            FROM transactions latest
           WHERE latest.description = t.description
            ORDER BY latest.id DESC
           LIMIT 1
        )
      ORDER BY t.id DESC
      LIMIT 8`,
    search,
  );
}

export async function insertTransaction(
  db: SQLiteDatabase,
  valueCents: number,
  categoryId: number,
  date: string,
  description: string | null = null,
): Promise<void> {
  assertTransactionInput(valueCents, date);
  await db.runAsync(
    'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
    valueCents,
    categoryId,
    date,
    normalizeDescription(description),
  );
}

export async function updateTransaction(
  db: SQLiteDatabase,
  id: number,
  valueCents: number,
  categoryId: number,
  date: string,
  description: string | null = null,
): Promise<void> {
  assertTransactionInput(valueCents, date);
  await db.runAsync(
    'UPDATE transactions SET value_cents = ?, category_id = ?, date = ?, description = ? WHERE id = ?',
    valueCents,
    categoryId,
    date,
    normalizeDescription(description),
    id,
  );
}

export async function deleteTransaction(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM transactions WHERE id = ?', id);
}

function assertTransactionInput(valueCents: number, date: string): void {
  if (!Number.isSafeInteger(valueCents) || valueCents <= 0) {
    throw new TypeError('O valor do gasto deve ser um inteiro positivo em centavos.');
  }
  // Valida o texto civil e deriva o mês sem conversão para Date/fuso.
  monthFromDate(date);
}

function normalizeDescription(description: string | null): string | null {
  const normalized = description?.trim() ?? '';
  return normalized || null;
}
