import type { SQLiteDatabase } from 'expo-sqlite';
import { monthDateRange, monthFromDate } from '../domain/month';

export type Transaction = {
  id: number;
  valueCents: number;
  date: string;
  categoryId: number;
  categoryName: string;
  categoryArchived: number;
};

export async function getTransactions(db: SQLiteDatabase): Promise<Transaction[]> {
  return db.getAllAsync<Transaction>(
    `SELECT t.id, t.value_cents AS valueCents, t.date,
            t.category_id AS categoryId, c.name AS categoryName,
            CASE WHEN c.archived_at IS NULL THEN 0 ELSE 1 END AS categoryArchived
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      ORDER BY t.date DESC, t.id DESC`,
  );
}

/** Lista somente gastos cuja data civil pertence ao mês solicitado. */
export async function getTransactionsForMonth(
  db: SQLiteDatabase,
  month: string,
): Promise<Transaction[]> {
  const { start, end } = monthDateRange(month);
  return db.getAllAsync<Transaction>(
    `SELECT t.id, t.value_cents AS valueCents, t.date,
            t.category_id AS categoryId, c.name AS categoryName,
            CASE WHEN c.archived_at IS NULL THEN 0 ELSE 1 END AS categoryArchived
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
      WHERE t.date >= ? AND t.date < ?
      ORDER BY t.date DESC, t.id DESC`,
    start,
    end,
  );
}

export async function insertTransaction(
  db: SQLiteDatabase,
  valueCents: number,
  categoryId: number,
  date: string,
): Promise<void> {
  assertTransactionInput(valueCents, date);
  await db.runAsync(
    'INSERT INTO transactions (value_cents, category_id, date) VALUES (?, ?, ?)',
    valueCents,
    categoryId,
    date,
  );
}

export async function updateTransaction(
  db: SQLiteDatabase,
  id: number,
  valueCents: number,
  categoryId: number,
  date: string,
): Promise<void> {
  assertTransactionInput(valueCents, date);
  await db.runAsync(
    'UPDATE transactions SET value_cents = ?, category_id = ?, date = ? WHERE id = ?',
    valueCents,
    categoryId,
    date,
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
