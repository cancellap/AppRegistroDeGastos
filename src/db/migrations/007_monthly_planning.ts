import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '007_monthly_planning';

export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS months (
      month TEXT PRIMARY KEY NOT NULL
        CHECK (length(month) = 7 AND month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
      income_cents INTEGER NOT NULL DEFAULT 0
        CHECK (typeof(income_cents) = 'integer' AND income_cents >= 0)
    );
    CREATE TABLE IF NOT EXISTS monthly_budgets (
      month TEXT NOT NULL REFERENCES months(month) ON DELETE CASCADE,
      category_id INTEGER NOT NULL REFERENCES categories(id),
      planned_cents INTEGER NOT NULL
        CHECK (typeof(planned_cents) = 'integer' AND planned_cents >= 0),
      PRIMARY KEY (month, category_id)
    );
    CREATE INDEX IF NOT EXISTS idx_monthly_budgets_month
      ON monthly_budgets(month);
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
    CREATE INDEX IF NOT EXISTS idx_transactions_category_date
      ON transactions(category_id, date);
  `);

  // O histórico é derivado do texto já persistido; nenhuma transação é
  // atualizada, convertida ou removida por esta migração.
  await db.execAsync(`
    INSERT OR IGNORE INTO months (month)
    SELECT DISTINCT substr(date, 1, 7)
      FROM transactions
     WHERE date GLOB
       '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
       AND substr(date, 6, 2) BETWEEN '01' AND '12';
  `);
}
