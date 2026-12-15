/**
 * Backup completo (Card 10): um JSON com todas as tabelas do app, linha a
 * linha e com os mesmos ids, para que restaurar em outro celular recrie tudo,
 * inclusive as ligações entre gastos, mensalidades e parcelamentos.
 */

export const BACKUP_FORMAT = 'app-gastos-backup';
export const BACKUP_VERSION = 1;

/** Ordem de gravação: cada tabela vem depois das que ela referencia. */
export const BACKUP_TABLES = [
  'categories',
  'months',
  'monthly_budgets',
  'recurring_expenses',
  'recurring_occurrences',
  'installment_plans',
  'transactions',
  'debts',
  'investments',
  'investment_movements',
  'investment_valuations',
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];
export type BackupRow = Record<string, string | number | null>;

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** Data e hora locais da exportação (AAAA-MM-DD HH:MM). */
  exportedAt: string;
  /** Migrações aplicadas no aparelho de origem. */
  migrations: string[];
  tables: Record<BackupTable, BackupRow[]>;
  /**
   * Preferências do app (`app_settings`). Ausente em backups antigos: aí as
   * preferências deste celular ficam como estão.
   */
  settings?: Record<string, string>;
};

export type BackupSummary = {
  exportedAt: string;
  transactions: number;
  months: number;
  categories: number;
  investments: number;
  movements: number;
  debts: number;
  recurring: number;
  installments: number;
};

export function summarizeBackup(backup: Backup): BackupSummary {
  const { tables } = backup;
  return {
    exportedAt: backup.exportedAt,
    transactions: tables.transactions.length,
    months: tables.months.length,
    categories: tables.categories.length,
    investments: tables.investments.length,
    movements: tables.investment_movements.length,
    debts: tables.debts.length,
    recurring: tables.recurring_expenses.length,
    installments: tables.installment_plans.length,
  };
}

export function backupFileName(exportedAt: string): string {
  return `backup-gastos-${exportedAt.slice(0, 10)}.json`;
}

function isCell(value: unknown): value is string | number | null {
  return (
    value === null ||
    typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/**
 * Lê e valida um arquivo de backup. `knownMigrations` são as migrações deste
 * app: um backup feito por uma versão mais nova (com migrações que esta não
 * conhece) é recusado em vez de restaurado pela metade.
 */
export function parseBackup(
  text: string,
  knownMigrations: readonly string[],
): { ok: true; backup: Backup } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    return { ok: false, error: 'O arquivo não é um backup válido (JSON ilegível).' };
  }
  if (typeof data !== 'object' || data === null) {
    return { ok: false, error: 'O arquivo não é um backup deste app.' };
  }
  const raw = data as Record<string, unknown>;
  if (raw.format !== BACKUP_FORMAT || typeof raw.tables !== 'object' || raw.tables === null) {
    return { ok: false, error: 'O arquivo não é um backup deste app.' };
  }
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) {
    return {
      ok: false,
      error:
        'Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.',
    };
  }
  const migrations = Array.isArray(raw.migrations)
    ? raw.migrations.filter((name): name is string => typeof name === 'string')
    : [];
  const known = new Set(knownMigrations);
  if (migrations.some((name) => !known.has(name))) {
    return {
      ok: false,
      error:
        'Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.',
    };
  }

  const rawTables = raw.tables as Record<string, unknown>;
  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const table of BACKUP_TABLES) {
    const rows = rawTables[table] ?? [];
    if (!Array.isArray(rows))
      return { ok: false, error: `Backup corrompido: "${table}" não é uma lista.` };
    for (const row of rows) {
      if (
        typeof row !== 'object' ||
        row === null ||
        Array.isArray(row) ||
        !Object.values(row as Record<string, unknown>).every(isCell)
      ) {
        return { ok: false, error: `Backup corrompido: há uma linha inválida em "${table}".` };
      }
    }
    tables[table] = rows as BackupRow[];
  }
  let settings: Record<string, string> | undefined;
  if (raw.settings !== undefined) {
    if (
      typeof raw.settings !== 'object' ||
      raw.settings === null ||
      Array.isArray(raw.settings) ||
      !Object.values(raw.settings as Record<string, unknown>).every(
        (value) => typeof value === 'string',
      )
    ) {
      return {
        ok: false,
        error: 'Backup corrompido: as preferências não estão no formato esperado.',
      };
    }
    settings = raw.settings as Record<string, string>;
  }
  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: raw.version,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      migrations,
      tables,
      ...(settings ? { settings } : {}),
    },
  };
}
