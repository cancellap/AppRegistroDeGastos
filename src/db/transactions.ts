import type { SQLiteDatabase } from 'expo-sqlite';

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

export async function insertTransaction(
  db: SQLiteDatabase,
  valueCents: number,
  categoryId: number,
  date: string,
): Promise<void> {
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
