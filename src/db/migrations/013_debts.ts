import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '013_debts';

/**
 * Devendo / A receber (Card 07). Uma lista única de valores por pessoa, sem
 * mês: um item em aberto continua aparecendo até ser quitado. Não tem ligação
 * com `transactions`, então não altera os gastos do mês.
 * `kind`: 'owe' = eu devo; 'owed' = me devem.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('owe', 'owed')),
      person TEXT NOT NULL CHECK (length(trim(person)) > 0),
      description TEXT,
      amount_cents INTEGER NOT NULL
        CHECK (typeof(amount_cents) = 'integer' AND amount_cents > 0),
      date TEXT NOT NULL
        CHECK (length(date) = 10 AND date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
      settled_at TEXT
        CHECK (settled_at IS NULL OR (length(settled_at) = 10 AND settled_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS debts_open ON debts (settled_at, kind);
  `);
}
