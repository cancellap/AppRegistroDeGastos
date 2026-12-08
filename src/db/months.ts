import type { SQLiteDatabase } from 'expo-sqlite';
import { isValidMonthString } from '../domain/month';

export type MonthlyBudget = {
  categoryId: number;
  plannedCents: number;
};

export type MonthlyPlan = {
  month: string;
  incomeCents: number;
  budgets: MonthlyBudget[];
};

type MonthRow = { month: string; incomeCents: number };

function assertMonth(month: string): void {
  if (!isValidMonthString(month)) {
    throw new TypeError('O mês deve estar no formato AAAA-MM.');
  }
}

function assertNonNegativeCents(valueCents: number): void {
  if (!Number.isSafeInteger(valueCents) || valueCents < 0) {
    throw new TypeError('O valor deve ser um inteiro não negativo em centavos.');
  }
}

async function readMonth(
  db: SQLiteDatabase,
  month: string,
): Promise<MonthlyPlan | null> {
  const row = await db.getFirstAsync<MonthRow>(
    'SELECT month, income_cents AS incomeCents FROM months WHERE month = ?',
    month,
  );
  if (!row) return null;

  const budgets = await db.getAllAsync<MonthlyBudget>(
    `SELECT category_id AS categoryId, planned_cents AS plannedCents
       FROM monthly_budgets
      WHERE month = ?
      ORDER BY category_id`,
    month,
  );
  return { ...row, budgets };
}

export async function getMonth(
  db: SQLiteDatabase,
  month: string,
): Promise<MonthlyPlan | null> {
  assertMonth(month);
  return readMonth(db, month);
}

/**
 * Cria um mês uma única vez. Um mês novo herda renda e planejados do mês
 * existente mais próximo que o antecede; a cópia e a criação são atômicas.
 */
export async function getOrCreateMonth(
  db: SQLiteDatabase,
  month: string,
): Promise<MonthlyPlan> {
  assertMonth(month);

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ month: string }>(
      'SELECT month FROM months WHERE month = ?',
      month,
    );
    if (existing) return;

    const previous = await db.getFirstAsync<MonthRow>(
      `SELECT month, income_cents AS incomeCents
         FROM months
        WHERE month < ?
        ORDER BY month DESC
        LIMIT 1`,
      month,
    );
    await db.runAsync(
      'INSERT INTO months (month, income_cents) VALUES (?, ?)',
      month,
      previous?.incomeCents ?? 0,
    );
    if (previous) {
      await db.runAsync(
        `INSERT INTO monthly_budgets (month, category_id, planned_cents)
         SELECT ?, category_id, planned_cents
           FROM monthly_budgets
          WHERE month = ?`,
        month,
        previous.month,
      );
    }
  });

  const plan = await readMonth(db, month);
  if (!plan) throw new Error('Não foi possível carregar o mês criado.');
  return plan;
}

export async function updateMonthlyIncome(
  db: SQLiteDatabase,
  month: string,
  incomeCents: number,
): Promise<void> {
  assertNonNegativeCents(incomeCents);
  await getOrCreateMonth(db, month);
  await db.runAsync(
    'UPDATE months SET income_cents = ? WHERE month = ?',
    incomeCents,
    month,
  );
}

export async function setMonthlyBudget(
  db: SQLiteDatabase,
  month: string,
  categoryId: number,
  plannedCents: number,
): Promise<void> {
  assertNonNegativeCents(plannedCents);
  if (!Number.isSafeInteger(categoryId) || categoryId <= 0) {
    throw new TypeError('A categoria deve ter um identificador inteiro válido.');
  }
  await getOrCreateMonth(db, month);
  await db.runAsync(
    `INSERT INTO monthly_budgets (month, category_id, planned_cents)
     VALUES (?, ?, ?)
     ON CONFLICT(month, category_id)
     DO UPDATE SET planned_cents = excluded.planned_cents`,
    month,
    categoryId,
    plannedCents,
  );
}
