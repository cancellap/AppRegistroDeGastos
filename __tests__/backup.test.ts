/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase, MIGRATION_NAMES } from '@/../src/db/schema';
import { exportBackup, restoreBackup } from '@/../src/db/backup';
import { setCategorySavings, createCategory } from '@/../src/db/categories';
import { insertDebt, settleDebt } from '@/../src/db/debts';
import { insertInstallmentPurchase } from '@/../src/db/installments';
import {
  createInvestment,
  insertMovement,
  insertValuation,
  archiveInvestment,
} from '@/../src/db/investments';
import { setMonthlyBudget, updateMonthlyIncome } from '@/../src/db/months';
import { insertRecurringTransaction } from '@/../src/db/recurring';
import { insertTransaction } from '@/../src/db/transactions';
import { backupFileName, parseBackup, summarizeBackup } from '@/../src/domain/backup';

class MemorySQLite {
  private readonly connection = new DatabaseSync(':memory:');
  readonly db = this as unknown as SQLiteDatabase;

  async execAsync(sql: string): Promise<void> {
    this.connection.exec(sql);
  }

  async getAllAsync<T>(sql: string, ...values: SQLInputValue[]): Promise<T[]> {
    return this.connection.prepare(sql).all(...values) as T[];
  }

  async getFirstAsync<T>(sql: string, ...values: SQLInputValue[]): Promise<T | null> {
    return (this.connection.prepare(sql).get(...values) as T | undefined) ?? null;
  }

  async runAsync(sql: string, ...values: SQLInputValue[]) {
    return this.connection.prepare(sql).run(...values);
  }

  async withTransactionAsync(task: () => Promise<void>): Promise<void> {
    this.connection.exec('BEGIN');
    try {
      await task();
      this.connection.exec('COMMIT');
    } catch (error) {
      this.connection.exec('ROLLBACK');
      throw error;
    }
  }

  close(): void {
    this.connection.close();
  }
}

async function fill(db: SQLiteDatabase): Promise<void> {
  await createCategory(db, 'Academia', { icon: 'heart', color: '#DB2777' });
  const ids = Object.fromEntries(
    (await db.getAllAsync<{ id: number; name: string }>('SELECT id, name FROM categories')).map(
      (row) => [row.name, row.id],
    ),
  );
  await setCategorySavings(db, ids.Academia, true);
  await db.runAsync(
    'UPDATE categories SET archived_at = ? WHERE id = ?',
    '2026-12-01',
    ids.Celular,
  );
  await updateMonthlyIncome(db, '2026-11', 320000);
  await setMonthlyBudget(db, '2026-11', ids.Lazer, 35000);
  await insertTransaction(
    db,
    5294,
    ids.Lazer,
    '2026-11-07',
    'Maquiagem "rosa"; com vírgula, e acento',
  );
  await insertTransaction(db, 2400, ids.Lazer, '2026-11-07');
  await insertRecurringTransaction(db, 3190, ids.Mensalidades, '2026-11-11', 'spotify');
  await insertInstallmentPurchase(db, {
    totalCents: 10000,
    installments: 3,
    firstNumber: 1,
    categoryId: ids.Parcelas,
    date: '2026-11-20',
    description: 'Sofá',
  });
  const debt = await insertDebt(db, {
    kind: 'owed',
    person: 'Ana',
    description: 'Pizza',
    amountCents: 3000,
    date: '2026-11-08',
  });
  await settleDebt(db, debt, '2026-11-10');
  await insertDebt(db, {
    kind: 'owe',
    person: 'Bia',
    description: null,
    amountCents: 1500,
    date: '2026-11-09',
  });
  const tesouro = await createInvestment(db, 'Tesouro');
  await insertMovement(db, tesouro, {
    kind: 'deposit',
    amountCents: 100000,
    date: '2026-10-01',
    note: 'primeiro',
  });
  await insertMovement(db, tesouro, {
    kind: 'withdrawal',
    amountCents: 20000,
    date: '2026-11-01',
    note: null,
  });
  await insertValuation(db, tesouro, 140000, '2026-12-01');
  const old = await createInvestment(db, 'Antigo');
  await archiveInvestment(db, old, '2026-06-01');
}

describe('backup completo', () => {
  let phoneA: MemorySQLite;
  let phoneB: MemorySQLite;
  beforeEach(async () => {
    phoneA = new MemorySQLite();
    phoneB = new MemorySQLite();
    await initializeDatabase(phoneA.db);
    await initializeDatabase(phoneB.db);
  });
  afterEach(() => {
    phoneA.close();
    phoneB.close();
  });

  it('aceite: trocar de celular e restaurar o backup não perde nada', async () => {
    await fill(phoneA.db);
    const backup = await exportBackup(phoneA.db, new Date(2026, 11, 14, 9, 5));
    expect(backup.exportedAt).toBe('2026-12-14 09:05');
    expect(backupFileName(backup.exportedAt)).toBe('backup-gastos-2026-12-14.json');

    // O arquivo passa por texto, como no compartilhamento entre celulares.
    const text = JSON.stringify(backup);
    const parsed = parseBackup(text, MIGRATION_NAMES);
    if (!parsed.ok) throw new Error(parsed.error);

    // O celular novo já tem algo lançado: o backup substitui tudo.
    await insertTransaction(phoneB.db, 999, 1, '2026-12-01', 'só no celular novo');
    await restoreBackup(phoneB.db, parsed.backup);

    const restored = await exportBackup(phoneB.db, new Date(2026, 11, 14, 9, 5));
    expect(restored.tables).toEqual(backup.tables);
    expect(summarizeBackup(parsed.backup)).toEqual({
      exportedAt: '2026-12-14 09:05',
      transactions: 6,
      months: 1,
      categories: backup.tables.categories.length,
      investments: 2,
      movements: 2,
      debts: 2,
      recurring: 1,
      installments: 1,
    });

    // Um gasto novo depois de restaurar não colide com os ids restaurados.
    await insertTransaction(phoneB.db, 100, 1, '2026-12-02');
    const maxId = await phoneB.getFirstAsync<{ id: number }>(
      'SELECT MAX(id) AS id FROM transactions',
    );
    expect(maxId?.id).toBe(7);
  });

  it('se uma linha for recusada pelo banco, nada muda', async () => {
    await fill(phoneA.db);
    const backup = await exportBackup(phoneA.db);
    await insertTransaction(phoneB.db, 999, 1, '2026-12-01', 'continua aqui');
    const broken = JSON.parse(JSON.stringify(backup));
    broken.tables.transactions[0].value_cents = -5;
    const parsed = parseBackup(JSON.stringify(broken), MIGRATION_NAMES);
    if (!parsed.ok) throw new Error(parsed.error);
    await expect(restoreBackup(phoneB.db, parsed.backup)).rejects.toThrow();
    const rows = await phoneB.getAllAsync<{ description: string }>(
      'SELECT description FROM transactions',
    );
    expect(rows).toEqual([{ description: 'continua aqui' }]);
  });

  it('backup antigo sem tabelas novas restaura o que tem', async () => {
    await fill(phoneA.db);
    const backup = await exportBackup(phoneA.db);
    const old = JSON.parse(JSON.stringify(backup));
    delete old.tables.investments;
    delete old.tables.investment_movements;
    delete old.tables.investment_valuations;
    old.tables.categories = old.tables.categories.map(
      ({ is_savings: _ignored, ...rest }: Record<string, unknown>) => rest,
    );
    old.migrations = old.migrations.filter((name: string) => name < '014');
    const parsed = parseBackup(JSON.stringify(old), MIGRATION_NAMES);
    if (!parsed.ok) throw new Error(parsed.error);
    await restoreBackup(phoneB.db, parsed.backup);
    expect((await phoneB.getAllAsync('SELECT id FROM transactions')).length).toBe(6);
    expect((await phoneB.getAllAsync('SELECT id FROM investments')).length).toBe(0);
    const savings = await phoneB.getAllAsync<{ is_savings: number }>(
      'SELECT DISTINCT is_savings FROM categories',
    );
    expect(savings).toEqual([{ is_savings: 0 }]);
  });

  it('recusa arquivos que não são backup ou de versão mais nova', () => {
    expect(parseBackup('não é json', MIGRATION_NAMES)).toEqual({
      ok: false,
      error: 'O arquivo não é um backup válido (JSON ilegível).',
    });
    expect(parseBackup('{"a":1}', MIGRATION_NAMES)).toEqual({
      ok: false,
      error: 'O arquivo não é um backup deste app.',
    });
    const newer = {
      format: 'app-gastos-backup',
      version: 1,
      migrations: [...MIGRATION_NAMES, '099_futuro'],
      tables: {},
    };
    expect(parseBackup(JSON.stringify(newer), MIGRATION_NAMES)).toMatchObject({
      ok: false,
      error: expect.stringContaining('versão mais nova'),
    });
    const v2 = { format: 'app-gastos-backup', version: 2, migrations: [], tables: {} };
    expect(parseBackup(JSON.stringify(v2), MIGRATION_NAMES)).toMatchObject({ ok: false });
    const badRow = {
      format: 'app-gastos-backup',
      version: 1,
      migrations: [],
      tables: { debts: [{ id: { x: 1 } }] },
    };
    expect(parseBackup(JSON.stringify(badRow), MIGRATION_NAMES)).toEqual({
      ok: false,
      error: 'Backup corrompido: há uma linha inválida em "debts".',
    });
  });
});
