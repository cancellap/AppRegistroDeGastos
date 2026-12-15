import type { SQLiteDatabase } from 'expo-sqlite';
import { monthFromDate } from '../domain/month';
import { installmentLabel, splitInstallments } from '../domain/installments';
import { nextMonth, occurrenceDate } from '../domain/recurrence';
import { runInTransaction } from './transaction';

export type InstallmentStatus = 'active' | 'cancelled';

export type InstallmentPurchaseInput = {
  /** Valor total da compra, em centavos. */
  totalCents: number;
  installments: number;
  /** Parcela que cai na data informada; maior que 1 para parcelamento já em andamento. */
  firstNumber: number;
  categoryId: number;
  /** Data da parcela `firstNumber`; as seguintes caem no mesmo dia dos meses seguintes. */
  date: string;
  description: string | null;
};

export type InstallmentPlan = {
  id: number;
  description: string | null;
  totalCents: number;
  installments: number;
  firstNumber: number;
  categoryId: number;
  categoryName: string;
  icon: string;
  color: string;
  day: number;
  startMonth: string;
  status: InstallmentStatus;
  /** Valor de cada parcela (a última pode ter alguns centavos a mais). */
  installmentCents: number;
  /** Parcelas lançadas com data até hoje. */
  paidCount: number;
  /** Parcelas lançadas com data depois de hoje. */
  futureCount: number;
  futureCents: number;
  /** Data da próxima parcela, ou null se não há mais. */
  nextDate: string | null;
  /** Data da última parcela lançada. */
  endDate: string | null;
};

function normalizeDescription(description: string | null): string | null {
  const normalized = description?.trim() ?? '';
  return normalized || null;
}

/**
 * Lança uma compra parcelada: cria o plano e todas as parcelas de uma vez,
 * uma por mês, com "2/10" na descrição. A última absorve os centavos.
 * Retorna o id do plano.
 */
export async function insertInstallmentPurchase(
  db: SQLiteDatabase,
  input: InstallmentPurchaseInput,
): Promise<number> {
  const values = splitInstallments(input.totalCents, input.installments);
  if (
    !Number.isInteger(input.firstNumber) ||
    input.firstNumber < 1 ||
    input.firstNumber > input.installments
  ) {
    throw new TypeError('A parcela inicial deve estar entre 1 e o número de parcelas.');
  }
  if (!Number.isSafeInteger(input.categoryId) || input.categoryId <= 0) {
    throw new TypeError('A categoria deve ter um identificador inteiro válido.');
  }
  const startMonth = monthFromDate(input.date);
  const day = Number(input.date.slice(8, 10));
  const description = normalizeDescription(input.description);

  let planId = 0;
  await runInTransaction(db, async () => {
    await db.runAsync(
      `INSERT INTO installment_plans
         (description, total_cents, installments, first_number, category_id, day, start_month)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      description,
      input.totalCents,
      input.installments,
      input.firstNumber,
      input.categoryId,
      day,
      startMonth,
    );
    const row = await db.getFirstAsync<{ id: number }>('SELECT last_insert_rowid() AS id');
    if (!row) throw new Error('Não foi possível obter o identificador criado.');
    planId = row.id;

    let month = startMonth;
    for (let number = input.firstNumber; number <= input.installments; number += 1) {
      // A parcela inicial fica na data escolhida; as outras no mesmo dia (ou no último do mês).
      const date = number === input.firstNumber ? input.date : occurrenceDate(month, day);
      await db.runAsync(
        `INSERT INTO transactions
           (value_cents, category_id, date, description, installment_id, installment_number)
         VALUES (?, ?, ?, ?, ?, ?)`,
        values[number - 1],
        input.categoryId,
        date,
        installmentLabel(description, number, input.installments),
        planId,
        number,
      );
      month = nextMonth(month);
    }
  });
  return planId;
}

/** Parcelamentos com o andamento contado em relação a `today` (AAAA-MM-DD). */
export async function getInstallmentPlans(
  db: SQLiteDatabase,
  today: string,
): Promise<InstallmentPlan[]> {
  monthFromDate(today);
  const rows = await db.getAllAsync<Omit<InstallmentPlan, 'installmentCents'>>(
    `SELECT p.id, p.description, p.total_cents AS totalCents, p.installments,
            p.first_number AS firstNumber, p.category_id AS categoryId,
            c.name AS categoryName, c.icon, c.color, p.day, p.start_month AS startMonth,
            p.status,
            (SELECT count(*) FROM transactions t WHERE t.installment_id = p.id AND t.date <= ?) AS paidCount,
            (SELECT count(*) FROM transactions t WHERE t.installment_id = p.id AND t.date > ?) AS futureCount,
            (SELECT coalesce(sum(t.value_cents), 0) FROM transactions t WHERE t.installment_id = p.id AND t.date > ?) AS futureCents,
            (SELECT min(t.date) FROM transactions t WHERE t.installment_id = p.id AND t.date > ?) AS nextDate,
            (SELECT max(t.date) FROM transactions t WHERE t.installment_id = p.id) AS endDate
       FROM installment_plans p
       JOIN categories c ON c.id = p.category_id
      ORDER BY CASE WHEN p.status = 'active' AND EXISTS (
                 SELECT 1 FROM transactions t WHERE t.installment_id = p.id AND t.date > ?
               ) THEN 0 ELSE 1 END,
               p.id DESC`,
    today,
    today,
    today,
    today,
    today,
  );
  return rows.map((row) => ({
    ...row,
    installmentCents: Math.floor(row.totalCents / row.installments),
  }));
}

/**
 * Cancela o parcelamento: remove só as parcelas com data depois de `today`.
 * As já vencidas continuam no histórico. Retorna quantas parcelas saíram.
 */
export async function cancelInstallmentPlan(
  db: SQLiteDatabase,
  id: number,
  today: string,
): Promise<number> {
  monthFromDate(today);
  let removed = 0;
  await runInTransaction(db, async () => {
    const result = await db.runAsync(
      'DELETE FROM transactions WHERE installment_id = ? AND date > ?',
      id,
      today,
    );
    removed = result.changes;
    await db.runAsync("UPDATE installment_plans SET status = 'cancelled' WHERE id = ?", id);
  });
  return removed;
}
