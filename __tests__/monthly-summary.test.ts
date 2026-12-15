/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';

import { createCategory, setCategorySavings } from '@/../src/db/categories';
import { getOrCreateMonth, setMonthlyBudget } from '@/../src/db/months';
import { getMonthlySummaryInput } from '@/../src/db/monthly-summary';
import { initializeDatabase } from '@/../src/db/schema';
import { insertTransaction } from '@/../src/db/transactions';
import {
  easterSunday,
  isBusinessDay,
  nationalHolidays,
  nthBusinessDay,
} from '@/../src/domain/business-days';
import {
  buildMonthlySummary,
  pendingSummary,
  percentChange,
  planSummaryNotifications,
  type MonthlySummaryInput,
} from '@/../src/domain/monthly-summary';
import { setSummarySettings, syncMonthlySummary } from '@/../src/notifications/monthly-summary';

const mockNotifications = Notifications as unknown as typeof Notifications & {
  __reset: (options?: { granted?: boolean }) => void;
};

function memoryDatabase() {
  const connection = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => {
      connection.exec(sql);
    },
    getAllAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).all(...values),
    getFirstAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).get(...values) ?? null,
    runAsync: async (sql: string, ...values: SQLInputValue[]) =>
      connection.prepare(sql).run(...values),
    withTransactionAsync: async (task: () => Promise<void>) => {
      connection.exec('BEGIN');
      try {
        await task();
        connection.exec('COMMIT');
      } catch (error) {
        connection.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as SQLiteDatabase;
  return { connection, db };
}

describe('dias úteis', () => {
  it('calcula a Páscoa e a Sexta-feira Santa', () => {
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(nationalHolidays(2027).has('2027-03-26')).toBe(true);
    expect(nationalHolidays(2026).has('2026-04-03')).toBe(true);
  });

  it('fim de semana e feriado nacional não são dias úteis; Carnaval é', () => {
    expect(isBusinessDay('2026-12-05')).toBe(false); // sábado
    expect(isBusinessDay('2026-12-06')).toBe(false); // domingo
    expect(isBusinessDay('2027-01-01')).toBe(false); // Confraternização (sexta)
    expect(isBusinessDay('2027-11-20')).toBe(false); // Consciência Negra
    expect(isBusinessDay('2027-02-09')).toBe(true); // Carnaval é ponto facultativo
    expect(isBusinessDay('2026-12-07')).toBe(true);
  });

  it('acha o 5º dia útil dos exemplos do card', () => {
    expect(nthBusinessDay('2026-12', 5)).toBe('2026-12-07');
    expect(nthBusinessDay('2027-01', 5)).toBe('2027-01-08');
    expect(nthBusinessDay('2027-09', 5)).toBe('2027-09-08');
    expect(nthBusinessDay('2027-11', 5)).toBe('2027-11-08');
    expect(nthBusinessDay('2026-04', 5)).toBe('2026-04-08'); // Sexta-feira Santa em 3/4
  });
});

describe('texto do resumo do mês', () => {
  const base: MonthlySummaryInput = {
    month: '2026-11',
    spentCents: 234000,
    previousCents: 254000,
    categories: [
      { name: 'Lazer', spentCents: 52000, previousCents: 40000, savings: false },
      { name: 'Transporte', spentCents: 20000, previousCents: 50000, savings: false },
      { name: 'Poupança', spentCents: 100000, previousCents: 50000, savings: true },
    ],
    plannedCents: 280000,
    freeToSpendCents: 45500,
  };

  it('segue o aceite: total, % a menos e a categoria que mais cresceu', () => {
    expect(buildMonthlySummary(base)).toEqual({
      title: 'Resumo de novembro',
      body:
        'Novembro: R$ 2.340 em gastos, 8% a menos que outubro. Lazer foi o que mais cresceu (+R$ 120). ' +
        'Ficou R$ 455 dentro do planejado.',
    });
  });

  it('diz "a mais" e quando passou do planejado', () => {
    const text = buildMonthlySummary({ ...base, spentCents: 300000, freeToSpendCents: -10450 });
    expect(text.body).toContain('18% a mais que outubro');
    expect(text.body).toContain('Passou R$ 104,50 do planejado.');
  });

  it('sem nenhuma categoria crescendo, diz a que mais caiu', () => {
    const text = buildMonthlySummary({
      ...base,
      categories: [{ name: 'Transporte', spentCents: 20000, previousCents: 50000, savings: false }],
    });
    expect(text.body).toContain(
      'Nenhuma categoria cresceu; Transporte foi a que mais caiu (−R$ 300).',
    );
  });

  it('primeiro mês: só o total', () => {
    expect(buildMonthlySummary({ ...base, previousCents: null, plannedCents: 0 }).body).toBe(
      'Novembro: R$ 2.340 em gastos.',
    );
  });

  it('dezembro compara com novembro e janeiro com dezembro', () => {
    expect(buildMonthlySummary({ ...base, month: '2027-01' }).body).toContain('que dezembro');
    expect(percentChange(254000, 234000)).toBe(9);
  });

  it('texto genérico enquanto o mês não acabou', () => {
    expect(pendingSummary('2026-12').body).toBe(
      'Seu resumo de dezembro está pronto. Toque para ver.',
    );
  });
});

describe('agenda das notificações', () => {
  it('agenda os próximos 3, com números só para mês fechado', () => {
    expect(planSummaryNotifications('2026-12-15', 10, 0, 9, nthBusinessDay)).toEqual([
      { month: '2026-12', date: '2027-01-08', closed: false },
      { month: '2027-01', date: '2027-02-05', closed: false },
      { month: '2027-02', date: '2027-03-05', closed: false },
    ]);
    expect(planSummaryNotifications('2026-12-03', 10, 0, 9, nthBusinessDay)[0]).toEqual({
      month: '2026-11',
      date: '2026-12-07',
      closed: true,
    });
  });

  it('no próprio dia, antes da hora ainda vale; depois passa para o mês seguinte', () => {
    expect(planSummaryNotifications('2026-12-07', 8, 59, 9, nthBusinessDay)[0].date).toBe(
      '2026-12-07',
    );
    expect(planSummaryNotifications('2026-12-07', 9, 1, 9, nthBusinessDay)[0].date).toBe(
      '2027-01-08',
    );
  });
});

describe('resumo do mês com o banco', () => {
  let connection: DatabaseSync;
  let db: SQLiteDatabase;

  beforeEach(async () => {
    mockNotifications.__reset();
    ({ connection, db } = memoryDatabase());
    await initializeDatabase(db);
  });
  afterEach(() => connection.close());

  async function idOf(name: string) {
    return (
      (await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM categories WHERE name = ?',
        name,
      )) as { id: number }
    ).id;
  }

  it('junta os dois meses e marca poupança', async () => {
    await createCategory(db, 'Viagem');
    await createCategory(db, 'Reserva');
    const viagem = await idOf('Viagem');
    const reserva = await idOf('Reserva');
    await setCategorySavings(db, reserva, true);
    await insertTransaction(db, 10000, viagem, '2026-10-05');
    await insertTransaction(db, 25000, viagem, '2026-11-05');
    await insertTransaction(db, 5000, reserva, '2026-11-06');
    await getOrCreateMonth(db, '2026-11');
    await setMonthlyBudget(db, '2026-11', viagem, 30000);

    const input = await getMonthlySummaryInput(db, '2026-11');
    expect(input).toMatchObject({
      spentCents: 30000,
      previousCents: 10000,
      plannedCents: 30000,
      freeToSpendCents: 5000,
    });
    expect(input.categories).toEqual(
      expect.arrayContaining([
        { name: 'Viagem', spentCents: 25000, previousCents: 10000, savings: false },
        { name: 'Reserva', spentCents: 5000, previousCents: 0, savings: true },
      ]),
    );
    expect(buildMonthlySummary(input).body).toContain('Viagem foi o que mais cresceu (+R$ 150)');
  });

  it('agenda 3 notificações com id por mês, às 9h, e reagendar não duplica', async () => {
    await insertTransaction(db, 25000, await idOf('Lazer'), '2026-11-05');
    const now = new Date(2026, 11, 3, 10, 0);
    expect(await syncMonthlySummary(db, now)).toBe(3);
    expect(await syncMonthlySummary(db, now)).toBe(3);
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    expect(scheduled.map((item) => item.identifier)).toEqual([
      'resumo-2026-11',
      'resumo-2026-12',
      'resumo-2027-01',
    ]);
    const first = scheduled[0] as unknown as {
      content: { body: string; data: { month: string } };
      trigger: { date: Date };
    };
    expect(first.content.body).toContain('Novembro: R$ 250 em gastos');
    expect(first.content.data.month).toBe('2026-11');
    expect(first.trigger.date).toEqual(new Date(2026, 11, 7, 9, 0, 0));
    const second = scheduled[1] as unknown as { content: { body: string } };
    expect(second.content.body).toContain('está pronto');
  });

  it('desligar cancela tudo; sem permissão não agenda', async () => {
    await syncMonthlySummary(db, new Date(2026, 11, 3, 10, 0));
    expect(await setSummarySettings(db, { enabled: false, hour: 9 })).toBe(true);
    expect(await Notifications.getAllScheduledNotificationsAsync()).toHaveLength(0);

    mockNotifications.__reset({ granted: false });
    expect(await setSummarySettings(db, { enabled: true, hour: 8 })).toBe(false);
    expect(await syncMonthlySummary(db)).toBe(0);
  });

  it('não mexe no lembrete diário', async () => {
    await Notifications.scheduleNotificationAsync({
      identifier: 'lembrete-diario',
      content: { title: 'x' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 21, minute: 0 },
    });
    await syncMonthlySummary(db, new Date(2026, 11, 3, 10, 0));
    await setSummarySettings(db, { enabled: false, hour: 9 });
    expect(
      (await Notifications.getAllScheduledNotificationsAsync()).map((item) => item.identifier),
    ).toEqual(['lembrete-diario']);
  });
});
