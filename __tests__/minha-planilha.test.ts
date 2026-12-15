/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import * as initial from '@/../src/db/migrations/001_initial';
import * as appearance from '@/../src/db/migrations/003_category_appearance';
import * as categoryOrder from '@/../src/db/migrations/004_category_order';
import * as minhaPlanilha from '@/../src/db/migrations/009_minha_planilha_categories';
import { archiveCategory, getActiveCategories, getCategories } from '@/../src/db/categories';
import { insertTransaction } from '@/../src/db/transactions';
import { setMonthlyBudget } from '@/../src/db/months';
import { isCategoryAppearance } from '@/constants/category-appearance';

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

const PLANILHA = [
  'Transporte',
  'Necessidades',
  'Celular',
  'Cabelo',
  'Inglês',
  'Outros',
  'Mensalidades',
  'Lazer',
  'Poupança',
  'Parcelas',
  'Internet Casa',
];

describe('conjunto inicial "Minha planilha"', () => {
  let sqlite: MemorySQLite;

  beforeEach(() => {
    sqlite = new MemorySQLite();
  });
  afterEach(() => {
    sqlite.close();
  });

  it('cria as onze categorias numa instalação nova, sem duplicar Transporte', async () => {
    await initializeDatabase(sqlite.db);

    const names = (await getActiveCategories(sqlite.db)).map((category) => category.name);
    expect(names).toEqual(['Alimentação', ...PLANILHA]);
    expect(names.filter((name) => name === 'Transporte')).toHaveLength(1);
  });

  it('usa ícones e cores do catálogo', async () => {
    await initializeDatabase(sqlite.db);

    for (const category of await getActiveCategories(sqlite.db)) {
      expect(isCategoryAppearance(category)).toBe(true);
    }
  });

  it('não duplica categorias existentes com outra caixa, espaços ou arquivadas', async () => {
    await initial.up(sqlite.db);
    await appearance.up(sqlite.db);
    await categoryOrder.up(sqlite.db);
    await sqlite.runAsync(
      "INSERT INTO categories (name, icon, color, category_order) VALUES ('  lazer ', 'heart', '#DB2777', 1)",
    );
    await sqlite.runAsync(
      "INSERT INTO categories (name, icon, color, category_order, archived_at) VALUES ('POUPANÇA', 'tag', '#6B7280', 2, '2026-01-01')",
    );

    await minhaPlanilha.up(sqlite.db);

    const categories = await getCategories(sqlite.db);
    expect(categories).toHaveLength(11);
    const lazer = categories.find((category) => category.name === '  lazer ');
    expect(lazer).toMatchObject({ icon: 'heart', color: '#DB2777', archivedAt: null });
    const poupanca = categories.find((category) => category.name === 'POUPANÇA');
    expect(poupanca?.archivedAt).toBe('2026-01-01');
    expect(categories.some((category) => category.name === 'Lazer')).toBe(false);
    expect(categories.some((category) => category.name === 'Poupança')).toBe(false);
  });

  it('acrescenta as novas no fim, preservando a ordem já escolhida', async () => {
    await initial.up(sqlite.db);
    await appearance.up(sqlite.db);
    await categoryOrder.up(sqlite.db);
    await sqlite.runAsync(
      "INSERT INTO categories (name, category_order) VALUES ('Mercado', 1), ('Celular', 2)",
    );

    await minhaPlanilha.up(sqlite.db);

    const names = (await getActiveCategories(sqlite.db)).map((category) => category.name);
    expect(names.slice(0, 2)).toEqual(['Mercado', 'Celular']);
    expect(names.slice(2)).toEqual(PLANILHA.filter((name) => name !== 'Celular'));
  });

  it('roda uma única vez e mantém o resultado ao reabrir o app', async () => {
    await initializeDatabase(sqlite.db);
    await initializeDatabase(sqlite.db);

    expect(await getCategories(sqlite.db)).toHaveLength(12);
  });

  it('arquivar tira a categoria do lançamento sem perder gasto nem planejado', async () => {
    await initializeDatabase(sqlite.db);
    const lazer = (await getActiveCategories(sqlite.db)).find(
      (category) => category.name === 'Lazer',
    )!;
    await insertTransaction(sqlite.db, 4500, lazer.id, '2026-11-10');
    await setMonthlyBudget(sqlite.db, '2026-11', lazer.id, 20000);

    await archiveCategory(sqlite.db, lazer.id);

    expect(
      (await getActiveCategories(sqlite.db)).some((category) => category.id === lazer.id),
    ).toBe(false);
    expect(
      await sqlite.getFirstAsync(
        'SELECT value_cents FROM transactions WHERE category_id = ?',
        lazer.id,
      ),
    ).toEqual({ value_cents: 4500 });
    expect(
      await sqlite.getFirstAsync(
        "SELECT planned_cents FROM monthly_budgets WHERE month = '2026-11' AND category_id = ?",
        lazer.id,
      ),
    ).toEqual({ planned_cents: 20000 });
  });
});
