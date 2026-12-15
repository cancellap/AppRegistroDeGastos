import type { SQLiteDatabase } from 'expo-sqlite';

export const name = '005_category_parent';

/**
 * A coluna é deliberadamente adicionada sem recriar a tabela: isso mantém os
 * ids, as referências dos lançamentos e a ordem escolhida pelo usuário.
 */
export async function up(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(categories)');
  if (!columns.some((column) => column.name === 'parent_id')) {
    await db.execAsync(
      'ALTER TABLE categories ADD COLUMN parent_id INTEGER REFERENCES categories(id)',
    );
  }
  await db.execAsync('CREATE INDEX IF NOT EXISTS idx_categories_parent ON categories(parent_id);');
  await db.execAsync(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_parent_name
       ON categories(COALESCE(parent_id, 0), name COLLATE NOCASE);`,
  );
}
