import type { SQLiteDatabase } from 'expo-sqlite';
import * as initialMigration from './migrations/001_initial';
import * as initialCategoriesMigration from './migrations/002_initial_categories';
import * as categoryAppearanceMigration from './migrations/003_category_appearance';
import * as categoryOrderMigration from './migrations/004_category_order';
import * as categoryParentMigration from './migrations/005_category_parent';
import * as flattenCategoriesMigration from './migrations/006_flatten_categories';
import * as monthlyPlanningMigration from './migrations/007_monthly_planning';
import * as transactionDescriptionMigration from './migrations/008_transaction_description';
import * as minhaPlanilhaMigration from './migrations/009_minha_planilha_categories';
import * as categorySavingsMigration from './migrations/010_category_savings';
import * as recurringExpensesMigration from './migrations/011_recurring_expenses';
import * as installmentsMigration from './migrations/012_installments';
import * as debtsMigration from './migrations/013_debts';
import * as investmentsMigration from './migrations/014_investments';
import * as repairRecurringOccurrencesMigration from './migrations/015_repair_recurring_occurrences';
import * as appSettingsMigration from './migrations/016_app_settings';
import { runInTransaction } from './transaction';

const MIGRATIONS = [
  initialMigration,
  initialCategoriesMigration,
  categoryAppearanceMigration,
  categoryOrderMigration,
  categoryParentMigration,
  flattenCategoriesMigration,
  monthlyPlanningMigration,
  transactionDescriptionMigration,
  minhaPlanilhaMigration,
  categorySavingsMigration,
  recurringExpensesMigration,
  installmentsMigration,
  debtsMigration,
  investmentsMigration,
  repairRecurringOccurrencesMigration,
  appSettingsMigration,
];

/** Nomes de todas as migrações que esta versão do app conhece. */
export const MIGRATION_NAMES: readonly string[] = MIGRATIONS.map((migration) => migration.name);

export async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const migrationTable = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
  );

  const applied = migrationTable
    ? await db.getAllAsync<{ name: string }>('SELECT name FROM schema_migrations')
    : [];
  const appliedNames = new Set(applied.map((migration) => migration.name));

  for (const migration of MIGRATIONS) {
    if (appliedNames.has(migration.name)) continue;

    await runInTransaction(db, async () => {
      await migration.up(db);
      await db.runAsync('INSERT INTO schema_migrations (name) VALUES (?)', migration.name);
    });
  }
}
