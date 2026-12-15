import type { SQLiteDatabase } from 'expo-sqlite';
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  type Backup,
  type BackupRow,
  type BackupTable,
} from '../domain/backup';
import { localDateString } from '../domain/date';
import { getAllSettings } from './settings';
import { runInTransaction } from './transaction';

function localTimestamp(now: Date): string {
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return `${localDateString(now)} ${time}`;
}

export async function exportBackup(db: SQLiteDatabase, now: Date = new Date()): Promise<Backup> {
  const migrations = await db.getAllAsync<{ name: string }>(
    'SELECT name FROM schema_migrations ORDER BY name',
  );
  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const table of BACKUP_TABLES) {
    tables[table] = await db.getAllAsync<BackupRow>(`SELECT * FROM ${table} ORDER BY rowid`);
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: localTimestamp(now),
    migrations: migrations.map((row) => row.name),
    tables,
    settings: await getAllSettings(db),
  };
}

/**
 * Substitui todos os dados pelos do backup, numa única transação: se
 * qualquer linha for recusada pelo banco, nada muda. Colunas que o backup não
 * tem (backup antigo) ficam com o padrão do banco; colunas que o banco não
 * conhece são ignoradas.
 */
export async function restoreBackup(db: SQLiteDatabase, backup: Backup): Promise<void> {
  const columns = new Map<BackupTable, Set<string>>();
  for (const table of BACKUP_TABLES) {
    const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    columns.set(table, new Set(info.map((column) => column.name)));
  }

  await runInTransaction(db, async () => {
    for (const table of [...BACKUP_TABLES].reverse()) {
      await db.runAsync(`DELETE FROM ${table}`);
    }
    for (const table of BACKUP_TABLES) {
      const known = columns.get(table) as Set<string>;
      for (const row of backup.tables[table]) {
        const names = Object.keys(row).filter((name) => known.has(name));
        if (names.length === 0) continue;
        await db.runAsync(
          `INSERT INTO ${table} (${names.map((name) => `"${name}"`).join(', ')})
           VALUES (${names.map(() => '?').join(', ')})`,
          ...names.map((name) => row[name]),
        );
      }
    }
    // Backup antigo (sem preferências): as deste celular ficam como estão.
    if (backup.settings) {
      await db.runAsync('DELETE FROM app_settings');
      for (const [key, value] of Object.entries(backup.settings)) {
        await db.runAsync('INSERT INTO app_settings (key, value) VALUES (?, ?)', key, value);
      }
    }
  });
}
