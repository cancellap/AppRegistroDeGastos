import type { SQLiteDatabase } from 'expo-sqlite';
import { isValidDateString } from '../domain/date';
import type { DebtKind } from '../domain/debts';

export type Debt = {
  id: number;
  kind: DebtKind;
  person: string;
  description: string | null;
  amountCents: number;
  /** Data local (AAAA-MM-DD) em que a pendência foi registrada. */
  date: string;
  /** Data local em que foi quitada, ou null se está em aberto. */
  settledAt: string | null;
};

export type DebtInput = {
  kind: DebtKind;
  person: string;
  description: string | null;
  amountCents: number;
  date: string;
};

type DebtRow = {
  id: number;
  kind: DebtKind;
  person: string;
  description: string | null;
  amount_cents: number;
  date: string;
  settled_at: string | null;
};

function toDebt(row: DebtRow): Debt {
  return {
    id: row.id,
    kind: row.kind,
    person: row.person,
    description: row.description,
    amountCents: row.amount_cents,
    date: row.date,
    settledAt: row.settled_at,
  };
}

function validate(input: DebtInput): DebtInput {
  if (input.kind !== 'owe' && input.kind !== 'owed') {
    throw new TypeError('Escolha se você deve ou se te devem.');
  }
  const person = input.person.trim().replace(/\s+/g, ' ');
  if (!person) throw new TypeError('Informe a pessoa.');
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    throw new TypeError('O valor deve ser um inteiro positivo em centavos.');
  }
  if (!isValidDateString(input.date)) throw new TypeError('Data inválida.');
  const description = input.description?.trim() || null;
  return { ...input, person, description };
}

export async function insertDebt(db: SQLiteDatabase, input: DebtInput): Promise<number> {
  const debt = validate(input);
  await db.runAsync(
    'INSERT INTO debts (kind, person, description, amount_cents, date) VALUES (?, ?, ?, ?, ?)',
    debt.kind,
    debt.person,
    debt.description,
    debt.amountCents,
    debt.date,
  );
  const row = await db.getFirstAsync<{ id: number }>('SELECT last_insert_rowid() AS id');
  return Number(row?.id);
}

export async function updateDebt(db: SQLiteDatabase, id: number, input: DebtInput): Promise<void> {
  const debt = validate(input);
  await db.runAsync(
    'UPDATE debts SET kind = ?, person = ?, description = ?, amount_cents = ?, date = ? WHERE id = ?',
    debt.kind,
    debt.person,
    debt.description,
    debt.amountCents,
    debt.date,
    id,
  );
}

/** Lista única: em aberto primeiro (mais antigos no topo), depois quitados (mais recentes no topo). */
export async function getDebts(db: SQLiteDatabase): Promise<Debt[]> {
  const rows = await db.getAllAsync<DebtRow>(
    `SELECT id, kind, person, description, amount_cents, date, settled_at
       FROM debts
      ORDER BY settled_at IS NOT NULL,
               CASE WHEN settled_at IS NULL THEN date END ASC,
               settled_at DESC,
               id ASC`,
  );
  return rows.map(toDebt);
}

/** Pessoas já usadas, da mais recente para a mais antiga, sem repetir. */
export async function getDebtPeople(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ person: string }>(
    `SELECT person, max(id) AS last_id FROM debts GROUP BY lower(person) ORDER BY last_id DESC LIMIT 12`,
  );
  return rows.map((row) => row.person);
}

export async function settleDebt(db: SQLiteDatabase, id: number, date: string): Promise<void> {
  if (!isValidDateString(date)) throw new TypeError('Data inválida.');
  await db.runAsync('UPDATE debts SET settled_at = ? WHERE id = ?', date, id);
}

export async function reopenDebt(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE debts SET settled_at = NULL WHERE id = ?', id);
}

export async function deleteDebt(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM debts WHERE id = ?', id);
}
