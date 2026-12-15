import type { SQLiteDatabase } from 'expo-sqlite';
import {
  DEFAULT_CATEGORY_APPEARANCE,
  isCategoryAppearance,
  type CategoryAppearance,
} from '../constants/category-appearance';
import { localDateString } from '../domain/date';
import { runInTransaction } from './transaction';

export type Category = { id: number; name: string } & CategoryAppearance;
export type ManagedCategory = Category & { archivedAt: string | null };

export async function getActiveCategories(db: SQLiteDatabase): Promise<Category[]> {
  const rows = await db.getAllAsync<Category>(
    'SELECT id, name, icon, color FROM categories WHERE archived_at IS NULL ORDER BY category_order, id',
  );
  return rows;
}

/** Lista também as categorias arquivadas, sem perder o nome usado no histórico. */
export async function getCategories(db: SQLiteDatabase): Promise<ManagedCategory[]> {
  const rows = await db.getAllAsync<ManagedCategory>(
    `SELECT id, name, icon, color, archived_at AS archivedAt
       FROM categories
      ORDER BY category_order, id`,
  );
  return rows;
}

async function categoryNameIsInUse(
  db: SQLiteDatabase,
  name: string,
  exceptId?: number,
): Promise<boolean> {
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT name FROM categories
      WHERE 1 = 1 ${exceptId === undefined ? '' : ' AND id <> ?'}`,
    ...(exceptId === undefined ? [] : [exceptId]),
  );
  // SQLite NOCASE só trata ASCII; JavaScript também converte letras acentuadas,
  // sem remover os acentos que distinguem nomes como "Avó" e "Avô".
  const foldName = (value: string): string => value.normalize('NFC').toLowerCase();
  const foldedName = foldName(name);
  return rows.some((row) => foldName(row.name) === foldedName);
}

function validateAppearance(appearance: CategoryAppearance): void {
  if (!isCategoryAppearance(appearance))
    throw new Error('Selecione um ícone e uma cor do catálogo.');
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
  await db.runAsync(
    `INSERT INTO categories (name, icon, color, category_order)
     VALUES (?, ?, ?, COALESCE((SELECT MAX(category_order) + 1 FROM categories), 1))`,
    normalized,
    appearance.icon,
    appearance.color,
  );
}

/**
 * Reordena apenas as categorias ativas. As posições ocupadas por categorias
 * arquivadas continuam reservadas, portanto arquivar e restaurar não altera a
 * ordem escolhida pelo usuário.
 */
export async function reorderCategories(
  db: SQLiteDatabase,
  orderedActiveIds: number[],
): Promise<void> {
  const rows = await db.getAllAsync<{
    id: number;
    archived_at: string | null;
    category_order: number;
  }>('SELECT id, archived_at, category_order FROM categories ORDER BY category_order, id');
  const activeRows = rows.filter((row) => row.archived_at === null);
  const activeIds = activeRows.map((row) => row.id);
  if (
    activeIds.length !== orderedActiveIds.length ||
    new Set(orderedActiveIds).size !== orderedActiveIds.length ||
    orderedActiveIds.some((id) => !activeIds.includes(id))
  ) {
    throw new Error('A sequência de categorias está desatualizada.');
  }
  // A posição pertence à lista inteira, não à lista filtrada. Assim, um
  // marcador arquivado continua ocupando o seu slot enquanto as ativas são
  // rearranjadas.
  const positions = activeRows.map((row) => {
    return { id: row.id, position: row.category_order };
  });
  const activePositions = rows
    .filter((row) => row.archived_at === null)
    .map((row) => row.category_order);
  const requested = new Map(orderedActiveIds.map((id, index) => [id, activePositions[index]]));
  await runInTransaction(db, async () => {
    // Primeiro usa valores negativos para não haver colisão entre posições.
    for (const item of positions) {
      await db.runAsync(
        'UPDATE categories SET category_order = ? WHERE id = ?',
        -item.position - 1,
        item.id,
      );
    }
    // A segunda passagem usa a posição solicitada (a primeira só remove colisões).
    for (const [id, position] of requested) {
      await db.runAsync('UPDATE categories SET category_order = ? WHERE id = ?', position, id);
    }
  });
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
    normalized,
    appearance.icon,
    appearance.color,
    id,
  );
}

export async function updateCategoryAppearance(
  db: SQLiteDatabase,
  id: number,
  appearance: CategoryAppearance,
): Promise<void> {
  validateAppearance(appearance);
  await db.runAsync(
    'UPDATE categories SET icon = ?, color = ? WHERE id = ?',
    appearance.icon,
    appearance.color,
    id,
  );
}

export async function renameCategory(db: SQLiteDatabase, id: number, name: string): Promise<void> {
  const normalized = name.trim();
  if (!normalized) throw new Error('O nome da categoria é obrigatório.');
  if (await categoryNameIsInUse(db, normalized, id)) {
    throw new Error('Já existe uma categoria com esse nome.');
  }
  await db.runAsync('UPDATE categories SET name = ? WHERE id = ?', normalized, id);
}

/** Ids das categorias marcadas como poupança (ficam fora do "Livre para gastar"). */
export async function getSavingsCategoryIds(db: SQLiteDatabase): Promise<Set<number>> {
  const rows = await db.getAllAsync<{ id: number }>(
    'SELECT id FROM categories WHERE is_savings = 1',
  );
  return new Set(rows.map((row) => row.id));
}

/** Define se a categoria é poupança. */
export async function setCategorySavings(
  db: SQLiteDatabase,
  id: number,
  savings: boolean,
): Promise<void> {
  await db.runAsync('UPDATE categories SET is_savings = ? WHERE id = ?', savings ? 1 : 0, id);
}

export async function archiveCategory(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE categories SET archived_at = CURRENT_TIMESTAMP WHERE id = ?', id);
}

/**
 * Restaura a categoria. As mensalidades dela que ficaram sem lançar enquanto
 * estava arquivada não voltam de uma vez: seguem a partir de `currentMonth`,
 * como uma mensalidade pausada que é retomada.
 */
export async function restoreCategory(
  db: SQLiteDatabase,
  id: number,
  currentMonth: string = localDateString().slice(0, 7),
): Promise<void> {
  // Só mexe nas mensalidades se a categoria estava mesmo arquivada.
  await db.runAsync(
    `UPDATE recurring_expenses
        SET start_month = ?
      WHERE category_id = ?
        AND status = 'active'
        AND start_month < ?
        AND EXISTS (SELECT 1 FROM categories WHERE id = ? AND archived_at IS NOT NULL)`,
    currentMonth,
    id,
    currentMonth,
    id,
  );
  await db.runAsync('UPDATE categories SET archived_at = NULL WHERE id = ?', id);
}

export async function getLastCategoryId(db: SQLiteDatabase): Promise<number | null> {
  const row = await db.getFirstAsync<{ category_id: number }>(
    'SELECT category_id FROM transactions ORDER BY id DESC LIMIT 1',
  );
  return row?.category_id ?? null;
}
