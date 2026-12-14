import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '012_installments';

/**
 * Parcelamentos (Card 06). Cada compra parcelada vira um plano e todas as
 * parcelas são lançadas de uma vez como gastos, uma por mês, apontando para o
 * plano por `installment_id`. `first_number` guarda a parcela inicial de um
 * parcelamento cadastrado já em andamento.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS installment_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT,
      total_cents INTEGER NOT NULL
        CHECK (typeof(total_cents) = 'integer' AND total_cents > 0),
      installments INTEGER NOT NULL CHECK (installments BETWEEN 2 AND 99),
      first_number INTEGER NOT NULL DEFAULT 1
        CHECK (first_number >= 1 AND first_number <= installments),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 31),
      start_month TEXT NOT NULL
        CHECK (length(start_month) = 7 AND start_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(transactions)');
  if (!columns.some((column) => column.name === 'installment_id')) {
    await db.execAsync(
      'ALTER TABLE transactions ADD COLUMN installment_id INTEGER REFERENCES installment_plans(id);',
    );
  }
  if (!columns.some((column) => column.name === 'installment_number')) {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN installment_number INTEGER;');
  }
}
