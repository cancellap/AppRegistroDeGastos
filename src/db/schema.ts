import type { SQLiteDatabase } from 'expo-sqlite';
import * as initialMigration from './migrations/001_initial';
import * as initialCategoriesMigration from './migrations/002_initial_categories';
import * as categoryAppearanceMigration from './migrations/003_category_appearance';

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const migrations = [initialMigration, initialCategoriesMigration, categoryAppearanceMigration];
  const migrationTable = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
  );

  const applied = migrationTable
    ? await db.getAllAsync<{ name: string }>('SELECT name FROM schema_migrations')
    : [];
  const appliedNames = new Set(applied.map((migration) => migration.name));

  for (const migration of migrations) {
    if (appliedNames.has(migration.name)) continue;

    await db.withTransactionAsync(async () => {
      await migration.up(db);
      await db.runAsync(
        'INSERT INTO schema_migrations (name) VALUES (?)',
        migration.name,
      );
    });
  }
}
