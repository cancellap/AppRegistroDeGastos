import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '003_category_appearance';

export async function up(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(categories)');
  const addIcon = !columns.some((column) => column.name === 'icon');
  const addColor = !columns.some((column) => column.name === 'color');

  // Defaults são fixos nesta versão da migração, independentes do catálogo da UI.
  if (addIcon) {
    await db.execAsync("ALTER TABLE categories ADD COLUMN icon TEXT NOT NULL DEFAULT 'tag'");
  }
  if (addColor) {
    await db.execAsync("ALTER TABLE categories ADD COLUMN color TEXT NOT NULL DEFAULT '#6B7280'");
  }
  if (!addIcon && !addColor) return;

  const categories = await db.getAllAsync<{ id: number; name: string }>(
    'SELECT id, name FROM categories',
  );
  for (const category of categories) {
    const normalized = category.name.trim().normalize('NFC').toLocaleLowerCase('pt-BR');
    const appearance =
      normalized === 'alimentação'
        ? { icon: 'fork.knife', color: '#EA580C' }
        : normalized === 'transporte'
          ? { icon: 'car', color: '#2563EB' }
          : null;
    if (!appearance) continue;
    // Uma nova execução nunca sobrescreve atributos que já existiam.
    if (addIcon)
      await db.runAsync(
        'UPDATE categories SET icon = ? WHERE id = ?',
        appearance.icon,
        category.id,
      );
    if (addColor)
      await db.runAsync(
        'UPDATE categories SET color = ? WHERE id = ?',
        appearance.color,
        category.id,
      );
  }
}
