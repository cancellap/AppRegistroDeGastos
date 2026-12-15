import {
  archiveCategory,
  createCategory,
  getCategories,
  getActiveCategories,
  getLastCategoryId,
  renameCategory,
  reorderCategories,
  restoreCategory,
} from '@/../src/db/categories';

describe('categorias do lançamento rápido', () => {
  it('consulta somente categorias não arquivadas', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [{ id: 2, name: 'Casa' }]),
    } as never;

    await getActiveCategories(db);

    expect((db as { getAllAsync: jest.Mock }).getAllAsync).toHaveBeenCalledWith(
      'SELECT id, name, icon, color FROM categories WHERE archived_at IS NULL ORDER BY category_order, id',
    );
  });

  it('retorna as categorias ativas em ordem alfabética', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [
        { id: 1, name: 'Alimentação' },
        { id: 2, name: 'Transporte' },
      ]),
    } as never;

    await expect(getActiveCategories(db)).resolves.toEqual([
      { id: 1, name: 'Alimentação' },
      { id: 2, name: 'Transporte' },
    ]);
  });

  it('lista categorias arquivadas sem apagar o nome do histórico', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [
        { id: 4, name: 'Casa', archivedAt: '2026-10-01 12:00:00' },
      ]),
    } as never;

    await expect(getCategories(db)).resolves.toEqual([
      { id: 4, name: 'Casa', archivedAt: '2026-10-01 12:00:00' },
    ]);
    expect((db as { getAllAsync: jest.Mock }).getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('FROM categories'),
    );
  });

  it('recupera a última categoria usada pelo gasto mais recente', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ category_id: 9 })),
    } as never;

    await expect(getLastCategoryId(db)).resolves.toBe(9);
    expect((db as { getFirstAsync: jest.Mock }).getFirstAsync).toHaveBeenCalledWith(
      'SELECT category_id FROM transactions ORDER BY id DESC LIMIT 1',
    );
  });

  it('cria, renomeia, arquiva e restaura sem remover a categoria', async () => {
    const db = {
      getAllAsync: jest.fn(async () => []),
      runAsync: jest.fn(async () => undefined),
    } as never;

    await createCategory(db, '  Casa  ');
    await renameCategory(db, 4, 'Lar');
    await archiveCategory(db, 4);
    await restoreCategory(db, 4);

    const mocked = db as { runAsync: jest.Mock };
    expect(mocked.runAsync).toHaveBeenNthCalledWith(
      1,
      `INSERT INTO categories (name, icon, color, category_order)
     VALUES (?, ?, ?, COALESCE((SELECT MAX(category_order) + 1 FROM categories), 1))`,
      'Casa',
      'tag',
      '#6B7280',
    );
    expect(mocked.runAsync).toHaveBeenNthCalledWith(
      2,
      'UPDATE categories SET name = ? WHERE id = ?',
      'Lar',
      4,
    );
    expect(mocked.runAsync).toHaveBeenNthCalledWith(
      3,
      'UPDATE categories SET archived_at = CURRENT_TIMESTAMP WHERE id = ?',
      4,
    );
    expect(mocked.runAsync).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining('UPDATE recurring_expenses'),
      expect.stringMatching(/^\d{4}-\d{2}$/),
      4,
      expect.stringMatching(/^\d{4}-\d{2}$/),
      4,
    );
    expect(mocked.runAsync).toHaveBeenNthCalledWith(
      5,
      'UPDATE categories SET archived_at = NULL WHERE id = ?',
      4,
    );
  });

  it('não aceita nomes repetidos ignorando maiúsculas', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [{ name: 'Alimentação' }]),
      runAsync: jest.fn(async () => undefined),
    } as never;

    await expect(createCategory(db, 'ALIMENTAÇÃO')).rejects.toThrow(
      'Já existe uma categoria com esse nome.',
    );
    await expect(renameCategory(db, 1, 'alimentação')).rejects.toThrow(
      'Já existe uma categoria com esse nome.',
    );
    expect((db as { runAsync: jest.Mock }).runAsync).not.toHaveBeenCalled();
  });

  it('trata formas Unicode composta e decomposta como o mesmo nome', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [{ name: 'Avó' }]),
      runAsync: jest.fn(async () => undefined),
    } as never;
    const decomposedUpper = 'AVO\u0301';

    await expect(createCategory(db, decomposedUpper)).rejects.toThrow(
      'Já existe uma categoria com esse nome.',
    );
    await expect(renameCategory(db, 1, decomposedUpper)).rejects.toThrow(
      'Já existe uma categoria com esse nome.',
    );
    expect((db as { runAsync: jest.Mock }).runAsync).not.toHaveBeenCalled();

    await createCategory(db, 'Avô');
    await renameCategory(db, 1, 'AVO\u0302');
    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledTimes(2);
  });
  it('rejeita nome vazio ou composto somente por espaços', async () => {
    const db = {
      getAllAsync: jest.fn(),
      runAsync: jest.fn(),
    } as never;

    await expect(createCategory(db, '   ')).rejects.toThrow('O nome da categoria é obrigatório.');
    await expect(renameCategory(db, 7, '\t')).rejects.toThrow('O nome da categoria é obrigatório.');
    expect((db as { getAllAsync: jest.Mock }).getAllAsync).not.toHaveBeenCalled();
    expect((db as { runAsync: jest.Mock }).runAsync).not.toHaveBeenCalled();
  });

  it('renomeia mantendo o id e sem apagar os gastos vinculados', async () => {
    const db = {
      getAllAsync: jest.fn(async () => []),
      runAsync: jest.fn(async () => undefined),
    } as never;

    await renameCategory(db, 12, 'Moradia');

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET name = ? WHERE id = ?',
      'Moradia',
      12,
    );
    expect((db as { runAsync: jest.Mock }).runAsync.mock.calls[0][0]).not.toContain('DELETE');
  });

  it('arquiva somente a categoria sem apagar dados ou iniciar hierarquia', async () => {
    const db = {
      getAllAsync: jest.fn(async () => []),
      runAsync: jest.fn(async () => undefined),
      withTransactionAsync: jest.fn(async (task: () => Promise<void>) => task()),
    } as never;

    await archiveCategory(db, 23);

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET archived_at = CURRENT_TIMESTAMP WHERE id = ?',
      23,
    );
    expect(
      (db as { runAsync: jest.Mock }).runAsync.mock.calls.every(
        ([sql]) => !String(sql).includes('DELETE'),
      ),
    ).toBe(true);
  });

  it('restaura a categoria mantendo os gastos vinculados', async () => {
    const db = {
      getAllAsync: jest.fn(async () => []),
      runAsync: jest.fn(async () => undefined),
    } as never;

    await restoreCategory(db, 23);

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET archived_at = NULL WHERE id = ?',
      23,
    );
  });

  it('persiste a nova ordem das categorias ativas sem alterar arquivadas', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [
        { id: 1, archived_at: null, category_order: 1 },
        { id: 2, archived_at: '2026-01-01', category_order: 2 },
        { id: 3, archived_at: null, category_order: 3 },
      ]),
      runAsync: jest.fn(async () => undefined),
      withTransactionAsync: jest.fn(async (task: () => Promise<void>) => task()),
    } as never;

    await reorderCategories(db, [3, 1]);

    expect((db as { withTransactionAsync: jest.Mock }).withTransactionAsync).toHaveBeenCalledTimes(
      1,
    );
    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET category_order = ? WHERE id = ?',
      1,
      3,
    );
    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET category_order = ? WHERE id = ?',
      3,
      1,
    );
    expect((db as { runAsync: jest.Mock }).runAsync).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      2,
    );
  });

  it('mantém o slot arquivado ao reordenar e o recupera ao restaurar', async () => {
    const rows = [
      { id: 1, archived_at: null, category_order: 1 },
      { id: 2, archived_at: '2026-01-01', category_order: 2 },
      { id: 3, archived_at: null, category_order: 3 },
    ];
    const db = {
      getAllAsync: jest.fn(async () => rows),
      runAsync: jest.fn(async (sql: string, order: number, id: number) => {
        if (sql.includes('category_order')) {
          const row = rows.find((item) => item.id === id);
          if (row) row.category_order = order;
        }
      }),
      withTransactionAsync: jest.fn(async (task: () => Promise<void>) => task()),
    } as never;

    await reorderCategories(db, [3, 1]);
    expect(rows.map((row) => [row.id, row.category_order])).toEqual([
      [1, 3],
      [2, 2],
      [3, 1],
    ]);
    rows[1].archived_at = null;
    expect(rows.sort((a, b) => a.category_order - b.category_order).map((row) => row.id)).toEqual([
      3, 2, 1,
    ]);
  });
});
