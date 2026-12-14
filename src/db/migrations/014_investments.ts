import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '014_investments';

/**
 * Investimentos (Card 08). Cada investimento tem aportes e retiradas
 * (`investment_movements`) e um histórico de valor atual
 * (`investment_valuations`); o valor atual é a atualização mais recente.
 * Nada aqui aponta para `transactions`, então não altera os gastos do mês.
 * Arquivar só marca `archived_at`, sem apagar o histórico.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS investments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) > 0),
      archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS investment_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('deposit', 'withdrawal')),
      amount_cents INTEGER NOT NULL
        CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
      date TEXT NOT NULL
        CHECK (length(date) = 10 AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS investment_movements_by_investment
      ON investment_movements (investment_id, date);
    CREATE TABLE IF NOT EXISTS investment_valuations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
      value_cents INTEGER NOT NULL
        CHECK (typeof(value_cents) = 'integer' AND value_cents >= 0),
      date TEXT NOT NULL
        CHECK (length(date) = 10 AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS investment_valuations_by_investment
      ON investment_valuations (investment_id, date);
  `);
}
