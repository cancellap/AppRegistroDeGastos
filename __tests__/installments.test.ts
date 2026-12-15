/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import {
  cancelInstallmentPlan,
  getInstallmentPlans,
  insertInstallmentPurchase,
} from '@/../src/db/installments';
import { getDescriptionSuggestions, getTransactions } from '@/../src/db/transactions';
import {
  installmentLabel,
  installmentPreview,
  splitInstallments,
} from '@/../src/domain/installments';
import { formatCents } from '@/../src/domain/money';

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

/** Intl usa espaço não separável depois de "R$". */
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('cálculo das parcelas', () => {
  it('R$ 100,00 em 3x gera 33,33, 33,33 e 33,34', () => {
    expect(splitInstallments(10000, 3)).toEqual([3333, 3333, 3334]);
  });

  it('divide exato quando não sobra centavo e sempre soma o total', () => {
    expect(splitInstallments(120000, 12)).toEqual(Array(12).fill(10000));
    const values = splitInstallments(99999, 7);
    expect(values.reduce((a, b) => a + b, 0)).toBe(99999);
    expect(values.slice(0, 6).every((value) => value === values[0])).toBe(true);
  });

  it('rejeita totais e quantidades inválidos', () => {
    expect(() => splitInstallments(0, 3)).toThrow(TypeError);
    expect(() => splitInstallments(1000, 1)).toThrow(TypeError);
    expect(() => splitInstallments(1000, 100)).toThrow(TypeError);
    expect(() => splitInstallments(2, 3)).toThrow(TypeError);
    expect(() => splitInstallments(10.5, 2)).toThrow(TypeError);
  });

  it('monta a descrição e a prévia', () => {
    expect(installmentLabel('Geladeira', 2, 10)).toBe('Geladeira 2/10');
    expect(installmentLabel(null, 1, 3)).toBe('Parcela 1/3');
    expect(plain(installmentPreview(10000, 3, 1, formatCents))).toBe(
      '3x, a primeira de R$ 33,33 (a última de R$ 33,34)',
    );
    expect(plain(installmentPreview(9000, 3, 1, formatCents))).toBe('3x, a primeira de R$ 30,00');
    expect(plain(installmentPreview(100000, 10, 4, formatCents))).toBe(
      '10x de R$ 100,00, lançando da 4ª à 10ª',
    );
  });
});

describe('parcelamentos (Card 06)', () => {
  let sqlite: MemorySQLite;

  beforeEach(async () => {
    sqlite = new MemorySQLite();
    await initializeDatabase(sqlite.db);
  });

  afterEach(() => sqlite.close());

  it('gera uma parcela por mês com "n/N" e a última absorvendo os centavos', async () => {
    await insertInstallmentPurchase(sqlite.db, {
      totalCents: 10000,
      installments: 3,
      firstNumber: 1,
      categoryId: 1,
      date: '2026-12-31',
      description: '  Fone  ',
    });

    const rows = (await getTransactions(sqlite.db)).reverse();
    expect(rows.map((row) => [row.date, row.valueCents, row.description])).toEqual([
      ['2026-12-31', 3333, 'Fone 1/3'],
      ['2027-01-31', 3333, 'Fone 2/3'],
      ['2027-02-28', 3334, 'Fone 3/3'],
    ]);
    expect(
      rows.every((row) => row.installmentId === rows[0].installmentId && row.installmentId),
    ).toBe(true);
  });

  it('cadastra parcelamento em andamento a partir da parcela N', async () => {
    await insertInstallmentPurchase(sqlite.db, {
      totalCents: 100000,
      installments: 10,
      firstNumber: 8,
      categoryId: 1,
      date: '2026-12-05',
      description: null,
    });

    const rows = (await getTransactions(sqlite.db)).reverse();
    expect(rows.map((row) => [row.date, row.valueCents, row.description])).toEqual([
      ['2026-12-05', 10000, 'Parcela 8/10'],
      ['2027-01-05', 10000, 'Parcela 9/10'],
      ['2027-02-05', 10000, 'Parcela 10/10'],
    ]);
  });

  it('mostra o andamento e cancela removendo só as parcelas futuras', async () => {
    const id = await insertInstallmentPurchase(sqlite.db, {
      totalCents: 60000,
      installments: 6,
      firstNumber: 1,
      categoryId: 1,
      date: '2026-10-10',
      description: 'TV',
    });

    let [plan] = await getInstallmentPlans(sqlite.db, '2026-12-14');
    expect(plan).toMatchObject({
      id,
      description: 'TV',
      installments: 6,
      installmentCents: 10000,
      status: 'active',
      paidCount: 3,
      futureCount: 3,
      futureCents: 30000,
      nextDate: '2027-01-10',
      endDate: '2027-03-10',
    });

    expect(await cancelInstallmentPlan(sqlite.db, id, '2026-12-14')).toBe(3);
    const rows = (await getTransactions(sqlite.db)).map((row) => row.description);
    expect(rows).toEqual(['TV 3/6', 'TV 2/6', 'TV 1/6']);
    [plan] = await getInstallmentPlans(sqlite.db, '2026-12-14');
    expect(plan).toMatchObject({
      status: 'cancelled',
      paidCount: 3,
      futureCount: 0,
      nextDate: null,
    });
  });

  it('não lança nada quando os dados são inválidos', async () => {
    await expect(
      insertInstallmentPurchase(sqlite.db, {
        totalCents: 1000,
        installments: 3,
        firstNumber: 4,
        categoryId: 1,
        date: '2026-12-01',
        description: null,
      }),
    ).rejects.toThrow(TypeError);
    await expect(
      insertInstallmentPurchase(sqlite.db, {
        totalCents: 1000,
        installments: 3,
        firstNumber: 1,
        categoryId: 1,
        date: '2026-13-01',
        description: null,
      }),
    ).rejects.toThrow();
    expect(await getTransactions(sqlite.db)).toEqual([]);
  });

  it('não sugere descrições de parcelas', async () => {
    await insertInstallmentPurchase(sqlite.db, {
      totalCents: 1000,
      installments: 2,
      firstNumber: 1,
      categoryId: 1,
      date: '2026-12-01',
      description: 'Sofá',
    });
    expect(await getDescriptionSuggestions(sqlite.db, 'sof')).toEqual([]);
  });
});
