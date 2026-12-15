import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '010_category_savings';

/**
 * Marca explícita de "é poupança". Até aqui o app inferia pelo nome; a
 * migração preserva esse comportamento marcando as categorias cujo nome começa
 * com "Poupança" e, a partir daí, o usuário escolhe nas Categorias.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(categories)');
  if (columns.some((column) => column.name === 'is_savings')) return;

  await db.execAsync(
    'ALTER TABLE categories ADD COLUMN is_savings INTEGER NOT NULL DEFAULT 0 CHECK (is_savings IN (0, 1))',
  );
  const rows = await db.getAllAsync<{ id: number; name: string }>(
    'SELECT id, name FROM categories',
  );
  for (const row of rows) {
    const folded = row.name.trim().normalize('NFC').toLocaleLowerCase('pt-BR');
    if (folded.startsWith('poupança')) {
      await db.runAsync('UPDATE categories SET is_savings = 1 WHERE id = ?', row.id);
    }
  }
}
