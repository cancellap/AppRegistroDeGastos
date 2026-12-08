import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '006_flatten_categories';

/**
 * Subcategorias deixaram de existir. A coluna é mantida apenas para não
 * exigir uma reconstrução da tabela SQLite e fica neutralizada para sempre.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  // O índice criado pela 005 poderia impedir a promoção quando uma categoria
  // filha tiver o mesmo nome de uma categoria raiz.
  await db.execAsync('DROP INDEX IF EXISTS idx_categories_parent_name;');
  await db.runAsync('UPDATE categories SET parent_id = NULL WHERE parent_id IS NOT NULL');
}
