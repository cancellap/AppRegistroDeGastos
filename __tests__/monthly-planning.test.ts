/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import * as initialMigration from '@/../src/db/migrations/001_initial';
import * as monthlyPlanningMigration from '@/../src/db/migrations/007_monthly_planning';
import { archiveCategory, getSavingsCategoryIds, setCategorySavings } from '@/../src/db/categories';
import {
  copyPlanFromPreviousMonth,
  getMonth,
  getOrCreateMonth,
  previewMonth,
  setMonthlyBudget,
  updateMonthlyIncome,
} from '@/../src/db/months';
import { getMonthlyReport } from '@/../src/db/reports';
import { getTransactionsForMonth, insertTransaction } from '@/../src/db/transactions';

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

describe('meses e planejados mensais', () => {
  let sqlite: MemorySQLite;

  beforeEach(async () => {
    sqlite = new MemorySQLite();
    await initializeDatabase(sqlite.db);
  });
  afterEach(() => sqlite.close());

  it('migra meses históricos sem alterar ou remover gastos', async () => {
    const legacy = new MemorySQLite();
    try {
      await initialMigration.up(legacy.db);
      await legacy.runAsync('INSERT INTO categories (id, name) VALUES (?, ?)', 1, 'Casa');
      await legacy.runAsync(
        'INSERT INTO transactions (value_cents, category_id, date) VALUES (?, ?, ?), (?, ?, ?)',
        1234,
        1,
        '2025-12-31',
        5678,
        1,
        '2026-01-02',
      );
      const before = await legacy.getAllAsync(
        'SELECT id, value_cents, category_id, date FROM transactions ORDER BY id',
      );

      await monthlyPlanningMigration.up(legacy.db);

      expect(await legacy.getAllAsync('SELECT month FROM months ORDER BY month')).toEqual([
        { month: '2025-12' },
        { month: '2026-01' },
      ]);
      expect(
        await legacy.getAllAsync(
          'SELECT id, value_cents, category_id, date FROM transactions ORDER BY id',
        ),
      ).toEqual(before);
    } finally {
      legacy.close();
    }
  });

  it('cria de modo idempotente e copia uma única vez os dados do mês anterior mais próximo', async () => {
    await updateMonthlyIncome(sqlite.db, '2026-01', 125000);
    await setMonthlyBudget(sqlite.db, '2026-01', 1, 15000);
    await getOrCreateMonth(sqlite.db, '2026-03');
    await updateMonthlyIncome(sqlite.db, '2026-03', 300000);
    await setMonthlyBudget(sqlite.db, '2026-03', 1, 45000);

    await expect(getOrCreateMonth(sqlite.db, '2026-04')).resolves.toEqual({
      month: '2026-04',
      incomeCents: 300000,
      budgets: [{ categoryId: 1, plannedCents: 45000 }],
    });
    await updateMonthlyIncome(sqlite.db, '2026-04', 325000);
    await setMonthlyBudget(sqlite.db, '2026-04', 1, 50000);
    await expect(getOrCreateMonth(sqlite.db, '2026-04')).resolves.toEqual({
      month: '2026-04',
      incomeCents: 325000,
      budgets: [{ categoryId: 1, plannedCents: 50000 }],
    });
    expect(
      await sqlite.getFirstAsync('SELECT COUNT(*) AS count FROM months WHERE month = ?', '2026-04'),
    ).toEqual({ count: 1 });
    expect(
      await sqlite.getFirstAsync(
        'SELECT COUNT(*) AS count FROM monthly_budgets WHERE month = ?',
        '2026-04',
      ),
    ).toEqual({ count: 1 });
  });

  it('mostra a prévia de um mês sem criá-lo, acompanhando o mês anterior', async () => {
    await updateMonthlyIncome(sqlite.db, '2026-12', 300000);
    await setMonthlyBudget(sqlite.db, '2026-12', 1, 45000);

    await expect(previewMonth(sqlite.db, '2027-02')).resolves.toEqual({
      plan: {
        month: '2027-02',
        incomeCents: 300000,
        budgets: [{ categoryId: 1, plannedCents: 45000 }],
      },
      exists: false,
      source: '2026-12',
    });
    expect(await getMonth(sqlite.db, '2027-02')).toBeNull();

    await updateMonthlyIncome(sqlite.db, '2026-12', 320000);
    expect((await previewMonth(sqlite.db, '2027-02')).plan.incomeCents).toBe(320000);

    await getOrCreateMonth(sqlite.db, '2027-02');
    await expect(previewMonth(sqlite.db, '2027-02')).resolves.toEqual(
      expect.objectContaining({ exists: true, source: null }),
    );
    await expect(previewMonth(sqlite.db, '2020-01')).resolves.toEqual({
      plan: { month: '2020-01', incomeCents: 0, budgets: [] },
      exists: false,
      source: null,
    });
  });

  it('mantém renda e planejados isolados entre meses', async () => {
    await updateMonthlyIncome(sqlite.db, '2026-01', 10000);
    await setMonthlyBudget(sqlite.db, '2026-01', 1, 2500);
    await getOrCreateMonth(sqlite.db, '2026-02');
    await updateMonthlyIncome(sqlite.db, '2026-02', 20000);
    await setMonthlyBudget(sqlite.db, '2026-02', 1, 5000);

    await expect(getMonth(sqlite.db, '2026-01')).resolves.toEqual({
      month: '2026-01',
      incomeCents: 10000,
      budgets: [{ categoryId: 1, plannedCents: 2500 }],
    });
    await expect(getMonth(sqlite.db, '2026-02')).resolves.toEqual({
      month: '2026-02',
      incomeCents: 20000,
      budgets: [{ categoryId: 1, plannedCents: 5000 }],
    });
  });

  it('atribui gastos retroativos ao mês derivado da data textual', async () => {
    await insertTransaction(sqlite.db, 900, 1, '2026-01-31');
    await insertTransaction(sqlite.db, 1200, 1, '2026-02-01');

    await expect(getTransactionsForMonth(sqlite.db, '2026-01')).resolves.toEqual([
      expect.objectContaining({ date: '2026-01-31', valueCents: 900 }),
    ]);
    await expect(getTransactionsForMonth(sqlite.db, '2026-02')).resolves.toEqual([
      expect.objectContaining({ date: '2026-02-01', valueCents: 1200 }),
    ]);
    await expect(getMonthlyReport(sqlite.db, '2026-01')).resolves.toMatchObject({
      totalCents: 900,
    });
    await expect(getMonthlyReport(sqlite.db, '2026-02')).resolves.toMatchObject({
      totalCents: 1200,
    });
  });

  it('rejeita centavos decimais e datas inválidas antes de gravar', async () => {
    await expect(insertTransaction(sqlite.db, 12.5, 1, '2026-01-01')).rejects.toThrow(
      'inteiro positivo em centavos',
    );
    await expect(insertTransaction(sqlite.db, 125, 1, '2026-02-30')).rejects.toThrow(
      'data civil válida',
    );
    await expect(updateMonthlyIncome(sqlite.db, '2026-01', 10.5)).rejects.toThrow(
      'inteiro não negativo em centavos',
    );
    await expect(setMonthlyBudget(sqlite.db, '2026-01', 1, -1)).rejects.toThrow(
      'inteiro não negativo em centavos',
    );
  });

  it('não leva para meses novos o planejado de categoria arquivada, mas mantém o histórico', async () => {
    const lazer = await sqlite.getFirstAsync<{ id: number }>(
      "SELECT id FROM categories WHERE name = 'Lazer'",
    );
    await setMonthlyBudget(sqlite.db, '2026-11', 1, 20000);
    await setMonthlyBudget(sqlite.db, '2026-11', lazer!.id, 35000);
    await archiveCategory(sqlite.db, lazer!.id);

    const january = await getOrCreateMonth(sqlite.db, '2027-01');

    expect(january.budgets).toEqual([{ categoryId: 1, plannedCents: 20000 }]);
    expect((await getMonth(sqlite.db, '2026-11'))?.budgets).toContainEqual({
      categoryId: lazer!.id,
      plannedCents: 35000,
    });
  });

  it('copia renda e planejado do mês anterior sob demanda, sem mexer em arquivadas', async () => {
    const lazer = await sqlite.getFirstAsync<{ id: number }>(
      "SELECT id FROM categories WHERE name = 'Lazer'",
    );
    await updateMonthlyIncome(sqlite.db, '2027-01', 300000);
    await setMonthlyBudget(sqlite.db, '2027-01', lazer!.id, 40000);
    await getOrCreateMonth(sqlite.db, '2027-02');
    // Fevereiro foi criado antes de o usuário ajustar janeiro.
    await updateMonthlyIncome(sqlite.db, '2027-01', 350000);
    await setMonthlyBudget(sqlite.db, '2027-01', 1, 15000);
    await setMonthlyBudget(sqlite.db, '2027-01', lazer!.id, 45000);

    await expect(copyPlanFromPreviousMonth(sqlite.db, '2027-02')).resolves.toBe('2027-01');

    const february = await getMonth(sqlite.db, '2027-02');
    expect(february?.incomeCents).toBe(350000);
    expect(february?.budgets).toEqual(
      expect.arrayContaining([
        { categoryId: 1, plannedCents: 15000 },
        { categoryId: lazer!.id, plannedCents: 45000 },
      ]),
    );
    await expect(copyPlanFromPreviousMonth(sqlite.db, '1999-01')).resolves.toBeNull();
  });

  it('marca Poupança como poupança na migração e permite trocar a marcação', async () => {
    const poupanca = await sqlite.getFirstAsync<{ id: number }>(
      "SELECT id FROM categories WHERE name = 'Poupança'",
    );
    const lazer = await sqlite.getFirstAsync<{ id: number }>(
      "SELECT id FROM categories WHERE name = 'Lazer'",
    );

    expect([...(await getSavingsCategoryIds(sqlite.db))]).toEqual([poupanca!.id]);
    await setCategorySavings(sqlite.db, lazer!.id, true);
    await setCategorySavings(sqlite.db, poupanca!.id, false);
    expect([...(await getSavingsCategoryIds(sqlite.db))]).toEqual([lazer!.id]);
  });
});
