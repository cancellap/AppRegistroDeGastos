import type { SQLiteDatabase } from 'expo-sqlite';
import { isValidMonthString, monthFromDate } from '../domain/month';
import { monthsBetween, occurrenceDate } from '../domain/recurrence';
import { getOrCreateMonth } from './months';
import { withArchivedFlag, type WithArchivedFlag } from './rows';
import { runInTransaction } from './transaction';

export type RecurringStatus = 'active' | 'paused' | 'ended';

export type RecurringExpense = {
  id: number;
  description: string | null;
  valueCents: number;
  categoryId: number;
  categoryName: string;
  icon: string;
  color: string;
  categoryArchived: boolean;
  day: number;
  startMonth: string;
  status: RecurringStatus;
  lastMonth: string | null;
};

export type RecurringExpenseInput = {
  valueCents: number;
  categoryId: number;
  day: number;
  description: string | null;
};

function normalizeDescription(description: string | null): string | null {
  const normalized = description?.trim() ?? '';
  return normalized || null;
}

function assertInput(input: RecurringExpenseInput): void {
  if (!Number.isSafeInteger(input.valueCents) || input.valueCents <= 0) {
    throw new TypeError('O valor deve ser um inteiro positivo em centavos.');
  }
  if (!Number.isSafeInteger(input.categoryId) || input.categoryId <= 0) {
    throw new TypeError('A categoria deve ter um identificador inteiro válido.');
  }
  if (!Number.isInteger(input.day) || input.day < 1 || input.day > 31) {
    throw new TypeError('O dia deve ser um inteiro entre 1 e 31.');
  }
}

function assertMonth(month: string): void {
  if (!isValidMonthString(month)) {
    throw new TypeError('O mês deve estar no formato AAAA-MM.');
  }
}

async function lastInsertId(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ id: number }>('SELECT last_insert_rowid() AS id');
  if (!row) throw new Error('Não foi possível obter o identificador criado.');
  return row.id;
}

/**
 * "Repetir todo mês" no lançamento: salva o gasto e cria a recorrência com a
 * descrição, o valor, a categoria e o dia dele. O gasto já vale como a
 * ocorrência do mês da sua data.
 */
export async function insertRecurringTransaction(
  db: SQLiteDatabase,
  valueCents: number,
  categoryId: number,
  date: string,
  description: string | null = null,
): Promise<number> {
  const month = monthFromDate(date);
  const day = Number(date.slice(8, 10));
  const normalized = normalizeDescription(description);
  assertInput({ valueCents, categoryId, day, description: normalized });

  let recurrenceId = 0;
  await runInTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO recurring_expenses (description, value_cents, category_id, day, start_month)
       VALUES (?, ?, ?, ?, ?)`,
      normalized,
      valueCents,
      categoryId,
      day,
      month,
    );
    recurrenceId = await lastInsertId(db);
    await db.runAsync(
      'INSERT INTO recurring_occurrences (recurrence_id, month) VALUES (?, ?)',
      recurrenceId,
      month,
    );
    await db.runAsync(
      `INSERT INTO transactions (value_cents, category_id, date, description, recurrence_id)
       VALUES (?, ?, ?, ?, ?)`,
      valueCents,
      categoryId,
      date,
      normalized,
      recurrenceId,
    );
  });
  return recurrenceId;
}

type ActiveRow = {
  id: number;
  description: string | null;
  valueCents: number;
  categoryId: number;
  day: number;
  startMonth: string;
};

/**
 * Lança as mensalidades ativas em cada mês, do mês inicial até `upToMonth`,
 * que ainda não tenha ocorrência registrada. O registro da ocorrência é
 * permanente: reabrir o app não duplica, e um lançamento excluído não volta.
 * Retorna quantos gastos foram lançados.
 */
export async function applyRecurringExpenses(
  db: SQLiteDatabase,
  upToMonth: string,
): Promise<number> {
  assertMonth(upToMonth);
  const recurrences = await db.getAllAsync<ActiveRow>(
    `SELECT r.id, r.description, r.value_cents AS valueCents,
            r.category_id AS categoryId, r.day, r.start_month AS startMonth
       FROM recurring_expenses r
       JOIN categories c ON c.id = r.category_id
      WHERE r.status = 'active'
        AND c.archived_at IS NULL
        AND r.start_month <= ?
      ORDER BY r.id`,
    upToMonth,
  );

  let launched = 0;
  for (const recurrence of recurrences) {
    const done = await db.getAllAsync<{ month: string }>(
      'SELECT month FROM recurring_occurrences WHERE recurrence_id = ?',
      recurrence.id,
    );
    const doneMonths = new Set(done.map((row) => row.month));
    const pending = monthsBetween(recurrence.startMonth, upToMonth).filter(
      (month) => !doneMonths.has(month),
    );

    for (const month of pending) {
      // O mês nasce antes, como em qualquer acesso, herdando renda e planejado.
      await getOrCreateMonth(db, month);
      await runInTransaction(db, async () => {
        const claimed = await db.runAsync(
          'INSERT OR IGNORE INTO recurring_occurrences (recurrence_id, month) VALUES (?, ?)',
          recurrence.id,
          month,
        );
        if (!claimed.changes) return;
        await db.runAsync(
          `INSERT INTO transactions (value_cents, category_id, date, description, recurrence_id)
           VALUES (?, ?, ?, ?, ?)`,
          recurrence.valueCents,
          recurrence.categoryId,
          occurrenceDate(month, recurrence.day),
          recurrence.description,
          recurrence.id,
        );
        launched += 1;
      });
    }
  }
  return launched;
}

export async function getRecurringExpenses(db: SQLiteDatabase): Promise<RecurringExpense[]> {
  const rows = await db.getAllAsync<WithArchivedFlag<RecurringExpense>>(
    `SELECT r.id, r.description, r.value_cents AS valueCents,
            r.category_id AS categoryId, c.name AS categoryName, c.icon, c.color,
            CASE WHEN c.archived_at IS NULL THEN 0 ELSE 1 END AS categoryArchived,
            r.day, r.start_month AS startMonth, r.status,
            (SELECT max(o.month) FROM recurring_occurrences o WHERE o.recurrence_id = r.id) AS lastMonth
       FROM recurring_expenses r
       JOIN categories c ON c.id = r.category_id
      ORDER BY CASE r.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,
               r.day, r.id`,
  );
  return rows.map(withArchivedFlag);
}

/** Muda só os próximos lançamentos; os gastos já lançados ficam como estão. */
export async function updateRecurringExpense(
  db: SQLiteDatabase,
  id: number,
  input: RecurringExpenseInput,
): Promise<void> {
  assertInput(input);
  await db.runAsync(
    `UPDATE recurring_expenses
        SET description = ?, value_cents = ?, category_id = ?, day = ?
      WHERE id = ? AND status <> 'ended'`,
    normalizeDescription(input.description),
    input.valueCents,
    input.categoryId,
    input.day,
    id,
  );
}

export async function pauseRecurringExpense(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync(
    "UPDATE recurring_expenses SET status = 'paused' WHERE id = ? AND status = 'active'",
    id,
  );
}

/**
 * Retoma a partir de `currentMonth`: os meses em que ficou pausada não são
 * lançados de volta.
 */
export async function resumeRecurringExpense(
  db: SQLiteDatabase,
  id: number,
  currentMonth: string,
): Promise<void> {
  assertMonth(currentMonth);
  await db.runAsync(
    `UPDATE recurring_expenses
        SET status = 'active',
            start_month = CASE WHEN start_month < ? THEN ? ELSE start_month END
      WHERE id = ? AND status = 'paused'`,
    currentMonth,
    currentMonth,
    id,
  );
}

/** Encerra de vez. O histórico de gastos lançados continua intacto. */
export async function endRecurringExpense(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync("UPDATE recurring_expenses SET status = 'ended' WHERE id = ?", id);
}
