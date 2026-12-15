/// <reference types="node" />
import { initializeDatabase } from '@/../src/db/schema';
import * as initial from '@/../src/db/migrations/001_initial';
import * as appearance from '@/../src/db/migrations/003_category_appearance';
import * as categoryOrder from '@/../src/db/migrations/004_category_order';
import * as categoryParent from '@/../src/db/migrations/005_category_parent';
import * as flattenCategories from '@/../src/db/migrations/006_flatten_categories';
import * as monthlyPlanning from '@/../src/db/migrations/007_monthly_planning';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  archiveCategory,
  createCategory,
  getActiveCategories,
  getCategories,
  renameCategory,
  reorderCategories,
  restoreCategory,
  updateCategory,
  updateCategoryAppearance,
} from '@/../src/db/categories';
import { getTransactions, insertTransaction } from '@/../src/db/transactions';
import { getMonthlyReport } from '@/../src/db/reports';
import type { CategoryAppearance } from '@/constants/category-appearance';

/** Adaptador da API assíncrona do Expo para SQLite real, sem emulador. */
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

describe('migração numérica da aparência em SQLite real', () => {
  let sqlite: MemorySQLite;

  beforeEach(() => {
    sqlite = new MemorySQLite();
  });
  afterEach(() => {
    sqlite.close();
  });

  it('registra as migrações em ordem numérica', async () => {
    await initializeDatabase(sqlite.db);

    expect(await sqlite.getAllAsync('SELECT name FROM schema_migrations ORDER BY rowid')).toEqual([
      { name: '001_initial' },
      { name: '002_initial_categories' },
      { name: '003_category_appearance' },
      { name: '004_category_order' },
      { name: '005_category_parent' },
      { name: '006_flatten_categories' },
      { name: '007_monthly_planning' },
      { name: '008_transaction_description' },
      { name: '009_minha_planilha_categories' },
      { name: '010_category_savings' },
      { name: '011_recurring_expenses' },
      { name: '012_installments' },
      { name: '013_debts' },
      { name: '014_investments' },
      { name: '015_repair_recurring_occurrences' },
      { name: '016_app_settings' },
    ]);
  });

  it('adiciona descrição nula sem alterar gastos já existentes', async () => {
    await initializeDatabase(sqlite.db);
    await sqlite.runAsync(
      'INSERT INTO transactions (value_cents, category_id, date) VALUES (?, ?, ?)',
      1234,
      1,
      '2026-10-23',
    );
    await sqlite.execAsync('ALTER TABLE transactions DROP COLUMN description;');
    await sqlite.runAsync(
      'DELETE FROM schema_migrations WHERE name = ?',
      '008_transaction_description',
    );

    await initializeDatabase(sqlite.db);

    expect(
      await sqlite.getAllAsync(
        'SELECT id, value_cents, category_id, date, description FROM transactions',
      ),
    ).toEqual([
      {
        id: 1,
        value_cents: 1234,
        category_id: 1,
        date: '2026-10-23',
        description: null,
      },
    ]);
  });

  it('migra categorias legadas para uma ordem baseada no id', async () => {
    await initial.up(sqlite.db);
    await sqlite.runAsync('INSERT INTO categories (id, name) VALUES (?, ?)', 8, 'Mais nova');
    await sqlite.runAsync('INSERT INTO categories (id, name) VALUES (?, ?)', 3, 'Mais antiga');

    await categoryOrder.up(sqlite.db);

    expect(
      await sqlite.getAllAsync('SELECT id, category_order FROM categories ORDER BY id'),
    ).toEqual([
      { id: 3, category_order: 1 },
      { id: 8, category_order: 2 },
    ]);
  });

  it('aplica a migração 005 e a reexecução mantém coluna e índice idempotentes', async () => {
    await initial.up(sqlite.db);
    await categoryParent.up(sqlite.db);
    await categoryParent.up(sqlite.db);

    expect(await sqlite.getAllAsync<{ name: string }>('PRAGMA table_info(categories)')).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'parent_id' })]),
    );
    expect(
      await sqlite.getAllAsync<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_categories_parent'",
      ),
    ).toEqual([{ name: 'idx_categories_parent' }]);
  });

  describe('persistência e regressões de categorias com aparência', () => {
    let sqlite: MemorySQLite;
    const chosen: CategoryAppearance = { icon: 'house', color: '#16A34A' };

    beforeEach(async () => {
      sqlite = new MemorySQLite();
      await initializeDatabase(sqlite.db);
    });
    afterEach(() => {
      sqlite.close();
    });

    it('cria categoria com nome normalizado e aparência padrão cinza', async () => {
      await createCategory(sqlite.db, '  Nova  ');

      expect(await getActiveCategories(sqlite.db)).toContainEqual({
        id: expect.any(Number),
        name: 'Nova',
        icon: 'tag',
        color: '#6B7280',
      });
    });

    it('promove categorias existentes para a lista plana preservando ids, aparência e gastos', async () => {
      await sqlite.db.runAsync(
        'INSERT INTO categories (name, icon, color, category_order, parent_id) VALUES (?, ?, ?, ?, ?)',
        'Mercado',
        chosen.icon,
        chosen.color,
        100,
        1,
      );
      const mercado = (await sqlite.getFirstAsync<{ id: number }>(
        'SELECT id FROM categories WHERE name = ?',
        'Mercado',
      ))!.id;
      await insertTransaction(sqlite.db, 1234, mercado, '2026-10-26');
      await flattenCategories.up(sqlite.db);

      expect(
        await sqlite.getFirstAsync(
          'SELECT id, parent_id, icon, color, category_order FROM categories WHERE id = ?',
          mercado,
        ),
      ).toEqual({
        id: mercado,
        parent_id: null,
        icon: chosen.icon,
        color: chosen.color,
        category_order: 100,
      });
      expect(
        await sqlite.getFirstAsync(
          'SELECT category_id FROM transactions WHERE category_id = ?',
          mercado,
        ),
      ).toEqual({ category_id: mercado });
    });

    it('rejeita nomes repetidos entre todas as categorias', async () => {
      await createCategory(sqlite.db, 'Casa', chosen);
      await expect(createCategory(sqlite.db, 'casa', chosen)).rejects.toThrow(
        'Já existe uma categoria com esse nome.',
      );
    });

    it('persiste a ordem, acrescenta novas categorias ao final e a recupera após reinicializar', async () => {
      const [first, second, ...rest] = (await getActiveCategories(sqlite.db)).map(
        (category) => category.id,
      );
      await reorderCategories(sqlite.db, [second, first, ...rest]);
      await createCategory(sqlite.db, 'Nova');
      await archiveCategory(sqlite.db, second);
      await restoreCategory(sqlite.db, second);
      await initializeDatabase(sqlite.db);

      const ids = (await getActiveCategories(sqlite.db)).map((category) => category.id);
      const nova = (await sqlite.getFirstAsync<{ id: number }>(
        'SELECT id FROM categories WHERE name = ?',
        'Nova',
      ))!.id;
      expect(ids).toEqual([second, first, ...rest, nova]);
    });

    it('cria uma categoria depois da última posição existente', async () => {
      const [first, second, ...rest] = (await getActiveCategories(sqlite.db)).map(
        (category) => category.id,
      );
      await reorderCategories(sqlite.db, [second, first, ...rest]);
      const last = (await sqlite.getFirstAsync<{ max: number }>(
        'SELECT MAX(category_order) AS max FROM categories',
      ))!.max;

      await createCategory(sqlite.db, 'Nova');

      expect(
        await sqlite.getFirstAsync('SELECT category_order FROM categories WHERE name = ?', 'Nova'),
      ).toEqual({ category_order: last + 1 });
    });

    it('recarrega do banco a aparência escolhida ao criar a categoria', async () => {
      await createCategory(sqlite.db, 'Casa', chosen);

      await initializeDatabase(sqlite.db);

      expect(await getCategories(sqlite.db)).toContainEqual({
        id: expect.any(Number),
        name: 'Casa',
        archivedAt: null,
        ...chosen,
      });
    });

    it('salva conjuntamente nome e aparência sem trocar o identificador', async () => {
      await updateCategory(sqlite.db, 1, '  Refeições  ', chosen);

      expect(await getCategories(sqlite.db)).toContainEqual({
        id: 1,
        name: 'Refeições',
        archivedAt: null,
        ...chosen,
      });
    });

    it('recarrega a aparência editada sem redefini-la para o nome inicial', async () => {
      await updateCategory(sqlite.db, 1, 'Alimentação', chosen);

      await initializeDatabase(sqlite.db);

      expect(await getActiveCategories(sqlite.db)).toContainEqual({
        id: 1,
        name: 'Alimentação',
        ...chosen,
      });
    });

    it('altera somente a aparência preservando nome e arquivamento', async () => {
      await archiveCategory(sqlite.db, 1);
      const before = (await getCategories(sqlite.db)).find((category) => category.id === 1)!;

      await updateCategoryAppearance(sqlite.db, 1, chosen);

      expect((await getCategories(sqlite.db)).find((category) => category.id === 1)).toEqual({
        ...before,
        ...chosen,
      });
    });

    it('renomeia sem perder a aparência personalizada nem os gastos vinculados', async () => {
      await updateCategoryAppearance(sqlite.db, 1, chosen);
      await insertTransaction(sqlite.db, 1234, 1, '2028-02-29');

      await renameCategory(sqlite.db, 1, 'Refeições');

      expect(await getActiveCategories(sqlite.db)).toContainEqual({
        id: 1,
        name: 'Refeições',
        ...chosen,
      });
      expect(await getTransactions(sqlite.db)).toEqual([
        expect.objectContaining({
          id: 1,
          categoryId: 1,
          categoryName: 'Refeições',
          valueCents: 1234,
        }),
      ]);
    });

    it('arquiva removendo apenas da seleção ativa e preservando o histórico', async () => {
      await insertTransaction(sqlite.db, 1234, 1, '2028-02-29');

      await archiveCategory(sqlite.db, 1);

      expect((await getActiveCategories(sqlite.db)).map((category) => category.id)).not.toContain(
        1,
      );
      expect(await getTransactions(sqlite.db)).toEqual([
        expect.objectContaining({
          id: 1,
          categoryId: 1,
          categoryName: 'Alimentação',
          categoryArchived: 1,
          valueCents: 1234,
        }),
      ]);
    });

    it('restaura com o mesmo identificador e a aparência escolhida', async () => {
      await updateCategoryAppearance(sqlite.db, 1, chosen);
      await archiveCategory(sqlite.db, 1);

      await restoreCategory(sqlite.db, 1);

      expect(await getCategories(sqlite.db)).toContainEqual({
        id: 1,
        name: 'Alimentação',
        archivedAt: null,
        ...chosen,
      });
      expect(await getActiveCategories(sqlite.db)).toContainEqual({
        id: 1,
        name: 'Alimentação',
        ...chosen,
      });
    });

    it('editar categoria arquivada não a restaura implicitamente', async () => {
      await archiveCategory(sqlite.db, 1);
      const before = (await getCategories(sqlite.db)).find((category) => category.id === 1)!;

      await updateCategory(sqlite.db, 1, 'Refeições', chosen);

      expect((await getCategories(sqlite.db)).find((category) => category.id === 1)).toEqual({
        ...before,
        name: 'Refeições',
        ...chosen,
      });
    });

    it.each([
      ['ícone desconhecido', { icon: 'invalid', color: '#16A34A' }],
      ['cor fora do catálogo', { icon: 'house', color: '#000000' }],
    ])('rejeita %s sem alterar a categoria persistida', async (_, invalid) => {
      const before = await getCategories(sqlite.db);

      await expect(
        updateCategory(sqlite.db, 1, 'Outro', invalid as CategoryAppearance),
      ).rejects.toThrow('Selecione um ícone e uma cor do catálogo.');

      expect(await getCategories(sqlite.db)).toEqual(before);
    });

    it('rejeita criação duplicada sem sobrescrever a aparência existente', async () => {
      const before = await getCategories(sqlite.db);

      await expect(createCategory(sqlite.db, 'ALIMENTAÇÃO', chosen)).rejects.toThrow(
        'Já existe uma categoria com esse nome.',
      );

      expect(await getCategories(sqlite.db)).toEqual(before);
    });

    it.each(['ALIMENTAÇÃO', 'TRANSPORTE'])(
      'rejeita duplicidade de %s na criação e nas duas formas de renomear',
      async (name) => {
        await createCategory(sqlite.db, 'Outra', chosen);
        const before = await getCategories(sqlite.db);

        await expect(createCategory(sqlite.db, ` ${name} `)).rejects.toThrow(
          'Já existe uma categoria com esse nome.',
        );
        await expect(renameCategory(sqlite.db, 3, name)).rejects.toThrow(
          'Já existe uma categoria com esse nome.',
        );
        await expect(updateCategory(sqlite.db, 3, name, chosen)).rejects.toThrow(
          'Já existe uma categoria com esse nome.',
        );

        expect(await getCategories(sqlite.db)).toEqual(before);
      },
    );

    it('permite mudar só a caixa do próprio nome acentuado', async () => {
      await renameCategory(sqlite.db, 1, 'ALIMENTAÇÃO');
      await updateCategory(sqlite.db, 1, 'alimentação', chosen);

      expect(await getCategories(sqlite.db)).toContainEqual({
        id: 1,
        name: 'alimentação',
        archivedAt: null,
        ...chosen,
      });
    });

    const nameOperations = [
      {
        operation: 'criar',
        save: (db: SQLiteDatabase, name: string) => createCategory(db, name, chosen),
      },
      {
        operation: 'renomear',
        save: (db: SQLiteDatabase, name: string) => renameCategory(db, 2, name),
      },
      {
        operation: 'editar nome e aparência',
        save: (db: SQLiteDatabase, name: string) => updateCategory(db, 2, name, chosen),
      },
    ];

    it.each(nameOperations)(
      'impede $operation com nome acentuado duplicado de categoria arquivada',
      async ({ save }) => {
        await archiveCategory(sqlite.db, 1);
        const before = await getCategories(sqlite.db);

        await expect(save(sqlite.db, '  ALIMENTAÇÃO  ')).rejects.toThrow(
          'Já existe uma categoria com esse nome.',
        );

        expect(await getCategories(sqlite.db)).toEqual(before);
      },
    );

    it.each([
      {
        operation: 'renomear',
        save: (db: SQLiteDatabase) => renameCategory(db, 1, 'ALIMENTAÇÃO'),
        appearance: { icon: 'fork.knife', color: '#EA580C' },
      },
      {
        operation: 'editar nome e aparência',
        save: (db: SQLiteDatabase) => updateCategory(db, 1, 'ALIMENTAÇÃO', chosen),
        appearance: chosen,
      },
    ])(
      'permite $operation mudando apenas a caixa do próprio nome acentuado',
      async ({ save, appearance: expectedAppearance }) => {
        await save(sqlite.db);

        expect((await getCategories(sqlite.db)).find(({ id }) => id === 1)).toEqual({
          id: 1,
          name: 'ALIMENTAÇÃO',
          archivedAt: null,
          ...expectedAppearance,
        });
      },
    );

    it('preserva a distinção entre acentos diferentes e nomes sem acento', async () => {
      await createCategory(sqlite.db, 'Avó');
      await createCategory(sqlite.db, 'AVÔ');
      await createCategory(sqlite.db, 'AVO');

      await expect(createCategory(sqlite.db, 'AVÓ')).rejects.toThrow(
        'Já existe uma categoria com esse nome.',
      );
      expect((await getCategories(sqlite.db)).map(({ name }) => name)).toEqual(
        expect.arrayContaining(['Avó', 'AVÔ', 'AVO']),
      );
    });

    it.each(['', ' \t '])('rejeita nome vazio %j sem alterar o banco', async (name) => {
      const before = await getCategories(sqlite.db);

      await expect(createCategory(sqlite.db, name)).rejects.toThrow(
        'O nome da categoria é obrigatório.',
      );
      await expect(renameCategory(sqlite.db, 1, name)).rejects.toThrow(
        'O nome da categoria é obrigatório.',
      );
      await expect(updateCategory(sqlite.db, 1, name, chosen)).rejects.toThrow(
        'O nome da categoria é obrigatório.',
      );

      expect(await getCategories(sqlite.db)).toEqual(before);
    });

    it('rejeita edição para nome duplicado sem salvar parcialmente a aparência', async () => {
      const before = await getCategories(sqlite.db);

      await expect(updateCategory(sqlite.db, 1, 'TRANSPORTE', chosen)).rejects.toThrow(
        'Já existe uma categoria com esse nome.',
      );

      expect(await getCategories(sqlite.db)).toEqual(before);
    });

    it('impede apagar uma categoria com gastos por integridade referencial', async () => {
      await insertTransaction(sqlite.db, 99, 1, '2026-12-31');

      await expect(sqlite.runAsync('DELETE FROM categories WHERE id = ?', 1)).rejects.toThrow(
        /FOREIGN KEY/,
      );
    });

    it('mantém a soma manual em centavos no mês bissexto após mudar aparência e arquivar', async () => {
      await insertTransaction(sqlite.db, 9999, 1, '2028-01-31');
      await insertTransaction(sqlite.db, 10, 1, '2028-02-01');
      await insertTransaction(sqlite.db, 20, 1, '2028-02-29');
      await insertTransaction(sqlite.db, 1234, 2, '2028-02-29');
      await insertTransaction(sqlite.db, 8888, 1, '2028-03-01');
      await updateCategoryAppearance(sqlite.db, 1, chosen);
      await archiveCategory(sqlite.db, 1);

      expect(await getMonthlyReport(sqlite.db, '2028-02')).toEqual({
        month: '2028-02',
        totalCents: 10 + 20 + 1234,
        categories: [
          { categoryId: 2, categoryName: 'Transporte', categoryArchived: 0, totalCents: 1234 },
          { categoryId: 1, categoryName: 'Alimentação', categoryArchived: 1, totalCents: 10 + 20 },
        ],
      });
    });

    it('mantém a soma mensal na virada de ano sem incluir janeiro', async () => {
      await insertTransaction(sqlite.db, 10, 1, '2026-12-01');
      await insertTransaction(sqlite.db, 20, 2, '2026-12-31');
      await insertTransaction(sqlite.db, 900, 1, '2027-01-01');

      expect((await getMonthlyReport(sqlite.db, '2026-12')).totalCents).toBe(10 + 20);
    });
  });

  it('atribui garfo e faca laranja à Alimentação inicial', async () => {
    await initializeDatabase(sqlite.db);

    expect(
      await sqlite.getFirstAsync(
        'SELECT icon, color FROM categories WHERE name = ?',
        'Alimentação',
      ),
    ).toEqual({ icon: 'fork.knife', color: '#EA580C' });
  });

  it('atribui carro azul ao Transporte inicial', async () => {
    await initializeDatabase(sqlite.db);

    expect(
      await sqlite.getFirstAsync('SELECT icon, color FROM categories WHERE name = ?', 'Transporte'),
    ).toEqual({ icon: 'car', color: '#2563EB' });
  });

  it.each([
    ['  ALIMENTAÇÃO  ', 'fork.knife', '#EA580C'],
    ['Alimentac\u0327a\u0303o', 'fork.knife', '#EA580C'],
    [' transporte ', 'car', '#2563EB'],
    ['Casa', 'tag', '#6B7280'],
    ['Alimentacao', 'tag', '#6B7280'],
  ])('migra a categoria legada %s para a aparência esperada', async (name, icon, color) => {
    await initial.up(sqlite.db);
    await sqlite.runAsync('INSERT INTO categories (name) VALUES (?)', name);

    await appearance.up(sqlite.db);

    expect(await sqlite.getFirstAsync('SELECT icon, color FROM categories')).toEqual({
      icon,
      color,
    });
  });

  it('aplica etiqueta cinza a inserções novas sem aparência explícita', async () => {
    await initializeDatabase(sqlite.db);

    await sqlite.runAsync('INSERT INTO categories (name) VALUES (?)', 'Nova');

    expect(
      await sqlite.getFirstAsync('SELECT icon, color FROM categories WHERE name = ?', 'Nova'),
    ).toEqual({ icon: 'tag', color: '#6B7280' });
  });

  async function legacyDatabase() {
    await initial.up(sqlite.db);
    await sqlite.execAsync('PRAGMA foreign_keys = ON');
    await sqlite.runAsync(
      'INSERT INTO categories (id, name, archived_at) VALUES (?, ?, ?)',
      7,
      'Casa',
      null,
    );
    await sqlite.runAsync(
      'INSERT INTO categories (id, name, archived_at) VALUES (?, ?, ?)',
      19,
      'Alimentação',
      '2026-01-01 10:00:00',
    );
    await sqlite.runAsync(
      'INSERT INTO transactions (id, value_cents, date, category_id, created_at) VALUES (?, ?, ?, ?, ?)',
      42,
      1234,
      '2028-02-29',
      19,
      '2028-02-29 12:00:00',
    );
  }

  it('preserva integralmente os identificadores nomes e arquivamento das categorias legadas', async () => {
    await legacyDatabase();
    const legacyQuery =
      'SELECT id, name, archived_at FROM categories WHERE id IN (7, 19) ORDER BY id';
    const before = await sqlite.getAllAsync(legacyQuery);

    await initializeDatabase(sqlite.db);

    expect(await sqlite.getAllAsync(legacyQuery)).toEqual(before);
  });

  it('preserva todas as colunas e identificadores das transações legadas', async () => {
    await legacyDatabase();

    await initializeDatabase(sqlite.db);

    expect(await sqlite.getAllAsync('SELECT * FROM transactions ORDER BY id')).toEqual([
      {
        id: 42,
        value_cents: 1234,
        date: '2028-02-29',
        category_id: 19,
        created_at: '2028-02-29 12:00:00',
        description: null,
        recurrence_id: null,
        installment_id: null,
        installment_number: null,
      },
    ]);
  });

  it('mantém a sequência de identificadores ao criar uma categoria depois de migrar', async () => {
    await legacyDatabase();
    await initializeDatabase(sqlite.db);

    await createCategory(sqlite.db, 'Nova');

    expect(await sqlite.getFirstAsync('SELECT id FROM categories WHERE name = ?', 'Nova'))
      // 19 legadas + 11 da "Minha planilha" (ids 20 a 30).
      .toEqual({ id: 31 });
  });

  it('mantém os vínculos dos gastos com categorias arquivadas após migrar', async () => {
    await legacyDatabase();

    await initializeDatabase(sqlite.db);

    expect(
      await sqlite.getAllAsync(
        'SELECT t.id, t.category_id, c.name FROM transactions t JOIN categories c ON c.id = t.category_id',
      ),
    ).toEqual([{ id: 42, category_id: 19, name: 'Alimentação' }]);
    expect(await sqlite.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
  });

  it('aplica a migração 004 ao inicializar um banco legado e é idempotente', async () => {
    await legacyDatabase();

    await initializeDatabase(sqlite.db);
    expect(
      await sqlite.getAllAsync(
        'SELECT id, category_order FROM categories WHERE id IN (7, 19) ORDER BY category_order',
      ),
    ).toEqual([
      { id: 7, category_order: 1 },
      { id: 19, category_order: 2 },
    ]);

    await initializeDatabase(sqlite.db);
    expect(
      await sqlite.getAllAsync(
        'SELECT id, category_order FROM categories WHERE id IN (7, 19) ORDER BY category_order',
      ),
    ).toEqual([
      { id: 7, category_order: 1 },
      { id: 19, category_order: 2 },
    ]);
  });

  it('não duplica categorias ou migrações na inicialização repetida', async () => {
    await initializeDatabase(sqlite.db);
    const before = await sqlite.getAllAsync('SELECT * FROM categories ORDER BY id');

    await initializeDatabase(sqlite.db);

    expect(await sqlite.getAllAsync('SELECT * FROM categories ORDER BY id')).toEqual(before);
    expect(await sqlite.getFirstAsync('SELECT COUNT(*) AS total FROM schema_migrations')).toEqual({
      total: 16,
    });
  });

  it('não redefine a escolha salva na inicialização repetida nem na reexecução direta', async () => {
    await initializeDatabase(sqlite.db);
    await sqlite.runAsync(
      'UPDATE categories SET icon = ?, color = ? WHERE name = ?',
      'gift',
      '#9333EA',
      'Alimentação',
    );

    await initializeDatabase(sqlite.db);
    await appearance.up(sqlite.db);

    expect(
      await sqlite.getFirstAsync(
        'SELECT icon, color FROM categories WHERE name = ?',
        'Alimentação',
      ),
    ).toEqual({ icon: 'gift', color: '#9333EA' });
  });

  it.each([
    ["icon TEXT NOT NULL DEFAULT 'heart'", { icon: 'heart', color: '#EA580C' }],
    ["color TEXT NOT NULL DEFAULT '#16A34A'", { icon: 'fork.knife', color: '#16A34A' }],
  ])('preserva a coluna já existente em migração parcial: %s', async (column, expected) => {
    await initial.up(sqlite.db);
    await sqlite.execAsync(`ALTER TABLE categories ADD COLUMN ${column}`);
    await sqlite.runAsync('INSERT INTO categories (name) VALUES (?)', 'Alimentação');

    await appearance.up(sqlite.db);

    expect(await sqlite.getFirstAsync('SELECT icon, color FROM categories')).toEqual(expected);
  });
});
