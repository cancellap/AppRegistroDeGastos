import {
  deleteTransaction,
  getDescriptionSuggestions,
  getTransactions,
  insertTransaction,
  updateTransaction,
} from '@/../src/db/transactions';

describe('persistência de gastos', () => {
  it('insere centavos, categoria e data como parâmetros', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;
    await insertTransaction(db, 1234, 7, '2026-10-23');
    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
      1234,
      7,
      '2026-10-23',
      null,
    );
  });

  it('persiste descrição aparada sem alterar centavos nem data local', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;
    await insertTransaction(db, 1, 7, '2027-01-01', '  Uber  ');
    expect((db as { runAsync: jest.Mock }).runAsync.mock.calls[0]).toEqual([
      'INSERT INTO transactions (value_cents, category_id, date, description) VALUES (?, ?, ?, ?)',
      1,
      7,
      '2027-01-01',
      'Uber',
    ]);
  });

  it('consulta sugestões únicas pela parte da descrição, em ordem de uso recente', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [
        {
          description: 'uber',
          categoryId: 2,
          categoryName: 'Transporte',
        },
      ]),
    } as never;
    await expect(getDescriptionSuggestions(db, 'ub')).resolves.toEqual([
      {
        description: 'uber',
        categoryId: 2,
        categoryName: 'Transporte',
      },
    ]);
    const [sql, value] = (db as { getAllAsync: jest.Mock }).getAllAsync.mock.calls[0];
    expect(sql).toContain('instr(lower(t.description), lower(?)) > 0');
    expect(sql).toContain('ORDER BY latest.id DESC');
    expect(sql).toContain('LIMIT 8');
    expect(value).toBe('ub');
  });

  it('não consulta sugestões para texto vazio', async () => {
    const db = { getAllAsync: jest.fn() } as never;
    await expect(getDescriptionSuggestions(db, '  ')).resolves.toEqual([]);
    expect((db as { getAllAsync: jest.Mock }).getAllAsync).not.toHaveBeenCalled();
  });

  it('consulta o nome da categoria arquivada por JOIN sem filtrá-la', async () => {
    const db = {
      getAllAsync: jest.fn(async () => [
        {
          id: 4,
          valueCents: 1250,
          date: '2026-10-23',
          categoryId: 7,
          categoryName: 'Antiga',
          categoryArchived: 1,
        },
      ]),
    } as never;

    await expect(getTransactions(db)).resolves.toEqual([
      expect.objectContaining({
        categoryName: 'Antiga',
        categoryArchived: 1,
      }),
    ]);
    expect((db as { getAllAsync: jest.Mock }).getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('JOIN categories c ON c.id = t.category_id'),
    );
    expect((db as { getAllAsync: jest.Mock }).getAllAsync.mock.calls[0][0]).not.toContain(
      'WHERE c.archived_at IS NULL',
    );
  });

  it('ordena gastos por data descendente e desempata pelo id', async () => {
    const db = { getAllAsync: jest.fn(async () => []) } as never;

    await getTransactions(db);

    expect((db as { getAllAsync: jest.Mock }).getAllAsync.mock.calls[0][0]).toContain(
      'ORDER BY t.date DESC, t.id DESC',
    );
  });

  it('atualiza persistentemente centavos categoria e data do gasto', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;

    await updateTransaction(db, 4, 987, 2, '2027-02-28');

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'UPDATE transactions SET value_cents = ?, category_id = ?, date = ?, description = ? WHERE id = ?',
      987,
      2,
      '2027-02-28',
      null,
      4,
    );
  });

  it('permite editar ou limpar descrição sem trocar centavos e data', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;
    await updateTransaction(db, 4, 987, 2, '2027-02-28', '  Uber  ');
    await updateTransaction(db, 4, 987, 2, '2027-02-28', '');

    expect((db as { runAsync: jest.Mock }).runAsync.mock.calls).toEqual([
      [
        'UPDATE transactions SET value_cents = ?, category_id = ?, date = ?, description = ? WHERE id = ?',
        987,
        2,
        '2027-02-28',
        'Uber',
        4,
      ],
      [
        'UPDATE transactions SET value_cents = ?, category_id = ?, date = ?, description = ? WHERE id = ?',
        987,
        2,
        '2027-02-28',
        null,
        4,
      ],
    ]);
  });

  it('exclui persistentemente o gasto pelo id', async () => {
    const db = { runAsync: jest.fn(async () => undefined) } as never;

    await deleteTransaction(db, 4);

    expect((db as { runAsync: jest.Mock }).runAsync).toHaveBeenCalledWith(
      'DELETE FROM transactions WHERE id = ?',
      4,
    );
  });
});
