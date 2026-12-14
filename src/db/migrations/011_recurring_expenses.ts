import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '011_recurring_expenses';

/**
 * Mensalidades (Card 05). `recurring_occurrences` registra cada mês já lançado
 * para uma recorrência: é isso que impede duplicar ao reabrir o app e impede
 * que um lançamento excluído volte. O gasto lançado aponta para a recorrência
 * só como origem; editá-lo ou excluí-lo não altera a recorrência.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS recurring_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT,
      value_cents INTEGER NOT NULL
        CHECK (typeof(value_cents) = 'integer' AND value_cents > 0),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
      start_month TEXT NOT NULL
        CHECK (length(start_month) = 7 AND start_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
      status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'ended')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS recurring_occurrences (
      recurrence_id INTEGER NOT NULL REFERENCES recurring_expenses(id),
      month TEXT NOT NULL,
      PRIMARY KEY (recurrence_id, month)
    );
  `);

  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(transactions)');
  if (!columns.some((column) => column.name === 'recurrence_id')) {
    await db.execAsync(
      'ALTER TABLE transactions ADD COLUMN recurrence_id INTEGER REFERENCES recurring_expenses(id);',
    );
  }
}
