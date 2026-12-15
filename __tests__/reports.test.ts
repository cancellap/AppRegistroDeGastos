import { getMonthlyReport } from '@/../src/db/reports';

describe('consulta do resumo mensal', () => {
  it('usa o primeiro dia inclusivo e o primeiro dia seguinte exclusivo', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ totalCents: 2500 })),
      getAllAsync: jest.fn(async () => [
        {
          categoryId: 3,
          categoryName: 'Antiga',
          categoryArchived: 1,
          totalCents: 2500,
        },
      ]),
    } as never;

    await expect(getMonthlyReport(db, '2024-02')).resolves.toEqual({
      month: '2024-02',
      totalCents: 2500,
      categories: [
        {
          categoryId: 3,
          categoryName: 'Antiga',
          categoryArchived: 1,
          totalCents: 2500,
        },
      ],
    });

    expect((db as { getFirstAsync: jest.Mock }).getFirstAsync).toHaveBeenCalledWith(
      expect.stringContaining('date >= ? AND date < ?'),
      '2024-02-01',
      '2024-03-01',
    );
    expect((db as { getAllAsync: jest.Mock }).getAllAsync).toHaveBeenCalledWith(
      expect.stringContaining('t.date >= ? AND t.date < ?'),
      '2024-02-01',
      '2024-03-01',
    );
  });

  it('soma valores inteiros em centavos sem converter para reais', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ totalCents: 1235 })),
      getAllAsync: jest.fn(async () => [
        {
          categoryId: 1,
          categoryName: 'Casa',
          categoryArchived: 0,
          totalCents: 1235,
        },
      ]),
    } as never;

    await expect(getMonthlyReport(db, '2026-10')).resolves.toMatchObject({
      totalCents: 1235,
      categories: [{ totalCents: 1235 }],
    });

    const query = (db as { getFirstAsync: jest.Mock }).getFirstAsync.mock.calls[0][0] as string;
    expect(query).toContain('SUM(value_cents)');
    expect(query).not.toContain('value / 100');
  });

  it('agrupa por categoria e conserva a categoria arquivada no resultado', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ totalCents: 300 })),
      getAllAsync: jest.fn(async () => [
        {
          categoryId: 4,
          categoryName: 'Antiga',
          categoryArchived: 1,
          totalCents: 300,
        },
      ]),
    } as never;

    await expect(getMonthlyReport(db, '2026-10')).resolves.toEqual(
      expect.objectContaining({
        categories: [
          {
            categoryId: 4,
            categoryName: 'Antiga',
            categoryArchived: 1,
            totalCents: 300,
          },
        ],
      }),
    );

    const query = (db as { getAllAsync: jest.Mock }).getAllAsync.mock.calls[0][0] as string;
    expect(query).toContain('SUM(t.value_cents)');
    expect(query).toMatch(/GROUP BY\s+t\.category_id,\s*c\.name,\s*c\.archived_at/);
    expect(query).toContain('CASE WHEN c.archived_at IS NULL');
  });

  it('filtra fevereiro bissexto sem incluir bordas de janeiro ou março', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ totalCents: 100 })),
      getAllAsync: jest.fn(async () => []),
    } as never;

    await getMonthlyReport(db, '2024-02');

    const args = (db as { getFirstAsync: jest.Mock }).getFirstAsync.mock.calls[0].slice(1);
    expect(args).toEqual(['2024-02-01', '2024-03-01']);
    expect(args).not.toContain('2024-02-29');
    expect((db as { getFirstAsync: jest.Mock }).getFirstAsync.mock.calls[0][0]).toMatch(
      /date >= \? AND date < \?/,
    );
  });

  it('calcula corretamente a virada de ano e mantém arquivadas no agrupamento', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ totalCents: 900 })),
      getAllAsync: jest.fn(async () => []),
    } as never;

    await getMonthlyReport(db, '2026-12');

    expect((db as { getFirstAsync: jest.Mock }).getFirstAsync.mock.calls[0].slice(1)).toEqual([
      '2026-12-01',
      '2027-01-01',
    ]);
    expect((db as { getAllAsync: jest.Mock }).getAllAsync.mock.calls[0][0]).toContain(
      'archived_at',
    );
    expect((db as { getAllAsync: jest.Mock }).getAllAsync.mock.calls[0].slice(1)).toEqual([
      '2026-12-01',
      '2027-01-01',
    ]);
  });

  it('retorna zero quando o mês não tem lançamentos', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => ({ totalCents: 0 })),
      getAllAsync: jest.fn(async () => []),
    } as never;

    await expect(getMonthlyReport(db, '2025-01')).resolves.toMatchObject({
      totalCents: 0,
      categories: [],
    });
  });

  it('propaga erro do banco para a tela tratar como falha de carregamento', async () => {
    const db = {
      getFirstAsync: jest.fn(async () => {
        throw new Error('banco indisponível');
      }),
      getAllAsync: jest.fn(async () => []),
    } as never;

    await expect(getMonthlyReport(db, '2026-10')).rejects.toThrow('banco indisponível');
  });
});
