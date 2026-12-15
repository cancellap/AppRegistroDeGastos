/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import {
  deleteDebt,
  getDebtPeople,
  getDebts,
  insertDebt,
  reopenDebt,
  settleDebt,
  updateDebt,
} from '@/../src/db/debts';
import { getMonthSummary } from '@/../src/db/reports';
import { insertTransaction } from '@/../src/db/transactions';
import { debtTotals, groupByPerson } from '@/../src/domain/debts';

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

describe('totais das pendências (funções puras)', () => {
  const ana = { person: 'Ana', kind: 'owed' as const, amountCents: 5000, settledAt: null };
  const bia = { person: 'Bia', kind: 'owe' as const, amountCents: 12000, settledAt: null };
  const anaPaid = {
    person: 'ana ',
    kind: 'owed' as const,
    amountCents: 999,
    settledAt: '2026-12-01',
  };

  it('soma só o que está em aberto, por tipo', () => {
    expect(debtTotals([ana, bia, anaPaid])).toEqual({
      owedCents: 5000,
      oweCents: 12000,
      balanceCents: -7000,
      openCount: 2,
    });
    expect(debtTotals([])).toEqual({ owedCents: 0, oweCents: 0, balanceCents: 0, openCount: 0 });
  });

  it('agrupa por pessoa ignorando maiúsculas e espaços, maior saldo primeiro', () => {
    const groups = groupByPerson([
      ana,
      bia,
      { ...anaPaid, settledAt: null },
      { ...ana, kind: 'owe' as const, amountCents: 1000 },
    ]);
    expect(groups.map((group) => [group.person, group.balanceCents, group.items.length])).toEqual([
      ['Bia', -12000, 1],
      ['Ana', 5000 + 999 - 1000, 3],
    ]);
  });
});

describe('pendências no banco', () => {
  let memory: MemorySQLite;
  let db: SQLiteDatabase;

  beforeEach(async () => {
    memory = new MemorySQLite();
    db = memory.db;
    await initializeDatabase(db);
  });

  afterEach(() => memory.close());

  it('registra valor, descrição, pessoa e tipo', async () => {
    const id = await insertDebt(db, {
      kind: 'owed',
      person: '  Ana   Lima ',
      description: ' Jantar ',
      amountCents: 4590,
      date: '2026-12-14',
    });
    expect(await getDebts(db)).toEqual([
      {
        id,
        kind: 'owed',
        person: 'Ana Lima',
        description: 'Jantar',
        amountCents: 4590,
        date: '2026-12-14',
        settledAt: null,
      },
    ]);
  });

  it('valida pessoa, valor e tipo', async () => {
    const base = {
      kind: 'owe' as const,
      person: 'Bia',
      description: null,
      amountCents: 100,
      date: '2026-12-14',
    };
    await expect(insertDebt(db, { ...base, person: '  ' })).rejects.toThrow('Informe a pessoa.');
    await expect(insertDebt(db, { ...base, amountCents: 0 })).rejects.toThrow();
    await expect(insertDebt(db, { ...base, amountCents: 1.5 })).rejects.toThrow();
    await expect(insertDebt(db, { ...base, kind: 'x' as never })).rejects.toThrow();
    await expect(insertDebt(db, { ...base, date: '2026-02-30' })).rejects.toThrow();
  });

  it('marca como quitado, reabre, edita e exclui', async () => {
    const id = await insertDebt(db, {
      kind: 'owe',
      person: 'Bia',
      description: null,
      amountCents: 1000,
      date: '2026-11-02',
    });
    await settleDebt(db, id, '2026-12-14');
    expect((await getDebts(db))[0].settledAt).toBe('2026-12-14');
    expect(debtTotals(await getDebts(db)).oweCents).toBe(0);

    await reopenDebt(db, id);
    expect((await getDebts(db))[0].settledAt).toBeNull();

    await updateDebt(db, id, {
      kind: 'owed',
      person: 'Bia',
      description: 'Uber',
      amountCents: 2500,
      date: '2026-11-02',
    });
    expect(await getDebts(db)).toEqual([
      expect.objectContaining({ kind: 'owed', description: 'Uber', amountCents: 2500 }),
    ]);

    await deleteDebt(db, id);
    expect(await getDebts(db)).toEqual([]);
  });

  it('é uma lista única: itens em aberto de meses passados continuam, quitados vão para o fim', async () => {
    const old = await insertDebt(db, {
      kind: 'owed',
      person: 'Ana',
      description: 'Show',
      amountCents: 20000,
      date: '2026-08-10',
    });
    const paid = await insertDebt(db, {
      kind: 'owed',
      person: 'Caio',
      description: null,
      amountCents: 300,
      date: '2026-07-01',
    });
    const recent = await insertDebt(db, {
      kind: 'owe',
      person: 'Bia',
      description: null,
      amountCents: 700,
      date: '2026-12-14',
    });
    await settleDebt(db, paid, '2026-09-01');

    expect((await getDebts(db)).map((debt) => debt.id)).toEqual([old, recent, paid]);
    expect(debtTotals(await getDebts(db))).toEqual({
      owedCents: 20000,
      oweCents: 700,
      balanceCents: 19300,
      openCount: 2,
    });
  });

  it('lista as pessoas usadas sem repetir, da mais recente para a mais antiga', async () => {
    await insertDebt(db, {
      kind: 'owed',
      person: 'Ana',
      description: null,
      amountCents: 1,
      date: '2026-12-01',
    });
    await insertDebt(db, {
      kind: 'owe',
      person: 'Bia',
      description: null,
      amountCents: 1,
      date: '2026-12-01',
    });
    await insertDebt(db, {
      kind: 'owe',
      person: 'ana',
      description: null,
      amountCents: 1,
      date: '2026-12-01',
    });
    expect(await getDebtPeople(db)).toEqual(['ana', 'Bia']);
  });

  it('aceite: pendências não alteram o total de gastos do mês', async () => {
    const category = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM categories ORDER BY id LIMIT 1',
    );
    await insertTransaction(db, 10000, category!.id, '2026-12-05');
    const before = await getMonthSummary(db, '2026-12');

    await insertDebt(db, {
      kind: 'owe',
      person: 'Bia',
      description: null,
      amountCents: 50000,
      date: '2026-12-05',
    });
    await insertDebt(db, {
      kind: 'owed',
      person: 'Ana',
      description: null,
      amountCents: 30000,
      date: '2026-12-06',
    });

    expect(await getMonthSummary(db, '2026-12')).toEqual(before);
  });
});
