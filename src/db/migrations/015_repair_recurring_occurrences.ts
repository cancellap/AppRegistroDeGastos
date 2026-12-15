import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '015_repair_recurring_occurrences';

/** Migração de um protótipo antigo de mensalidades, que não existe mais no app. */
const PROTOTYPE_MIGRATION = '010_recurring_expenses';

/**
 * Conserta aparelhos que rodaram um protótipo antigo de mensalidades
 * (migração `010_recurring_expenses`, com `recurring_rules`). Ele criou uma
 * `recurring_occurrences` com outras colunas (`rule_id`, `transaction_id`), e o
 * `CREATE TABLE IF NOT EXISTS` da 011 a manteve. Com isso, salvar com
 * "Repetir todo mês" falhava com "no column named recurrence_id".
 *
 * A tabela antiga é guardada com outro nome (os dados dela apontam para as
 * regras do protótipo, não para as mensalidades atuais) e a correta é criada.
 * Também tira o protótipo de `schema_migrations`, para o backup deste
 * aparelho não parecer de uma versão mais nova do app.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(recurring_occurrences)',
  );
  if (columns.length > 0 && !columns.some((column) => column.name === 'recurrence_id')) {
    await db.execAsync(`
      ALTER TABLE recurring_occurrences RENAME TO recurring_occurrences_prototipo;
      CREATE TABLE recurring_occurrences (
        recurrence_id INTEGER NOT NULL REFERENCES recurring_expenses(id),
        month TEXT NOT NULL,
        PRIMARY KEY (recurrence_id, month)
      );
    `);
  }
  await db.runAsync('DELETE FROM schema_migrations WHERE name = ?', PROTOTYPE_MIGRATION);
}
