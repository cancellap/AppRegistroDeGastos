import {
  archiveCategory,
  createCategory,
  getCategories,
  getActiveCategories,
  getLastCategoryId,
  renameCategory,
  restoreCategory,
} from '@/../src/db/categories';

describe('categorias do lançamento rápido', () => {
  it('consulta somente categorias não arquivadas', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [{ id: 2, name: 'Casa' }]),
    } as never;

    await getActiveCategories(db);

    expect((db as { getAllAsync: jest.Mock }).getAllAsync).toHaveBeenCalledWith(
      'SELECT id, name, icon, color FROM categories WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE',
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
      'INSERT INTO categories (name, icon, color) VALUES (?, ?, ?)',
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

    await expect(createCategory(db, '   ')).rejects.toThrow(
      'O nome da categoria é obrigatório.',
    );
    await expect(renameCategory(db, 7, '\t')).rejects.toThrow(
      'O nome da categoria é obrigatório.',
    );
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

  it('arquiva usando atualização parametrizada e não DELETE', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;

    await archiveCategory(db, 23);

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET archived_at = CURRENT_TIMESTAMP WHERE id = ?',
      23,
    );
    expect((db as { runAsync: jest.Mock }).runAsync.mock.calls[0][0]).not.toContain('DELETE');
  });

  it('restaura usando atualização parametrizada pelo id', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;

    await restoreCategory(db, 23);

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE categories SET archived_at = NULL WHERE id = ?',
      23,
    );
  });
});
