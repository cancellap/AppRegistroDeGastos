import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '002_initial_categories';

export async function up(db: SQLiteDatabase): Promise<void> {
  const result = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM categories',
  );

  if ((result?.count ?? 0) > 0) return;

  await db.runAsync(
    'INSERT INTO categories (name) VALUES (?), (?)',
    'Alimentação',
    'Transporte',
  );
}
