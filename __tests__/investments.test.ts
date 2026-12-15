/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import {
  archiveInvestment,
  createInvestment,
  deleteMovement,
  deleteValuation,
  getInvestment,
  getInvestments,
  insertMovement,
  insertValuation,
  renameInvestment,
  restoreInvestment,
  updateMovement,
} from '@/../src/db/investments';
import { getMonthSummary } from '@/../src/db/reports';
import {
  comparisonBar,
  formatPercent,
  formatSignedCents,
  latestValuation,
  summarizeInvestment,
  summarizePortfolio,
} from '@/../src/domain/investments';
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

const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('cálculos do investimento (funções puras)', () => {
  it('aceite: aportes 1.000 + 500, retirada 200 e valor atual 1.400', () => {
    const summary = summarizeInvestment(
      [
        { kind: 'deposit', amountCents: 100000, date: '2026-10-01' },
        { kind: 'deposit', amountCents: 50000, date: '2026-10-15' },
        { kind: 'withdrawal', amountCents: 20000, date: '2026-11-01' },
      ],
      [{ id: 1, valueCents: 140000, date: '2026-12-01' }],
    );
    expect(summary).toEqual({
      depositsCents: 150000,
      withdrawnCents: 20000,
      investedCents: 130000,
      currentCents: 140000,
      valuationDate: '2026-12-01',
      yieldCents: 10000,
      movementsAfterValuation: 0,
    });
  });

  it('sem atualização não há valor atual nem rendimento', () => {
    const summary = summarizeInvestment(
      [{ kind: 'deposit', amountCents: 500, date: '2026-12-01' }],
      [],
    );
    expect(summary.currentCents).toBeNull();
    expect(summary.yieldCents).toBeNull();
    expect(summary.movementsAfterValuation).toBe(1);
  });

  it('conta movimentos posteriores à última atualização (o mesmo dia não conta)', () => {
    const summary = summarizeInvestment(
      [
        { kind: 'deposit', amountCents: 100, date: '2026-12-01' },
        { kind: 'deposit', amountCents: 100, date: '2026-12-05' },
        { kind: 'withdrawal', amountCents: 50, date: '2026-12-09' },
      ],
      [
        { id: 1, valueCents: 100, date: '2026-12-01' },
        { id: 2, valueCents: 210, date: '2026-12-05' },
      ],
    );
    expect(summary.movementsAfterValuation).toBe(1);
    expect(summary.yieldCents).toBe(210 - 150);
  });

  it('valor atual é a atualização mais recente (no mesmo dia, a última registrada)', () => {
    expect(
      latestValuation([
        { id: 3, valueCents: 1, date: '2026-11-01' },
        { id: 1, valueCents: 2, date: '2026-12-01' },
        { id: 2, valueCents: 3, date: '2026-12-01' },
      ])?.valueCents,
    ).toBe(3);
    expect(latestValuation([])).toBeNull();
  });

  it('rendimento negativo e retirada maior que os aportes', () => {
    const summary = summarizeInvestment(
      [
        { kind: 'deposit', amountCents: 1000, date: '2026-01-01' },
        { kind: 'withdrawal', amountCents: 1500, date: '2026-02-01' },
      ],
      [{ id: 1, valueCents: 0, date: '2026-03-01' }],
    );
    expect(summary.investedCents).toBe(-500);
    expect(summary.yieldCents).toBe(500);
    expect(plain(formatSignedCents(-1234))).toBe('−R$ 12,34');
    expect(plain(formatSignedCents(1234))).toBe('+R$ 12,34');
    expect(plain(formatSignedCents(0))).toBe('R$ 0,00');
  });
});

describe('painel (funções puras)', () => {
  const summary = (investedCents: number, currentCents: number | null) => ({
    depositsCents: investedCents,
    withdrawnCents: 0,
    investedCents,
    currentCents,
    valuationDate: currentCents === null ? null : '2026-12-01',
    yieldCents: currentCents === null ? null : currentCents - investedCents,
    movementsAfterValuation: 0,
  });

  it('soma exata dos investimentos e fatias do maior para o menor', () => {
    const portfolio = summarizePortfolio([
      { id: 1, summary: summary(130000, 140000) },
      { id: 2, summary: summary(50000, null) },
      { id: 3, summary: summary(1000, 1) },
    ]);
    expect(portfolio.totalCents).toBe(140000 + 50000 + 1);
    expect(portfolio.investedCents).toBe(181000);
    expect(portfolio.yieldCents).toBe(10000 - 999);
    expect(portfolio.totalCents).toBe(portfolio.investedCents + portfolio.yieldCents);
    expect(portfolio.withoutValuation).toBe(1);
    expect(portfolio.items.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(portfolio.items[1].estimated).toBe(true);
    expect(portfolio.items[2].share).toBeGreaterThan(0);
    expect(formatPercent(portfolio.items[2].share)).toBe('<0,1%');
    expect(portfolio.items.reduce((sum, item) => sum + item.share, 0)).toBeCloseTo(1);
  });

  it('valor zerado ou negativo não ganha fatia', () => {
    const portfolio = summarizePortfolio([
      { id: 1, summary: summary(-5000, null) },
      { id: 2, summary: summary(1000, 1000) },
    ]);
    expect(portfolio.items.find((item) => item.id === 1)?.share).toBe(0);
    expect(portfolio.items.find((item) => item.id === 2)?.share).toBe(1);
    expect(summarizePortfolio([]).yieldRate).toBeNull();
  });

  it('formata percentuais em pt-BR', () => {
    expect(formatPercent(0.125)).toBe('12,5%');
    expect(formatPercent(0.0004)).toBe('<0,1%');
    expect(formatPercent(0)).toBe('0,0%');
    expect(formatPercent(9100 / 131000, { signed: true })).toBe('+6,9%');
    expect(formatPercent(-0.1, { signed: true })).toBe('−10,0%');
    expect(formatPercent(12.3456)).toBe('1.234,6%');
  });

  it('barra investido x rendimento', () => {
    expect(comparisonBar(0, 0)).toBeNull();
    expect(comparisonBar(100000, 0)).toEqual({ keptPercent: 100, gainPercent: 0, lossPercent: 0 });
    expect(comparisonBar(75000, 25000)).toEqual({
      keptPercent: 75,
      gainPercent: 25,
      lossPercent: 0,
    });
    expect(comparisonBar(100000, 1)?.gainPercent).toBe(2);
    expect(comparisonBar(100000, -10000)).toEqual({
      keptPercent: 90,
      gainPercent: 0,
      lossPercent: 10,
    });
    expect(comparisonBar(100000, -200000)?.lossPercent).toBe(100);
  });
});

describe('investimentos no banco', () => {
  let memory: MemorySQLite;
  let db: SQLiteDatabase;

  beforeEach(async () => {
    memory = new MemorySQLite();
    db = memory.db;
    await initializeDatabase(db);
  });

  afterEach(() => memory.close());

  it('cria, renomeia, arquiva e restaura sem nomes repetidos', async () => {
    const caixinha = await createInvestment(db, '  Caixinha  ');
    const bitcoin = await createInvestment(db, 'Bitcoin');
    await expect(createInvestment(db, 'caixinha')).rejects.toThrow(
      'Já existe um investimento com esse nome.',
    );
    await expect(createInvestment(db, '   ')).rejects.toThrow('Informe o nome do investimento.');
    await expect(renameInvestment(db, bitcoin, 'CAIXINHA')).rejects.toThrow('Já existe');

    await renameInvestment(db, caixinha, 'Caixinha Nubank');
    await renameInvestment(db, caixinha, 'Caixinha Nubank');
    await archiveInvestment(db, caixinha, '2026-12-14');
    expect((await getInvestments(db)).map((item) => [item.name, item.archivedAt])).toEqual([
      ['Bitcoin', null],
      ['Caixinha Nubank', '2026-12-14'],
    ]);

    await restoreInvestment(db, caixinha);
    expect((await getInvestments(db)).map((item) => item.name)).toEqual([
      'Caixinha Nubank',
      'Bitcoin',
    ]);
  });

  it('aceite: registra vários movimentos no mesmo mês e calcula total investido e rendimento', async () => {
    const id = await createInvestment(db, 'Caixinha');
    await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 100000,
      date: '2026-12-02',
      note: null,
    });
    await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 50000,
      date: '2026-12-10',
      note: ' 13º ',
    });
    await insertMovement(db, id, {
      kind: 'withdrawal',
      amountCents: 20000,
      date: '2026-12-11',
      note: '',
    });
    await insertValuation(db, id, 140000, '2026-12-12');

    const detail = await getInvestment(db, id);
    expect(detail?.summary).toEqual(
      expect.objectContaining({
        depositsCents: 150000,
        withdrawnCents: 20000,
        investedCents: 130000,
        currentCents: 140000,
        yieldCents: 10000,
      }),
    );
    expect(detail?.movements.map((movement) => [movement.date, movement.note])).toEqual([
      ['2026-12-11', null],
      ['2026-12-10', '13º'],
      ['2026-12-02', null],
    ]);
    expect((await getInvestments(db))[0].summary.investedCents).toBe(130000);
  });

  it('edita e exclui movimentos', async () => {
    const id = await createInvestment(db, 'Bitcoin');
    const movement = await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 1000,
      date: '2026-12-01',
      note: null,
    });
    await updateMovement(db, movement, {
      kind: 'withdrawal',
      amountCents: 300,
      date: '2026-12-03',
      note: 'Venda',
    });
    expect((await getInvestment(db, id))?.movements).toEqual([
      {
        id: movement,
        investmentId: id,
        kind: 'withdrawal',
        amountCents: 300,
        date: '2026-12-03',
        note: 'Venda',
      },
    ]);
    await deleteMovement(db, movement);
    expect((await getInvestment(db, id))?.movements).toEqual([]);
  });

  it('valida movimentos e atualizações', async () => {
    const id = await createInvestment(db, 'Bitcoin');
    const base = { kind: 'deposit' as const, amountCents: 100, date: '2026-12-01', note: null };
    await expect(insertMovement(db, id, { ...base, amountCents: 0 })).rejects.toThrow();
    await expect(insertMovement(db, id, { ...base, amountCents: 1.5 })).rejects.toThrow();
    await expect(insertMovement(db, id, { ...base, kind: 'x' as never })).rejects.toThrow();
    await expect(insertMovement(db, id, { ...base, date: '2026-02-30' })).rejects.toThrow();
    await expect(insertValuation(db, id, -1, '2026-12-01')).rejects.toThrow();
    await expect(insertValuation(db, id, 100, '2026-13-01')).rejects.toThrow();
    // Zero é um valor atual válido (ex.: investimento resgatado por inteiro).
    await expect(insertValuation(db, id, 0, '2026-12-01')).resolves.toEqual(expect.any(Number));
  });

  it('guarda o histórico de valor e usa o mais recente; avisa movimento posterior', async () => {
    const id = await createInvestment(db, 'Caixinha');
    await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 1000,
      date: '2026-11-01',
      note: null,
    });
    await insertValuation(db, id, 1010, '2026-11-30');
    const latest = await insertValuation(db, id, 1025, '2026-12-10');
    await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 500,
      date: '2026-12-12',
      note: null,
    });

    let detail = await getInvestment(db, id);
    expect(detail?.valuations.map((valuation) => valuation.valueCents)).toEqual([1025, 1010]);
    expect(detail?.summary.currentCents).toBe(1025);
    expect(detail?.summary.movementsAfterValuation).toBe(1);

    await deleteValuation(db, latest);
    detail = await getInvestment(db, id);
    expect(detail?.summary.currentCents).toBe(1010);
    expect(detail?.summary.movementsAfterValuation).toBe(1);
  });

  it('arquivar mantém movimentos e histórico', async () => {
    const id = await createInvestment(db, 'Bitcoin');
    await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 1000,
      date: '2026-11-01',
      note: null,
    });
    await insertValuation(db, id, 900, '2026-11-30');
    await archiveInvestment(db, id, '2026-12-14');
    const detail = await getInvestment(db, id);
    expect(detail?.movements).toHaveLength(1);
    expect(detail?.valuations).toHaveLength(1);
    expect(detail?.summary.yieldCents).toBe(-100);
  });

  it('aportes e retiradas não alteram os gastos do mês', async () => {
    const before = await getMonthSummary(db, '2026-12');
    const id = await createInvestment(db, 'Caixinha');
    await insertMovement(db, id, {
      kind: 'deposit',
      amountCents: 100000,
      date: '2026-12-02',
      note: null,
    });
    await insertMovement(db, id, {
      kind: 'withdrawal',
      amountCents: 5000,
      date: '2026-12-03',
      note: null,
    });
    expect(await getMonthSummary(db, '2026-12')).toEqual(before);
  });
});
