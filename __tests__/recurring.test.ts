/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from '@/../src/db/schema';
import { archiveCategory, restoreCategory } from '@/../src/db/categories';
import { getMonth } from '@/../src/db/months';
import {
  applyRecurringExpenses,
  endRecurringExpense,
  getRecurringExpenses,
  insertRecurringTransaction,
  pauseRecurringExpense,
  resumeRecurringExpense,
  updateRecurringExpense,
} from '@/../src/db/recurring';
import {
  deleteTransaction,
  getTransactions,
  insertTransaction,
  updateTransaction,
} from '@/../src/db/transactions';
import { daysInMonth, monthsBetween, nextMonth, occurrenceDate } from '@/../src/domain/recurrence';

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

describe('datas das mensalidades', () => {
  it('usa o último dia quando o dia não existe no mês', () => {
    expect(occurrenceDate('2027-02', 31)).toBe('2027-02-28');
    expect(occurrenceDate('2028-02', 30)).toBe('2028-02-29');
    expect(occurrenceDate('2027-04', 31)).toBe('2027-04-30');
    expect(occurrenceDate('2027-01', 5)).toBe('2027-01-05');
    expect(daysInMonth('2100-02')).toBe(28);
  });

  it('percorre meses virando o ano', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(monthsBetween('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(monthsBetween('2027-03', '2027-02')).toEqual([]);
  });

  it('rejeita dia fora de 1 a 31', () => {
    expect(() => occurrenceDate('2027-01', 0)).toThrow(TypeError);
    expect(() => occurrenceDate('2027-01', 32)).toThrow(TypeError);
  });
});

describe('mensalidades (Card 05)', () => {
  let sqlite: MemorySQLite;

  beforeEach(async () => {
    sqlite = new MemorySQLite();
    await initializeDatabase(sqlite.db);
  });

  afterEach(() => sqlite.close());

  async function recurringRows() {
    return (await getTransactions(sqlite.db))
      .filter((transaction) => transaction.recurrenceId)
      .map(({ date, valueCents, description }) => ({ date, valueCents, description }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  it('conserta a tabela de ocorrências deixada pelo protótipo antigo de mensalidades', async () => {
    // Aparelho que rodou o protótipo (migração 010_recurring_expenses): a 011
    // manteve a recurring_occurrences dele, com rule_id em vez de recurrence_id.
    await sqlite.db.execAsync(`
      DROP TABLE recurring_occurrences;
      CREATE TABLE recurring_occurrences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        rule_id INTEGER NOT NULL,
        month TEXT NOT NULL,
        transaction_id INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (rule_id, month)
      );
      INSERT INTO recurring_occurrences (rule_id, month) VALUES (1, '2026-11');
      DELETE FROM schema_migrations WHERE name = '015_repair_recurring_occurrences';
      INSERT INTO schema_migrations (name) VALUES ('010_recurring_expenses');
    `);
    await expect(
      insertRecurringTransaction(sqlite.db, 11000, 1, '2026-12-14', 'Claude'),
    ).rejects.toThrow(/recurrence_id/);

    await initializeDatabase(sqlite.db);

    const id = await insertRecurringTransaction(sqlite.db, 11000, 1, '2026-12-14', 'Claude');
    expect(await getRecurringExpenses(sqlite.db)).toEqual([
      expect.objectContaining({ id, valueCents: 11000, lastMonth: '2026-12' }),
    ]);
    expect(await applyRecurringExpenses(sqlite.db, '2026-12')).toBe(0);
    // Os dados do protótipo ficam guardados à parte, e ele sai da lista de migrações.
    expect(
      await sqlite.db.getAllAsync(
        'SELECT rule_id AS ruleId, month FROM recurring_occurrences_prototipo',
      ),
    ).toEqual([{ ruleId: 1, month: '2026-11' }]);
    expect(
      await sqlite.db.getAllAsync(
        "SELECT name FROM schema_migrations WHERE name IN ('010_recurring_expenses', '015_repair_recurring_occurrences')",
      ),
    ).toEqual([{ name: '015_repair_recurring_occurrences' }]);
  });

  it('o gasto lançado com "Repetir todo mês" já é a ocorrência do mês', async () => {
    const id = await insertRecurringTransaction(sqlite.db, 3990, 1, '2026-12-10', ' Netflix ');

    expect(await getRecurringExpenses(sqlite.db)).toEqual([
      expect.objectContaining({
        id,
        description: 'Netflix',
        valueCents: 3990,
        categoryId: 1,
        day: 10,
        startMonth: '2026-12',
        status: 'active',
        lastMonth: '2026-12',
      }),
    ]);
    expect(await applyRecurringExpenses(sqlite.db, '2026-12')).toBe(0);
    expect(await recurringRows()).toEqual([
      { date: '2026-12-10', valueCents: 3990, description: 'Netflix' },
    ]);
  });

  it('lança nos meses seguintes e reabrir o app várias vezes não duplica', async () => {
    await insertRecurringTransaction(sqlite.db, 3990, 1, '2026-12-31', 'Academia');

    expect(await applyRecurringExpenses(sqlite.db, '2027-02')).toBe(2);
    for (let i = 0; i < 5; i += 1) {
      expect(await applyRecurringExpenses(sqlite.db, '2027-02')).toBe(0);
    }

    expect(await recurringRows()).toEqual([
      { date: '2026-12-31', valueCents: 3990, description: 'Academia' },
      { date: '2027-01-31', valueCents: 3990, description: 'Academia' },
      { date: '2027-02-28', valueCents: 3990, description: 'Academia' },
    ]);
    // O mês lançado existe, como em qualquer primeiro acesso.
    expect(await getMonth(sqlite.db, '2027-02')).not.toBeNull();
  });

  it('um lançamento excluído não volta', async () => {
    await insertRecurringTransaction(sqlite.db, 1500, 1, '2026-12-05', 'Spotify');
    await applyRecurringExpenses(sqlite.db, '2027-01');
    const january = (await getTransactions(sqlite.db)).find((item) => item.date === '2027-01-05');
    await deleteTransaction(sqlite.db, january!.id);

    await applyRecurringExpenses(sqlite.db, '2027-01');
    await applyRecurringExpenses(sqlite.db, '2027-02');

    expect((await recurringRows()).map((row) => row.date)).toEqual(['2026-12-05', '2027-02-05']);
  });

  it('editar um lançamento não altera a recorrência, e editar a recorrência não altera o passado', async () => {
    const id = await insertRecurringTransaction(sqlite.db, 1500, 1, '2026-12-05', 'Spotify');
    const [launched] = await getTransactions(sqlite.db);
    await updateTransaction(sqlite.db, launched.id, 9999, 2, '2026-12-20', 'Outro');

    expect((await getRecurringExpenses(sqlite.db))[0]).toEqual(
      expect.objectContaining({
        valueCents: 1500,
        categoryId: 1,
        day: 5,
        description: 'Spotify',
      }),
    );

    await updateRecurringExpense(sqlite.db, id, {
      valueCents: 2190,
      categoryId: 2,
      day: 8,
      description: 'Spotify Duo',
    });
    await applyRecurringExpenses(sqlite.db, '2027-01');

    expect(await recurringRows()).toEqual([
      { date: '2026-12-20', valueCents: 9999, description: 'Outro' },
      { date: '2027-01-08', valueCents: 2190, description: 'Spotify Duo' },
    ]);
  });

  it('pausar não lança, e retomar não recupera os meses pausados', async () => {
    const id = await insertRecurringTransaction(sqlite.db, 1000, 1, '2026-12-01', 'Jornal');
    await pauseRecurringExpense(sqlite.db, id);

    expect(await applyRecurringExpenses(sqlite.db, '2027-02')).toBe(0);
    await resumeRecurringExpense(sqlite.db, id, '2027-03');
    await applyRecurringExpenses(sqlite.db, '2027-03');

    expect((await recurringRows()).map((row) => row.date)).toEqual(['2026-12-01', '2027-03-01']);
    expect((await getRecurringExpenses(sqlite.db))[0].status).toBe('active');
  });

  it('encerrar para de lançar sem apagar o histórico', async () => {
    const id = await insertRecurringTransaction(sqlite.db, 1000, 1, '2026-12-01', 'Jornal');
    await applyRecurringExpenses(sqlite.db, '2027-01');
    await endRecurringExpense(sqlite.db, id);
    await applyRecurringExpenses(sqlite.db, '2027-04');

    expect((await recurringRows()).map((row) => row.date)).toEqual(['2026-12-01', '2027-01-01']);
    expect(await getRecurringExpenses(sqlite.db)).toEqual([
      expect.objectContaining({ id, status: 'ended', lastMonth: '2027-01' }),
    ]);
    // Encerrada não volta a ficar ativa nem aceita edição.
    await resumeRecurringExpense(sqlite.db, id, '2027-04');
    await updateRecurringExpense(sqlite.db, id, {
      valueCents: 1,
      categoryId: 1,
      day: 1,
      description: null,
    });
    expect((await getRecurringExpenses(sqlite.db))[0]).toEqual(
      expect.objectContaining({
        status: 'ended',
        valueCents: 1000,
      }),
    );
  });

  it('não lança em categoria arquivada', async () => {
    await insertRecurringTransaction(sqlite.db, 1000, 1, '2026-12-01', 'Jornal');
    await archiveCategory(sqlite.db, 1);

    expect(await applyRecurringExpenses(sqlite.db, '2027-02')).toBe(0);
    expect(await getRecurringExpenses(sqlite.db)).toEqual([
      expect.objectContaining({ categoryArchived: 1, status: 'active' }),
    ]);
  });

  it('restaurar a categoria não lança de uma vez os meses em que ficou arquivada', async () => {
    await insertRecurringTransaction(sqlite.db, 1000, 1, '2026-12-01', 'Jornal');
    await archiveCategory(sqlite.db, 1);
    await applyRecurringExpenses(sqlite.db, '2027-02');

    await restoreCategory(sqlite.db, 1, '2027-03');
    expect(await applyRecurringExpenses(sqlite.db, '2027-03')).toBe(1);

    expect((await recurringRows()).map((row) => row.date)).toEqual(['2026-12-01', '2027-03-01']);
  });

  it('gastos comuns continuam sem recorrência', async () => {
    await insertTransaction(sqlite.db, 500, 1, '2026-12-01', 'Café');
    expect((await getTransactions(sqlite.db))[0].recurrenceId).toBeNull();
    expect(await applyRecurringExpenses(sqlite.db, '2027-01')).toBe(0);
  });

  it('valida valor e dia', async () => {
    await expect(insertRecurringTransaction(sqlite.db, 0, 1, '2026-12-01')).rejects.toThrow(
      TypeError,
    );
    const id = await insertRecurringTransaction(sqlite.db, 100, 1, '2026-12-01');
    await expect(
      updateRecurringExpense(sqlite.db, id, {
        valueCents: 100,
        categoryId: 1,
        day: 32,
        description: null,
      }),
    ).rejects.toThrow(TypeError);
  });

  it('a migração preserva gastos e pode rodar de novo', async () => {
    await insertTransaction(sqlite.db, 500, 1, '2026-12-01');
    await sqlite.db.runAsync("DELETE FROM schema_migrations WHERE name = '011_recurring_expenses'");
    await initializeDatabase(sqlite.db);

    expect(await getTransactions(sqlite.db)).toHaveLength(1);
  });
});
