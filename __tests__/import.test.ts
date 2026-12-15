/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import {
  getExpenseImportContext,
  getMovementImportContext,
  importExpenses,
  importMovements,
  rowsToImport,
} from '@/../src/db/import';
import { getMonth } from '@/../src/db/months';
import { getMonthSummary } from '@/../src/db/reports';
import { getInvestments } from '@/../src/db/investments';
import { insertTransaction } from '@/../src/db/transactions';
import {
  parseDelimited,
  parseImportDate,
  parseMoneyCents,
  parseMovementKind,
  previewExpenses,
  previewMovements,
} from '@/../src/domain/import';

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

/**
 * Aba de mês copiada inteira do Google Sheets (Ctrl+A, Ctrl+C): resumo à
 * esquerda, gastos no meio (H–K) e Devedores/Devendo à direita (M–O).
 */
function monthTab(): string {
  const width = 16;
  const rows: string[][] = [];
  const row = (cells: Record<number, string>) => {
    const line = Array.from({ length: width }, (_, index) => cells[index] ?? '');
    rows.push(line);
  };
  const B = 1,
    C = 2,
    D = 3,
    E = 4,
    F = 5,
    H = 7,
    I = 8,
    J = 9,
    K = 10,
    M = 12,
    N = 13,
    O = 14;
  row({});
  row({ [B]: 'Despesas', [M]: 'Devedores/Devendo' });
  row({
    [B]: 'Renda',
    [C]: 'R$3.200',
    [H]: 'Data',
    [I]: 'Valor',
    [J]: 'Descrição',
    [K]: 'Categoria',
    [M]: 'Valor',
    [N]: 'Descrição',
    [O]: 'Pessoa',
  });
  row({
    [B]: 'Planejado',
    [C]: 'R$2.985',
    [H]: '07/11/2026',
    [I]: 'R$ 52,94',
    [J]: 'Maquiagem',
    [K]: 'Lazer',
    [M]: 'R$ 30,00',
    [N]: 'Pizza',
    [O]: 'Ana',
  });
  row({
    [B]: 'Gastos',
    [C]: 'R$1.030',
    [H]: '07/11/2026',
    [I]: 'R$ 24,00',
    [J]: 'Estacionamento',
    [K]: 'Lazer',
  });
  row({ [H]: '08/11/2026', [I]: 'R$ 15,00', [J]: 'Pastel', [K]: 'lazer' });
  row({ [B]: 'Despesas', [H]: '06/11/2026', [I]: 'R$ 125,00', [K]: 'Inglês' });
  row({
    [D]: 'Planejado',
    [E]: 'Gastos',
    [F]: 'Diferença',
    [H]: '14/11/2026',
    [I]: 'R$ 31,70',
    [J]: 'Mercado',
    [K]: 'Necessidades',
  });
  row({
    [B]: 'Totais',
    [D]: 'R$2.985',
    [E]: 'R$1.030',
    [F]: 'R$1.955',
    [I]: 'R$ 197,51',
    [J]: 'Sofá',
    [K]: 'Parcelas',
  });
  row({
    [B]: 'Transporte',
    [D]: 'R$350',
    [E]: 'R$131',
    [F]: 'R$219',
    [I]: 'R$ 18,45',
    [J]: 'premiere',
    [K]: 'Mensalidades',
  });
  row({
    [B]: 'Lazer',
    [D]: 'R$350',
    [E]: 'R$454',
    [F]: '-R$104',
    [H]: '11/11/2026',
    [I]: 'R$ 31,90',
    [J]: 'spotify',
    [K]: 'Mensalidades',
  });
  row({
    [B]: 'Poupança',
    [D]: 'R$1.500',
    [E]: 'R$0',
    [F]: 'R$1.500',
    [I]: 'R$ 0,99',
    [J]: 'audible',
    [K]: 'Mensalidades',
  });
  row({
    [B]: 'Academia',
    [D]: 'R$100',
    [E]: 'R$0',
    [F]: 'R$100',
    [H]: '14/11/2026',
    [I]: 'R$ 1.007,81',
    [J]: 'uber',
    [K]: 'Transporte',
  });
  row({
    [B]: 'Internet Casa',
    [D]: 'R$0',
    [E]: 'R$0',
    [F]: 'R$0',
    [I]: 'R$ 12,00',
    [J]: 'google one',
    [K]: 'Mensalidades',
  });
  row({ [H]: '15/11/2026', [I]: 'abc', [J]: 'erro', [K]: 'Lazer' });
  row({
    [B]: 'Cartão de crédito:',
    [D]: 'R$ 325,00',
    [E]: '$0',
    [I]: 'R$ 22,96',
    [J]: 'uber',
    [K]: 'Transporte',
  });
  row({ [J]: '', [K]: '' });
  return rows.map((cells) => cells.join('\t')).join('\n');
}

describe('leitura dos valores da planilha', () => {
  it.each([
    ['R$ 1.234,56', 123456],
    ['R$1.234,56', 123456],
    ['R$ 52,94', 5294],
    ['1234,5', 123450],
    ['1.234', 123400],
    ['12.5', 1250],
    ['R$3.200', 320000],
    ['-R$ 3,56', -356],
    ['R$ -3,56', -356],
    ['(10,00)', -1000],
    ['0,99', 99],
  ])('%s = %i centavos', (text, cents) => {
    expect(parseMoneyCents(text)).toBe(cents);
  });

  it.each(['', 'abc', '1,2,3', '1.23.4', 'R$', '12,345'])('rejeita "%s"', (text) => {
    expect(parseMoneyCents(text)).toBeNull();
  });

  it.each([
    ['07/11/2026', '2026-11-07'],
    ['7/1/26', '2026-01-07'],
    ['2026-11-07', '2026-11-07'],
    ['7/jun./26', '2026-06-07'],
    ['jun./25', '2025-06-01'],
    ['dez./26', '2026-12-01'],
    ['Março/2026', '2026-03-01'],
    ['06/2025', '2025-06-01'],
  ])('data %s = %s', (text, date) => {
    expect(parseImportDate(text)).toBe(date);
  });

  it('data vazia é null e data impossível é inválida', () => {
    expect(parseImportDate('  ')).toBeNull();
    expect(parseImportDate('31/02/2026')).toBe('invalid');
    expect(parseImportDate('ontem')).toBe('invalid');
  });

  it('tipos de movimento', () => {
    expect(parseMovementKind('Aporte')).toBe('deposit');
    expect(parseMovementKind('depósito')).toBe('deposit');
    expect(parseMovementKind('Retirada')).toBe('withdrawal');
    expect(parseMovementKind('resgate')).toBe('withdrawal');
    expect(parseMovementKind('')).toBeNull();
    expect(parseMovementKind('talvez')).toBe('invalid');
  });

  it('separa ; , e tabulação, com aspas', () => {
    expect(parseDelimited('a;b\n1;2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseDelimited('a,"R$ 1.234,56",c')).toEqual([['a', 'R$ 1.234,56', 'c']]);
    expect(parseDelimited('a\tb\r\n\r\n"x ""y"""\tz')).toEqual([
      ['a', 'b'],
      ['x "y"', 'z'],
    ]);
  });
});

describe('pré-visualização de gastos', () => {
  const categories = [
    'Transporte',
    'Lazer',
    'Mensalidades',
    'Inglês',
    'Necessidades',
    'Parcelas',
    'Poupança',
    'Internet Casa',
  ];

  it('CSV do roadmap, sem cabeçalho', () => {
    const preview = previewExpenses(
      '07/11/2026;R$ 1.234,56;Mercado;Necessidades\n08/11/2026;10;;lazer',
      {
        categories,
        existing: [],
        fallbackMonth: null,
      },
    );
    expect(
      preview.rows.map((row) => [
        row.date,
        row.valueCents,
        row.description,
        row.categoryName,
        row.status,
      ]),
    ).toEqual([
      ['2026-11-07', 123456, 'Mercado', 'Necessidades', 'new'],
      ['2026-11-08', 1000, null, 'Lazer', 'new'],
    ]);
    expect(preview.plan).toBeNull();
  });

  it('CSV com cabeçalho em outra ordem', () => {
    const preview = previewExpenses(
      'categoria,valor,data,descricao\nLazer,"5,00",01/12/2026,Café',
      {
        categories,
        existing: [],
        fallbackMonth: null,
      },
    );
    expect(preview.rows[0]).toMatchObject({
      date: '2026-12-01',
      valueCents: 500,
      description: 'Café',
      categoryName: 'Lazer',
    });
  });

  it('aba do mês colada inteira: acha os gastos, a renda e o planejado', () => {
    const preview = previewExpenses(monthTab(), { categories, existing: [], fallbackMonth: null });
    expect(preview.rows).toHaveLength(13);
    expect(preview.counts).toEqual({ new: 7, duplicate: 0, error: 6 });
    // Sem mês escolhido, as linhas sem data viram erro pedindo o mês.
    expect(preview.missingDates).toBe(5);
    expect(
      preview.rows.filter((row) => row.errors.includes('Sem data: escolha o mês')),
    ).toHaveLength(5);
    expect(preview.suggestedMonth).toBe('2026-11');
    expect(preview.plan).toEqual({
      incomeCents: 320000,
      budgets: [
        { categoryName: 'Transporte', plannedCents: 35000 },
        { categoryName: 'Lazer', plannedCents: 35000 },
        { categoryName: 'Poupança', plannedCents: 150000 },
        { categoryName: 'Academia', plannedCents: 10000 },
        { categoryName: 'Internet Casa', plannedCents: 0 },
      ],
    });
    expect(preview.toCreate).toEqual(['Academia']);
  });

  it('com o mês escolhido, as linhas sem data vão para o dia 1', () => {
    const preview = previewExpenses(monthTab(), {
      categories,
      existing: [],
      fallbackMonth: '2026-11',
    });
    expect(preview.counts).toEqual({ new: 12, duplicate: 0, error: 1 });
    const audible = preview.rows.find((row) => row.description === 'audible');
    expect(audible).toMatchObject({ date: '2026-11-01', dateFromMonth: true });
    expect(preview.rows.find((row) => row.status === 'error')?.errors).toEqual([
      'Valor inválido: "abc"',
    ]);
    expect(preview.months).toEqual([{ month: '2026-11', count: 12, totalCents: 154026 }]);
  });

  it('aponta duplicados contando ocorrências', () => {
    const text =
      '01/12/2026;5,00;Café;Lazer\n01/12/2026;5,00;café;Lazer\n01/12/2026;5,00;Café;Lazer';
    const preview = previewExpenses(text, {
      categories,
      existing: [
        { date: '2026-12-01', valueCents: 500, categoryName: 'LAZER', description: 'Café' },
      ],
      fallbackMonth: null,
    });
    expect(preview.rows.map((row) => row.status)).toEqual(['duplicate', 'new', 'new']);
  });

  it('erros: sem valor, negativo, sem categoria, data inválida', () => {
    const preview = previewExpenses(
      '01/12/2026;;x;Lazer\n01/12/2026;-5;x;Lazer\n01/12/2026;5;x;\n32/12/2026;5;x;Lazer',
      {
        categories,
        existing: [],
        fallbackMonth: null,
      },
    );
    expect(preview.rows.map((row) => row.errors)).toEqual([
      ['Sem valor'],
      ['O valor precisa ser maior que zero'],
      ['Sem categoria'],
      ['Data inválida: "32/12/2026"'],
    ]);
    expect(preview.toCreate).toEqual([]);
  });
});

describe('pré-visualização de movimentos', () => {
  it('formato do roadmap: investimento;tipo;valor;data', () => {
    const preview = previewMovements(
      'investimento;tipo;valor;data\nTesouro;aporte;R$ 1.000,00;01/10/2026\ntesouro;retirada;200;01/11/2026\nCDB;;-50;\nX;talvez;1;01/11/2026',
      {
        investments: ['Tesouro'],
        existing: [],
        fallbackMonth: '2026-12',
      },
    );
    expect(
      preview.rows.map((row) => [
        row.investmentName,
        row.kind,
        row.valueCents,
        row.date,
        row.status,
      ]),
    ).toEqual([
      ['Tesouro', 'deposit', 100000, '2026-10-01', 'new'],
      ['Tesouro', 'withdrawal', 20000, '2026-11-01', 'new'],
      ['CDB', 'withdrawal', 5000, '2026-12-01', 'new'],
      ['X', 'deposit', 100, '2026-11-01', 'error'],
    ]);
    expect(preview.toCreate).toEqual(['CDB']);
  });

  it('colunas Valor + Mês da aba Poupança, com investimento e tipo escolhidos na tela', () => {
    const text =
      'Aportes\nValor\tMês\nR$ 2.548,44\tjun./25\nR$ 550,00\tjul./25\n\t\nTotal investido:\tR$ 3.098,44';
    const preview = previewMovements(text, {
      investments: [],
      existing: [],
      fallbackMonth: null,
      target: { investmentName: 'Poupança Nubank', kind: 'deposit' },
    });
    expect(
      preview.rows.map((row) => [row.investmentName, row.kind, row.valueCents, row.date]),
    ).toEqual([
      ['Poupança Nubank', 'deposit', 254844, '2025-06-01'],
      ['Poupança Nubank', 'deposit', 55000, '2025-07-01'],
    ]);
    expect(preview.toCreate).toEqual(['Poupança Nubank']);
  });
});

describe('gravação da importação', () => {
  let memory: MemorySQLite;
  beforeEach(async () => {
    memory = new MemorySQLite();
    await initializeDatabase(memory.db);
  });
  afterEach(() => memory.close());

  it('aceite: o mês importado tem os mesmos totais da planilha', async () => {
    const context = await getExpenseImportContext(memory.db);
    const preview = previewExpenses(monthTab(), { ...context, fallbackMonth: '2026-11' });
    const result = await importExpenses(memory.db, rowsToImport(preview.rows, false), {
      plan: preview.plan,
      planMonth: '2026-11',
    });
    expect(result).toEqual({ imported: 12, createdCategories: 1, planMonth: '2026-11' });

    const summary = await getMonthSummary(memory.db, '2026-11');
    expect(summary.totalCents).toBe(154026);
    const month = await getMonth(memory.db, '2026-11');
    expect(month?.incomeCents).toBe(320000);
    const planned = Object.fromEntries(
      (month?.budgets ?? []).map((budget) => [budget.categoryId, budget.plannedCents]),
    );
    const ids = Object.fromEntries(
      (
        await memory.getAllAsync<{ id: number; name: string }>('SELECT id, name FROM categories')
      ).map((row) => [row.name, row.id]),
    );
    expect(planned[ids.Lazer]).toBe(35000);
    expect(planned[ids.Academia]).toBe(10000);
    expect(planned[ids['Internet Casa']]).toBe(0);
  });

  it('importar de novo não duplica nada', async () => {
    const first = previewExpenses(monthTab(), {
      ...(await getExpenseImportContext(memory.db)),
      fallbackMonth: '2026-11',
    });
    await importExpenses(memory.db, rowsToImport(first.rows, false), {
      plan: first.plan,
      planMonth: '2026-11',
    });
    const second = previewExpenses(monthTab(), {
      ...(await getExpenseImportContext(memory.db)),
      fallbackMonth: '2026-11',
    });
    expect(second.counts).toEqual({ new: 0, duplicate: 12, error: 1 });
    expect(second.toCreate).toEqual([]);
    expect(rowsToImport(second.rows, false)).toHaveLength(0);
    expect(rowsToImport(second.rows, true)).toHaveLength(12);
  });

  it('um gasto lançado à mão aparece como duplicado', async () => {
    const lazer = await memory.getFirstAsync<{ id: number }>(
      "SELECT id FROM categories WHERE name = 'Lazer'",
    );
    await insertTransaction(memory.db, 1500, Number(lazer?.id), '2026-11-08', 'Pastel');
    const preview = previewExpenses(monthTab(), {
      ...(await getExpenseImportContext(memory.db)),
      fallbackMonth: '2026-11',
    });
    expect(preview.rows.find((row) => row.description === 'Pastel')?.status).toBe('duplicate');
  });

  it('linha com erro nunca é gravada', async () => {
    const preview = previewExpenses('01/12/2026;abc;x;Lazer', {
      ...(await getExpenseImportContext(memory.db)),
      fallbackMonth: null,
    });
    await expect(importExpenses(memory.db, preview.rows)).rejects.toThrow('A linha 1 tem erro');
    expect((await getMonthSummary(memory.db, '2026-12')).totalCents).toBe(0);
  });

  it('movimentos criam o investimento e entram no total investido', async () => {
    const preview = previewMovements(
      'Tesouro;aporte;1.000;01/10/2026\nTesouro;aporte;500;15/10/2026\nTesouro;retirada;200;01/11/2026',
      {
        ...(await getMovementImportContext(memory.db)),
        fallbackMonth: null,
      },
    );
    expect(await importMovements(memory.db, rowsToImport(preview.rows, false))).toEqual({
      imported: 3,
      createdInvestments: 1,
    });
    const [investment] = await getInvestments(memory.db);
    expect(investment.name).toBe('Tesouro');
    expect(investment.summary.investedCents).toBe(130000);

    const again = previewMovements('Tesouro;aporte;1.000;01/10/2026', {
      ...(await getMovementImportContext(memory.db)),
      fallbackMonth: null,
    });
    expect(again.rows[0].status).toBe('duplicate');
  });
});
