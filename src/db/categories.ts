import type { SQLiteDatabase } from 'expo-sqlite';
import {
  DEFAULT_CATEGORY_APPEARANCE,
  isCategoryAppearance,
  type CategoryAppearance,
} from '../constants/category-appearance';

export type Category = { id: number; name: string } & CategoryAppearance;
export type ManagedCategory = Category & { archivedAt: string | null };

export async function getActiveCategories(db: SQLiteDatabase): Promise<Category[]> {
  return db.getAllAsync<Category>(
    'SELECT id, name, icon, color FROM categories WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE',
  );
}

/** Lista também as categorias arquivadas, sem perder o nome usado no histórico. */
export async function getCategories(db: SQLiteDatabase): Promise<ManagedCategory[]> {
  return db.getAllAsync<ManagedCategory>(
    `SELECT id, name, icon, color, archived_at AS archivedAt
       FROM categories
      ORDER BY id`,
  );
}

async function categoryNameIsInUse(
  db: SQLiteDatabase,
  name: string,
  exceptId?: number,
): Promise<boolean> {
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT name FROM categories${exceptId === undefined ? '' : ' WHERE id <> ?'}`,
    ...(exceptId === undefined ? [] : [exceptId]),
  );
  // SQLite NOCASE só trata ASCII; JavaScript também converte letras acentuadas,
  // sem remover os acentos que distinguem nomes como "Avó" e "Avô".
  const foldName = (value: string): string => value.normalize('NFC').toLowerCase();
  const foldedName = foldName(name);
  return rows.some((row) => foldName(row.name) === foldedName);
}

function validateAppearance(appearance: CategoryAppearance): void {
  if (!isCategoryAppearance(appearance)) throw new Error('Selecione um ícone e uma cor do catálogo.');
}

export async function createCategory(
  db: SQLiteDatabase,
  name: string,
  appearance: CategoryAppearance = DEFAULT_CATEGORY_APPEARANCE,
): Promise<void> {
  validateAppearance(appearance);
  const normalized = name.trim();
  if (!normalized) throw new Error('O nome da categoria é obrigatório.');
  if (await categoryNameIsInUse(db, normalized)) {
    throw new Error('Já existe uma categoria com esse nome.');
  }
  await db.runAsync('INSERT INTO categories (name, icon, color) VALUES (?, ?, ?)', normalized, appearance.icon, appearance.color);
}

/** Salva nome e aparência juntos, sem alterar o estado de arquivamento. */
export async function updateCategory(
  db: SQLiteDatabase,
  id: number,
  name: string,
  appearance: CategoryAppearance,
): Promise<void> {
  validateAppearance(appearance);
  const normalized = name.trim();
  if (!normalized) throw new Error('O nome da categoria é obrigatório.');
  if (await categoryNameIsInUse(db, normalized, id)) {
    throw new Error('Já existe uma categoria com esse nome.');
  }
  await db.runAsync(
    'UPDATE categories SET name = ?, icon = ?, color = ? WHERE id = ?',
    normalized, appearance.icon, appearance.color, id,
  );
}

export async function updateCategoryAppearance(
  db: SQLiteDatabase,
  id: number,
  appearance: CategoryAppearance,
): Promise<void> {
  validateAppearance(appearance);
  await db.runAsync('UPDATE categories SET icon = ?, color = ? WHERE id = ?', appearance.icon, appearance.color, id);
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
