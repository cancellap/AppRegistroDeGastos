import type { SQLiteDatabase } from 'expo-sqlite';

export type Category = { id: number; name: string };
export type ManagedCategory = Category & { archivedAt: string | null };

export async function getActiveCategories(db: SQLiteDatabase): Promise<Category[]> {
  return db.getAllAsync<Category>(
    'SELECT id, name FROM categories WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE',
  );
}

/** Lista também as categorias arquivadas, sem perder o nome usado no histórico. */
export async function getCategories(db: SQLiteDatabase): Promise<ManagedCategory[]> {
  return db.getAllAsync<ManagedCategory>(
    `SELECT id, name, archived_at AS archivedAt
       FROM categories
      ORDER BY id`,
  );
}

async function categoryNameIsInUse(
  db: SQLiteDatabase,
  name: string,
  exceptId?: number,
): Promise<boolean> {
  const row = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM categories
      WHERE name = ? COLLATE NOCASE${exceptId === undefined ? '' : ' AND id <> ?'}
      LIMIT 1`,
    ...(exceptId === undefined ? [name] : [name, exceptId]),
  );
  return row !== null;
}

export async function createCategory(db: SQLiteDatabase, name: string): Promise<void> {
  const normalized = name.trim();
  if (!normalized) throw new Error('O nome da categoria é obrigatório.');
  if (await categoryNameIsInUse(db, normalized)) {
    throw new Error('Já existe uma categoria com esse nome.');
  }
  await db.runAsync('INSERT INTO categories (name) VALUES (?)', normalized);
}

export async function renameCategory(
  db: SQLiteDatabase,
  id: number,
  name: string,
): Promise<void> {
  const normalized = name.trim();
  if (!normalized) throw new Error('O nome da categoria é obrigatório.');
  if (await categoryNameIsInUse(db, normalized, id)) {
    throw new Error('Já existe uma categoria com esse nome.');
  }
  await db.runAsync('UPDATE categories SET name = ? WHERE id = ?', normalized, id);
}

export async function archiveCategory(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync(
    'UPDATE categories SET archived_at = CURRENT_TIMESTAMP WHERE id = ?',
    id,
  );
}

export async function restoreCategory(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE categories SET archived_at = NULL WHERE id = ?', id);
}

export async function getLastCategoryId(db: SQLiteDatabase): Promise<number | null> {
  const row = await db.getFirstAsync<{ category_id: number }>(
    'SELECT category_id FROM transactions ORDER BY id DESC LIMIT 1',
  );
  return row?.category_id ?? null;
}
