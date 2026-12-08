import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '004_category_order';

export async function up(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(categories)');
  if (columns.some((column) => column.name === 'category_order')) return;

  // O rowid é a ordem que a aplicação usava antes desta migração (as categorias
  // iniciais e as criadas eram listadas pelo id).
  await db.execAsync(
    'ALTER TABLE categories ADD COLUMN category_order INTEGER NOT NULL DEFAULT 0',
  );
  await db.execAsync(`
    WITH ordered AS (
      SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS position
      FROM categories
    )
    UPDATE categories
       SET category_order = (SELECT position FROM ordered WHERE ordered.id = categories.id)
  `);
}
