import type { SQLiteDatabase } from 'expo-sqlite';
import { isValidDateString } from '../domain/date';
import {
  investmentNameKey,
  summarizeInvestment,
  type InvestmentSummary,
  type MovementKind,
} from '../domain/investments';

export type Investment = {
  id: number;
  name: string;
  /** Data local em que foi arquivado, ou null se está ativo. */
  archivedAt: string | null;
  summary: InvestmentSummary;
};

export type InvestmentMovement = {
  id: number;
  investmentId: number;
  kind: MovementKind;
  amountCents: number;
  date: string;
  note: string | null;
};

export type InvestmentMovementInput = {
  kind: MovementKind;
  amountCents: number;
  date: string;
  note: string | null;
};

export type InvestmentValuation = {
  id: number;
  investmentId: number;
  valueCents: number;
  date: string;
};

export type InvestmentDetail = Investment & {
  /** Mais recentes primeiro. */
  movements: InvestmentMovement[];
  /** Mais recentes primeiro. */
  valuations: InvestmentValuation[];
};

type InvestmentRow = { id: number; name: string; archived_at: string | null };
type MovementRow = {
  id: number;
  investment_id: number;
  kind: MovementKind;
  amount_cents: number;
  date: string;
  note: string | null;
};
type ValuationRow = { id: number; investment_id: number; value_cents: number; date: string };

const MOVEMENT_COLUMNS = 'id, investment_id, kind, amount_cents, date, note';
const VALUATION_COLUMNS = 'id, investment_id, value_cents, date';

function toMovement(row: MovementRow): InvestmentMovement {
  return {
    id: row.id,
    investmentId: row.investment_id,
    kind: row.kind,
    amountCents: row.amount_cents,
    date: row.date,
    note: row.note,
  };
}

function toValuation(row: ValuationRow): InvestmentValuation {
  return {
    id: row.id,
    investmentId: row.investment_id,
    valueCents: row.value_cents,
    date: row.date,
  };
}

function cleanName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) throw new TypeError('Informe o nome do investimento.');
  return clean;
}

async function assertUniqueName(
  db: SQLiteDatabase,
  name: string,
  ignoreId?: number,
): Promise<void> {
  const rows = await db.getAllAsync<{ id: number; name: string }>(
    'SELECT id, name FROM investments',
  );
  const key = investmentNameKey(name);
  if (rows.some((row) => row.id !== ignoreId && investmentNameKey(row.name) === key)) {
    throw new TypeError('Já existe um investimento com esse nome.');
  }
}

function validateMovement(input: InvestmentMovementInput): InvestmentMovementInput {
  if (input.kind !== 'deposit' && input.kind !== 'withdrawal') {
    throw new TypeError('Escolha aporte ou retirada.');
  }
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
    throw new TypeError('O valor deve ser um inteiro positivo em centavos.');
  }
  if (!isValidDateString(input.date)) throw new TypeError('Data inválida.');
  return { ...input, note: input.note?.trim() || null };
}

async function lastId(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ id: number }>('SELECT last_insert_rowid() AS id');
  return Number(row?.id);
}

export async function createInvestment(db: SQLiteDatabase, name: string): Promise<number> {
  const clean = cleanName(name);
  await assertUniqueName(db, clean);
  await db.runAsync('INSERT INTO investments (name) VALUES (?)', clean);
  return lastId(db);
}

export async function renameInvestment(
  db: SQLiteDatabase,
  id: number,
  name: string,
): Promise<void> {
  const clean = cleanName(name);
  await assertUniqueName(db, clean, id);
  await db.runAsync('UPDATE investments SET name = ? WHERE id = ?', clean, id);
}

export async function archiveInvestment(
  db: SQLiteDatabase,
  id: number,
  date: string,
): Promise<void> {
  if (!isValidDateString(date)) throw new TypeError('Data inválida.');
  await db.runAsync('UPDATE investments SET archived_at = ? WHERE id = ?', date, id);
}

export async function restoreInvestment(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE investments SET archived_at = NULL WHERE id = ?', id);
}

/** Todos os investimentos (ativos primeiro, na ordem de criação) com seus totais. */
export async function getInvestments(db: SQLiteDatabase): Promise<Investment[]> {
  const [rows, movements, valuations] = await Promise.all([
    db.getAllAsync<InvestmentRow>(
      'SELECT id, name, archived_at FROM investments ORDER BY archived_at IS NOT NULL, id',
    ),
    db.getAllAsync<MovementRow>(`SELECT ${MOVEMENT_COLUMNS} FROM investment_movements`),
    db.getAllAsync<ValuationRow>(`SELECT ${VALUATION_COLUMNS} FROM investment_valuations`),
  ]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    archivedAt: row.archived_at,
    summary: summarizeInvestment(
      movements.filter((movement) => movement.investment_id === row.id).map(toMovement),
      valuations.filter((valuation) => valuation.investment_id === row.id).map(toValuation),
    ),
  }));
}

export async function getInvestment(
  db: SQLiteDatabase,
  id: number,
): Promise<InvestmentDetail | null> {
  const row = await db.getFirstAsync<InvestmentRow>(
    'SELECT id, name, archived_at FROM investments WHERE id = ?',
    id,
  );
  if (!row) return null;
  const [movementRows, valuationRows] = await Promise.all([
    db.getAllAsync<MovementRow>(
      `SELECT ${MOVEMENT_COLUMNS} FROM investment_movements WHERE investment_id = ? ORDER BY date DESC, id DESC`,
      id,
    ),
    db.getAllAsync<ValuationRow>(
      `SELECT ${VALUATION_COLUMNS} FROM investment_valuations WHERE investment_id = ? ORDER BY date DESC, id DESC`,
      id,
    ),
  ]);
  const movements = movementRows.map(toMovement);
  const valuations = valuationRows.map(toValuation);
  return {
    id: row.id,
    name: row.name,
    archivedAt: row.archived_at,
    summary: summarizeInvestment(movements, valuations),
    movements,
    valuations,
  };
}

export async function insertMovement(
  db: SQLiteDatabase,
  investmentId: number,
  input: InvestmentMovementInput,
): Promise<number> {
  const movement = validateMovement(input);
  await db.runAsync(
    'INSERT INTO investment_movements (investment_id, kind, amount_cents, date, note) VALUES (?, ?, ?, ?, ?)',
    investmentId,
    movement.kind,
    movement.amountCents,
    movement.date,
    movement.note,
  );
  return lastId(db);
}

export async function updateMovement(
  db: SQLiteDatabase,
  id: number,
  input: InvestmentMovementInput,
): Promise<void> {
  const movement = validateMovement(input);
  await db.runAsync(
    'UPDATE investment_movements SET kind = ?, amount_cents = ?, date = ?, note = ? WHERE id = ?',
    movement.kind,
    movement.amountCents,
    movement.date,
    movement.note,
    id,
  );
}

export async function deleteMovement(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM investment_movements WHERE id = ?', id);
}

/** "Atualizar valor": cada atualização fica no histórico com a data. */
export async function insertValuation(
  db: SQLiteDatabase,
  investmentId: number,
  valueCents: number,
  date: string,
): Promise<number> {
  if (!Number.isSafeInteger(valueCents) || valueCents < 0) {
    throw new TypeError('O valor atual deve ser um inteiro em centavos, zero ou mais.');
  }
  if (!isValidDateString(date)) throw new TypeError('Data inválida.');
  await db.runAsync(
    'INSERT INTO investment_valuations (investment_id, value_cents, date) VALUES (?, ?, ?)',
    investmentId,
    valueCents,
    date,
  );
  return lastId(db);
}

export async function deleteValuation(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM investment_valuations WHERE id = ?', id);
}
